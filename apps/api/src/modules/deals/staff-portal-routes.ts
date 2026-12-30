/**
 * Staff Portal API — separate dashboard for Staff Master login accounts.
 *
 * Every route here requires a STAFF token issued by POST /api/auth/staff-login.
 * Staff tokens are rejected on all other /api routes by the auth middleware.
 * Data is always scoped to the staff member's owner (ownerId) and to work
 * assigned to that staff member (OutletDeal.assignedToId / Outlet.salesmanId).
 * Per-menu access follows the permissions saved in Staff Master:
 *   HIDDEN (Not Seen) / PRINT (Only Print) / VIEW / NEW / DELETE.
 */
import { Router, Response } from 'express';
import { db } from '../../lib/db';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth';
import { getBusinessProfile } from '../../services/business-profile';
import {
  canTransitionOrderStatus,
  nextStatusesFor,
  normalizeOrderStatus,
  orderStatusLabel,
  roundMoney,
} from '../../services/orders';
import {
  DEAL_INCLUDE,
  buildItemLines,
  buildQuotationRecord,
  createOutletOrder,
  serializeDeal,
} from './deals-routes';
import {
  DEAL_DEFAULT_STATUS,
  DEAL_PRIORITIES,
  DEAL_STATUSES,
  DEAL_TYPE_LABELS,
  DEAL_TYPES,
  DEAL_TYPE_MENU_KEY,
  STAFF_MENU_KEYS,
  STAFF_MENU_LABELS,
  STAFF_PERMISSION_LABELS,
  cleanDealMultiline,
  cleanDealText,
  computeOutstandingStatus,
  dealStatusLabel,
  normalizeDealStatus,
  normalizeDealType,
  normalizePriority,
  normalizeStaffPermissions,
  staffCan,
  type DealType,
  type StaffMenuKey,
  type StaffPermissionLevel,
} from '../../services/deals';
import {
  STOCK_ITEM_INCLUDE,
  approveStockItem,
  createStockSession,
  getStockSessionDetail,
  scanStockItem,
  serializeStockItem,
  updateStockItem,
} from './stock-routes';

const router = Router();
router.use(authenticate);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function iso(value: unknown): string | null {
  if (!value) return null;
  const d = new Date(value as any);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseOptionalDate(value: unknown): Date | null {
  if (value === '' || value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(raw + 'T12:00:00.000Z');
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseOptionalMoney(value: unknown): number | null | undefined {
  if (value === '' || value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[,\s₹]/g, ''));
  if (!Number.isFinite(n) || n < 0) return undefined;
  return roundMoney(n);
}

function parseOptionalQty(value: unknown): number | null | undefined {
  if (value === '' || value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 1_000_000) return undefined;
  return n;
}

async function audit(data: any) {
  try {
    await db.auditLog.create({ data });
  } catch {
    /* audit never blocks staff actions */
  }
}

async function requireStaff(req: AuthenticatedRequest, res: Response) {
  const user = req.user!;
  if (user.role !== 'STAFF' || !user.staffId || !user.ownerId) {
    res.status(403).json({ error: 'Staff access only. Sign in from the Staff Login page.' });
    return null;
  }
  const staff = await db.staff.findFirst({ where: { id: user.staffId, ownerId: user.ownerId } });
  if (!staff || (staff as any).isActive === false) {
    res.status(401).json({ error: 'This staff account is inactive. Contact your owner.' });
    return null;
  }
  return {
    staff: staff as any,
    ownerId: user.ownerId,
    staffId: user.staffId,
    permissions: normalizeStaffPermissions((staff as any).permissions),
  };
}

function can(permissions: Record<StaffMenuKey, StaffPermissionLevel>, key: StaffMenuKey, action: 'view' | 'print' | 'create' | 'update' | 'delete'): boolean {
  return staffCan(permissions[key], action);
}

// GET /api/staff-portal/me
router.get('/me', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  const { staff, permissions, ownerId } = ctx;
  const ownerProfile = await db.businessProfile.findFirst({
    where: { OR: [{ userId: ownerId }, { userId: null }] },
    select: { businessName: true },
  }).catch(() => null);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    staff: {
      id: staff.id,
      name: staff.name,
      loginId: staff.loginId || '',
      email: staff.email || '',
      phone: staff.phone || '',
      designation: staff.designation || '',
      area: staff.area || '',
      route: staff.route || '',
      ownerId,
    },
    businessName: (ownerProfile as any)?.businessName || '',
    permissions,
    menuKeys: STAFF_MENU_KEYS,
    menuLabels: STAFF_MENU_LABELS,
    levelLabels: STAFF_PERMISSION_LABELS,
    can: {
      view: STAFF_MENU_KEYS.filter((k) => can(permissions, k, 'view')),
      create: STAFF_MENU_KEYS.filter((k) => can(permissions, k, 'create')),
      delete: STAFF_MENU_KEYS.filter((k) => can(permissions, k, 'delete')),
      print: STAFF_MENU_KEYS.filter((k) => can(permissions, k, 'print')),
    },
  });
});

// GET /api/staff-portal/outlets — outlets assigned to this staff member
router.get('/outlets', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  if (!can(ctx.permissions, 'outlets', 'view')) {
    return res.status(403).json({ error: 'You do not have permission to view outlets.' });
  }
  const rows = await db.outlet.findMany({
    where: { ownerId: ctx.ownerId, salesmanId: ctx.staffId },
    orderBy: { name: 'asc' },
    take: 2000,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    outlets: (rows as any[]).map((o) => ({
      id: o.id,
      name: o.name,
      outletCode: o.outletCode || '',
      contactPerson: o.contactPerson || '',
      phone: o.phone || '',
      email: o.email || '',
      address: o.address || '',
      area: o.area || '',
      route: o.route || '',
      city: o.city || '',
      state: o.state || '',
      category: o.category || '',
      color: o.color || '',
      notes: o.notes || '',
      isActive: o.isActive !== false,
    })),
    total: rows.length,
  });
});

// GET /api/staff-portal/deals?type=&status=&q=&outletId=&page=&limit=
router.get('/deals', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  const { permissions, ownerId, staffId } = ctx;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const typeRaw = String(req.query.type ?? '').trim();
  let allowedTypes: DealType[] = DEAL_TYPES.filter((t) => can(permissions, DEAL_TYPE_MENU_KEY[t], 'view'));
  if (typeRaw) {
    const t = normalizeDealType(typeRaw);
    if (!t) return res.status(400).json({ error: 'Invalid deal type.' });
    if (!allowedTypes.includes(t)) {
      return res.status(403).json({ error: 'You do not have permission to view ' + DEAL_TYPE_LABELS[t] + '.' });
    }
    allowedTypes = [t];
  }
  if (allowedTypes.length === 0) {
    return res.json({ deals: [], total: 0, page, limit, totalPages: 1, summary: { total: 0, byType: {}, byStatus: {} } });
  }
  const where: Record<string, any> = {
    ownerId,
    assignedToId: staffId,
    deletedAt: null,
    type: allowedTypes.length === 1 ? allowedTypes[0] : { in: allowedTypes },
  };
  const outletId = String(req.query.outletId ?? '').trim();
  if (outletId) {
    if (!UUID_RE.test(outletId)) return res.status(400).json({ error: 'Invalid outlet filter.' });
    where.outletId = outletId;
  }
  const statusRaw = String(req.query.status ?? '').trim();
  let status: string | null = null;
  if (statusRaw && statusRaw.toLowerCase() !== 'all') {
    if (allowedTypes.length === 1) {
      status = normalizeDealStatus(allowedTypes[0], statusRaw);
      if (!status) return res.status(400).json({ error: 'Invalid status for ' + DEAL_TYPE_LABELS[allowedTypes[0]] + '.' });
    } else {
      status = statusRaw.toUpperCase().replace(/[\s-]+/g, '_');
    }
  }
  if (status) where.status = status;
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  if (q) {
    where.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { productName: { contains: q, mode: 'insensitive' } },
      { billNo: { contains: q, mode: 'insensitive' } },
      { outlet: { name: { contains: q, mode: 'insensitive' } } },
    ];
  }
  const [total, rows, grouped] = await Promise.all([
    db.outletDeal.count({ where }),
    db.outletDeal.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: DEAL_INCLUDE,
    }),
    db.outletDeal.groupBy({
      by: ['type', 'status'],
      where: { ...where, status: undefined },
      _count: { _all: true },
    }),
  ]);
  const byType: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  let scopeTotal = 0;
  for (const row of grouped as any[]) {
    const count = Number(row?._count?._all ?? 0);
    scopeTotal += count;
    byType[row.type] = (byType[row.type] || 0) + count;
    byStatus[row.status] = (byStatus[row.status] || 0) + count;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    deals: (rows as any[]).map(serializeDeal),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    summary: { total: scopeTotal, byType, byStatus },
  });
});

// POST /api/staff-portal/deals
router.post('/deals', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  const { staff, permissions, ownerId, staffId } = ctx;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const type = normalizeDealType(body.type);
  if (!type) return res.status(400).json({ error: 'Deal type must be one of: ' + DEAL_TYPES.join(', ') + '.' });
  const menuKey = DEAL_TYPE_MENU_KEY[type];
  if (!can(permissions, menuKey, 'create')) {
    return res.status(403).json({ error: 'You do not have permission to create ' + DEAL_TYPE_LABELS[type] + '.' });
  }
  const outletId = String(body.outletId ?? '').trim();
  if (!outletId || !UUID_RE.test(outletId)) return res.status(400).json({ error: 'Select an outlet for this deal.' });
  const outlet = await db.outlet.findFirst({ where: { id: outletId, ownerId, salesmanId: staffId } });
  if (!outlet) {
    return res.status(404).json({ error: 'Outlet not found. You can only add records to outlets assigned to you.' });
  }
  let priority: string | null = null;
  if (body.priority !== undefined && body.priority !== null && String(body.priority).trim() !== '') {
    const normalized = normalizePriority(body.priority);
    if (!normalized) return res.status(400).json({ error: 'Priority must be one of: ' + DEAL_PRIORITIES.join(', ') + '.' });
    priority = normalized;
  }
  const dueDate = parseOptionalDate(body.dueDate);
  const expiryDate = parseOptionalDate(body.expiryDate);
  const ownerUser = {
    id: ownerId,
    email: String(staff.loginId || staff.email || 'staff'),
    role: 'OWNER',
  };

  if (type === 'ORDER') {
    const result = await createOutletOrder(ownerUser, outlet, body, staffId, dueDate, priority || 'MEDIUM');
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    await audit({
      userId: ownerId,
      action: 'staff_order_created',
      resourceType: 'order',
      resourceId: result.order?.id || null,
      details: { staffId, staffName: staff.name, outletName: outlet.name, source: 'STAFF_PORTAL' },
    });
    return res.status(201).json({
      message: 'Order ' + result.order.orderNo + ' created for ' + outlet.name + '.',
      deal: serializeDeal(result.deal),
    });
  }

  if (type === 'QUOTATION') {
    const built = await buildItemLines(ownerUser, Array.isArray(body.items) ? body.items : []);
    if (!built.ok) return res.status(built.status).json({ error: built.error });
    // Quotation permission may be HIDDEN while ORDERS is allowed? No: checked above for QUOTATION key.
    let status = DEAL_DEFAULT_STATUS.QUOTATION;
    if (body.status !== undefined && String(body.status ?? '').trim() !== '') {
      const requested = normalizeDealStatus('QUOTATION', body.status);
      if (!requested) return res.status(400).json({ error: 'Status must be one of: ' + DEAL_STATUSES.QUOTATION.join(', ') + '.' });
      status = requested;
    }
    const record: any = buildQuotationRecord(ownerUser, outlet, body, built.lines, parseOptionalDate(body.validUntil), staffId, priority || 'MEDIUM', status);
    record.createdBy = ownerId;
    record.metadata = { ...(record.metadata || {}), createdByStaffId: staffId, createdByName: staff.name, source: 'STAFF_PORTAL' };
    const createdQuote = await db.outletDeal.create({ data: record, include: DEAL_INCLUDE });
    await audit({
      userId: ownerId,
      action: 'staff_quotation_created',
      resourceType: 'outlet_deal',
      resourceId: createdQuote.id,
      details: { staffId, staffName: staff.name, outletName: outlet.name },
    });
    return res.status(201).json({ message: 'Quotation created for ' + outlet.name + '.', deal: serializeDeal(createdQuote) });
  }

  const productName = cleanDealText(body.productName, 160) || null;
  const batchNo = cleanDealText(body.batchNo, 80) || null;
  const billNo = cleanDealText(body.billNo, 80) || null;
  const billDate = parseOptionalDate(body.billDate);
  const remark = cleanDealText(body.remark, 500) || null;
  let title = cleanDealText(body.title, 160);
  if (!title) {
    if (type === 'OUTSTANDING') title = billNo ? 'Bill ' + billNo : 'Outstanding';
    else if (type === 'EXPIRY') title = productName || 'Expiry';
    else {
      return res.status(400).json({
        error:
          type === 'HIGHLIGHT'
            ? 'Write the highlight point.'
            : type === 'COMPLAINT'
              ? 'Enter the complaint title or choose a complaint type.'
              : 'Title is required.',
      });
    }
  }
  let status = DEAL_DEFAULT_STATUS[type];
  if (body.status !== undefined && String(body.status ?? '').trim() !== '') {
    const requested = normalizeDealStatus(type, body.status);
    if (!requested) return res.status(400).json({ error: 'Status must be one of: ' + DEAL_STATUSES[type].join(', ') + '.' });
    status = requested;
  }
  if (type === 'OUTSTANDING' && !can(permissions, 'outstanding', 'create')) {
    return res.status(403).json({ error: 'You do not have permission to create Outstanding records.' });
  }
  const amountRaw = parseOptionalMoney(body.amount);
  const paidRaw = parseOptionalMoney(body.paidAmount);
  const qtyRaw = parseOptionalQty(body.quantity);
  if (amountRaw === undefined) return res.status(400).json({ error: 'Amount must be a non-negative number.' });
  if (paidRaw === undefined) return res.status(400).json({ error: 'Paid amount must be a non-negative number.' });
  if (qtyRaw === undefined) return res.status(400).json({ error: 'Quantity must be a whole number of at least 1.' });
  let amount = amountRaw;
  let paidAmount = paidRaw;
  if (type === 'OUTSTANDING') {
    if (amount === null || amount <= 0) return res.status(400).json({ error: 'Outstanding amount must be greater than 0.' });
    paidAmount = paidAmount ?? 0;
    if (paidAmount > amount) return res.status(400).json({ error: 'Paid amount cannot be more than the outstanding amount.' });
    if (String(body.status ?? '').trim() !== '') {
      if (status === 'PAID' && !Object.prototype.hasOwnProperty.call(body, 'paidAmount')) paidAmount = amount;
    } else {
      status = computeOutstandingStatus(amount, paidAmount);
    }
  } else if (type === 'EXPIRY' && qtyRaw === null) {
    return res.status(400).json({ error: 'Quantity is required for an expiry entry.' });
  }
  if (type === 'COMPLAINT' || type === 'TASK' || type === 'HIGHLIGHT') priority = priority || 'MEDIUM';

  let metadata: Record<string, any> = { source: 'STAFF_PORTAL', createdByStaffId: staffId, createdByName: staff.name };
  if (type === 'HIGHLIGHT') {
    metadata = { ...metadata, highlightedBy: cleanDealText(body.highlightedBy, 120) || staff.name, highlightedAt: new Date().toISOString() };
  }
  const created = await db.outletDeal.create({
    data: {
      ownerId,
      outletId: outlet.id,
      type,
      title,
      description: cleanDealMultiline(body.description, 2000) || null,
      status,
      priority,
      amount,
      paidAmount,
      quantity: qtyRaw,
      productName,
      batchNo,
      dueDate,
      expiryDate,
      billNo: type === 'OUTSTANDING' ? billNo : null,
      billDate: type === 'OUTSTANDING' ? billDate : null,
      remark: type === 'OUTSTANDING' ? remark : null,
      assignedToId: staffId,
      createdBy: ownerId,
      metadata: metadata as any,
    },
    include: DEAL_INCLUDE,
  });
  await audit({
    userId: ownerId,
    action: 'staff_deal_created',
    resourceType: 'outlet_deal',
    resourceId: created.id,
    details: { staffId, staffName: staff.name, type, title, outletName: outlet.name },
  });
  res.status(201).json({ message: DEAL_TYPE_LABELS[type] + ' added to ' + outlet.name + '.', deal: serializeDeal(created) });
});

// PATCH /api/staff-portal/deals/:id
router.patch('/deals/:id', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  const { staff, permissions, ownerId, staffId } = ctx;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Deal not found.' });
  const existing = await db.outletDeal.findFirst({ where: { id, ownerId, assignedToId: staffId, deletedAt: null } });
  if (!existing) return res.status(404).json({ error: 'Deal not found in your assigned work.' });
  const type = normalizeDealType(existing.type);
  if (!type) return res.status(400).json({ error: 'Unsupported deal type.' });
  if (!can(permissions, DEAL_TYPE_MENU_KEY[type], 'update')) {
    return res.status(403).json({ error: 'You do not have permission to update ' + DEAL_TYPE_LABELS[type] + '.' });
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const data: Record<string, any> = {};
  if (Object.prototype.hasOwnProperty.call(body, 'description')) data.description = cleanDealMultiline(body.description, 2000) || null;
  if (Object.prototype.hasOwnProperty.call(body, 'priority')) {
    if (body.priority === '' || body.priority === null) data.priority = null;
    else {
      const p = normalizePriority(body.priority);
      if (!p) return res.status(400).json({ error: 'Priority must be one of: ' + DEAL_PRIORITIES.join(', ') + '.' });
      data.priority = p;
    }
  }
  if (type === 'OUTSTANDING') {
    if (Object.prototype.hasOwnProperty.call(body, 'remark')) data.remark = cleanDealText(body.remark, 500) || null;
    if (Object.prototype.hasOwnProperty.call(body, 'billNo')) data.billNo = cleanDealText(body.billNo, 80) || null;
    if (Object.prototype.hasOwnProperty.call(body, 'billDate')) data.billDate = parseOptionalDate(body.billDate);
  }
  let explicitStatus: string | null = null;
  if (body.status !== undefined && String(body.status ?? '').trim() !== '') {
    if (type === 'ORDER') {
      const target = normalizeOrderStatus(body.status);
      if (!target) return res.status(400).json({ error: 'Status must be one of: ' + DEAL_STATUSES.ORDER.join(', ') + '.' });
      explicitStatus = target;
    } else {
      const requested = normalizeDealStatus(type, body.status);
      if (!requested) return res.status(400).json({ error: 'Status must be one of: ' + DEAL_STATUSES[type].join(', ') + '.' });
      explicitStatus = requested;
    }
  }

  if (type === 'ORDER') {
    let orderUpdate: { id: string; to: any; remark: string; history: any[] } | null = null;
    if (explicitStatus) {
      const order = existing.orderId
        ? await db.order.findFirst({ where: { id: existing.orderId, ownerId }, include: { items: { orderBy: { productIndex: 'asc' } } } })
        : null;
      if (!order) return res.status(409).json({ error: 'The linked order no longer exists.' });
      const current = normalizeOrderStatus(order.status) || 'PENDING';
      if (current !== explicitStatus) {
        if (!canTransitionOrderStatus(current, explicitStatus)) {
          return res.status(409).json({ error: 'An order marked as ' + orderStatusLabel(current) + ' cannot be changed to ' + orderStatusLabel(explicitStatus) + '.' });
        }
        const remark = cleanDealText(body.remark, 500) || 'Updated from staff dashboard';
        const history = Array.isArray(order.statusHistory) ? [...(order.statusHistory as any[])] : [];
        history.push({ from: current, status: explicitStatus, at: new Date().toISOString(), remark, by: staffId, byName: staff.name, recordedAt: new Date().toISOString() });
        orderUpdate = { id: order.id, to: explicitStatus, remark, history };
        data.status = explicitStatus;
      }
    }
    if (Object.keys(data).length === 0 && !orderUpdate) return res.status(400).json({ error: 'No changes were provided.' });
    if (orderUpdate) {
      await db.order.update({
        where: { id: orderUpdate.id },
        data: { status: orderUpdate.to, statusDate: new Date(), remark: orderUpdate.remark, statusHistory: orderUpdate.history as any },
      });
      await audit({
        userId: ownerId,
        action: 'order_status_updated',
        resourceType: 'order',
        resourceId: orderUpdate.id,
        details: { from: normalizeOrderStatus(existing.status) || existing.status, to: orderUpdate.to, staffId, staffName: staff.name, source: 'staff_portal' },
      });
    }
    const updated = await db.outletDeal.update({ where: { id: existing.id }, data, include: DEAL_INCLUDE });
    return res.json({ message: orderUpdate ? 'Order status changed to ' + orderStatusLabel(orderUpdate.to) + '.' : 'Deal updated.', deal: serializeDeal(updated) });
  }

  if (type === 'OUTSTANDING') {
    const amount = typeof existing.amount === 'number' ? existing.amount : 0;
    let paid = typeof existing.paidAmount === 'number' ? existing.paidAmount : 0;
    if (Object.prototype.hasOwnProperty.call(body, 'paidAmount')) {
      const parsed = parseOptionalMoney(body.paidAmount);
      if (parsed === undefined || parsed === null) return res.status(400).json({ error: 'Paid amount must be a non-negative number.' });
      paid = parsed;
    }
    if (explicitStatus === 'PAID' && !Object.prototype.hasOwnProperty.call(body, 'paidAmount')) paid = amount;
    if (paid > amount) return res.status(400).json({ error: 'Paid amount cannot be more than the outstanding amount.' });
    data.paidAmount = paid;
    if (explicitStatus) data.status = explicitStatus;
    else if (Object.prototype.hasOwnProperty.call(body, 'paidAmount')) data.status = computeOutstandingStatus(amount, paid);
  } else if (explicitStatus) {
    data.status = explicitStatus;
  }

  if (Object.keys(data).length === 0) return res.status(400).json({ error: 'No changes were provided.' });
  const updated = await db.outletDeal.update({ where: { id: existing.id }, data, include: DEAL_INCLUDE });
  await audit({
    userId: ownerId,
    action: 'staff_deal_updated',
    resourceType: 'outlet_deal',
    resourceId: existing.id,
    details: { staffId, staffName: staff.name, type, fields: Object.keys(data), status: updated.status },
  });
  res.json({ message: DEAL_TYPE_LABELS[type] + ' updated.', deal: serializeDeal(updated) });
});

// DELETE /api/staff-portal/deals/:id
router.delete('/deals/:id', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  const { staff, permissions, ownerId, staffId } = ctx;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Deal not found.' });
  const existing = await db.outletDeal.findFirst({ where: { id, ownerId, assignedToId: staffId } });
  if (!existing) return res.status(404).json({ error: 'Deal not found in your assigned work.' });
  const type = normalizeDealType(existing.type);
  if (!type) return res.status(400).json({ error: 'Unsupported deal type.' });
  if (!can(permissions, DEAL_TYPE_MENU_KEY[type], 'delete')) {
    return res.status(403).json({ error: 'You do not have permission to delete ' + DEAL_TYPE_LABELS[type] + '.' });
  }
  if ((existing as any).deletedAt) return res.json({ ok: true, message: 'Record is already deleted.' });
  if (type === 'OUTSTANDING') {
    await db.outletDeal.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
  } else {
    await db.outletDeal.delete({ where: { id: existing.id } });
  }
  await audit({
    userId: ownerId,
    action: 'staff_deal_deleted',
    resourceType: 'outlet_deal',
    resourceId: existing.id,
    details: { staffId, staffName: staff.name, type, title: existing.title },
  });
  res.json({ ok: true, message: 'Record deleted.' });
});

// GET /api/staff-portal/masters?kind=task|complaint — quick-pick masters for staff forms
router.get('/masters', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  const kind = String(req.query.kind ?? '').trim().toLowerCase();
  if (kind === 'task') {
    if (!can(ctx.permissions, 'tasks', 'create')) return res.status(403).json({ error: 'You do not have permission to create tasks.' });
    const rows = await db.taskMaster.findMany({ where: { ownerId: ctx.ownerId, isActive: true }, orderBy: { title: 'asc' } });
    return res.json({ taskMasters: rows });
  }
  if (kind === 'complaint') {
    if (!can(ctx.permissions, 'complaints', 'create')) return res.status(403).json({ error: 'You do not have permission to create complaints.' });
    const rows = await db.complaintMaster.findMany({ where: { ownerId: ctx.ownerId, isActive: true }, orderBy: { name: 'asc' } });
    return res.json({ complaintMasters: rows });
  }
  return res.status(400).json({ error: 'kind must be task or complaint.' });
});

// GET /api/staff-portal/stock-counts
router.get('/stock-counts', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  if (!can(ctx.permissions, 'stockCount', 'view')) return res.status(403).json({ error: 'You do not have permission to view stock counts.' });
  const sessions = await db.stockCount.findMany({
    where: { ownerId: ctx.ownerId },
    orderBy: [{ countDate: 'desc' }, { createdAt: 'desc' }],
    take: 100,
    include: { createdByStaff: { select: { id: true, name: true } } },
  });
  const ids = (sessions as any[]).map((s) => s.id);
  const rows = ids.length
    ? await db.stockCountItem.findMany({
        where: { stockCountId: { in: ids } },
        select: { stockCountId: true, approvalStatus: true, physicalStock: true, difference: true },
      })
    : [];
  const grouped: Record<string, any[]> = {};
  for (const r of rows as any[]) (grouped[r.stockCountId] ||= []).push(r);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    stockCounts: (sessions as any[]).map((s) => {
      const list = grouped[s.id] || [];
      const counted = list.filter((r) => typeof r.physicalStock === 'number').length;
      const approved = list.filter((r) => r.approvalStatus === 'APPROVED').length;
      return {
        id: s.id,
        countDate: iso(s.countDate),
        title: s.title || '',
        notes: s.notes || '',
        status: s.status || 'OPEN',
        options: s.options || null,
        createdByStaff: s.createdByStaff || null,
        createdAt: iso(s.createdAt),
        summary: { totalItems: list.length, counted, approved, pending: list.length - approved },
      };
    }),
    total: sessions.length,
  });
});

// POST /api/staff-portal/stock-counts
router.post('/stock-counts', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  if (!can(ctx.permissions, 'stockCount', 'create')) return res.status(403).json({ error: 'You do not have permission to create a stock count.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const result = await createStockSession(ctx.ownerId, ctx.staffId, body);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  const detail = await getStockSessionDetail(ctx.ownerId, result.sessionId, { limit: 200 });
  res.status(201).json({ message: 'Stock count session created with ' + result.itemsCreated + ' item(s).', ...detail });
});

// GET /api/staff-portal/stock-counts/:id
router.get('/stock-counts/:id', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  if (!can(ctx.permissions, 'stockCount', 'view')) return res.status(403).json({ error: 'You do not have permission to view stock counts.' });
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const detail = await getStockSessionDetail(ctx.ownerId, id, {
    q: String(req.query.q ?? ''),
    status: String(req.query.status ?? ''),
    page: Number(req.query.page) || 1,
    limit: req.query.limit !== undefined ? Number(req.query.limit) : 100,
    sort: String(req.query.sort ?? ''),
  });
  if (!detail) return res.status(404).json({ error: 'Stock count session not found.' });
  res.setHeader('Cache-Control', 'no-store');
  res.json(detail);
});

// GET /api/staff-portal/stock-counts/:id/comparison
router.get('/stock-counts/:id/comparison', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  if (!can(ctx.permissions, 'stockCount', 'view')) return res.status(403).json({ error: 'You do not have permission to view stock counts.' });
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const detail = await getStockSessionDetail(ctx.ownerId, id, { limit: 500 });
  if (!detail) return res.status(404).json({ error: 'Stock count session not found.' });
  const items = (detail.items as any[]).map((it) => {
    const diff = typeof it.difference === 'number' ? it.difference : null;
    const unit = typeof it.rate === 'number' ? it.rate : typeof it.mrp === 'number' ? it.mrp : 0;
    return { ...it, valueImpact: diff === null ? null : roundMoney(diff * unit) };
  });
  res.json({ session: detail.session, summary: detail.summary, items: items.slice(0, 500), total: detail.total });
});

// PATCH /api/staff-portal/stock-counts/:id/items/:itemId
router.patch('/stock-counts/:id/items/:itemId', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  if (!can(ctx.permissions, 'stockCount', 'update')) return res.status(403).json({ error: 'You do not have permission to update stock counts.' });
  const id = String(req.params.id || '');
  const itemId = String(req.params.itemId || '');
  if (!UUID_RE.test(id) || !UUID_RE.test(itemId)) return res.status(404).json({ error: 'Stock count item not found.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const result = await updateStockItem(ctx.ownerId, id, itemId, body, { staffId: ctx.staffId });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.json({ message: 'Stock updated.', item: result.item });
});

// POST /api/staff-portal/stock-counts/:id/scan
router.post('/stock-counts/:id/scan', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  if (!can(ctx.permissions, 'stockCount', 'update')) return res.status(403).json({ error: 'You do not have permission to update stock counts.' });
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const code = String(body.code ?? body.barcode ?? body.itemCode ?? '').trim();
  const result = await scanStockItem(ctx.ownerId, id, code, { addIfMissing: body.addIfMissing !== false });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  if (result.matches.length === 0) {
    return res.status(404).json({ error: 'No item matched "' + code + '" in this stock count or Product Master.', matches: [] });
  }
  res.json({ message: result.added ? 'Item found in Product Master and added to the count.' : 'Item matched.', matches: result.matches, added: !!result.added });
});

// GET /api/staff-portal/stock-history — what this staff member has updated
router.get('/stock-history', async (req: AuthenticatedRequest, res: Response) => {
  const ctx = await requireStaff(req, res);
  if (!ctx) return;
  if (!can(ctx.permissions, 'stockCount', 'view')) return res.status(403).json({ error: 'You do not have permission to view stock counts.' });
  const rows = await db.stockCountItem.findMany({
    where: { updatedByStaffId: ctx.staffId, stockCount: { ownerId: ctx.ownerId } },
    orderBy: { updatedAt: 'desc' },
    take: 200,
    include: {
      ...STOCK_ITEM_INCLUDE,
      stockCount: { select: { id: true, countDate: true, title: true, status: true } },
    },
  });
  res.json({
    history: (rows as any[]).map((r) => ({
      ...serializeStockItem(r),
      session: r.stockCount
        ? { id: r.stockCount.id, countDate: iso(r.stockCount.countDate), title: r.stockCount.title || '', status: r.stockCount.status || 'OPEN' }
        : null,
    })),
    total: rows.length,
  });
});

export default router;
