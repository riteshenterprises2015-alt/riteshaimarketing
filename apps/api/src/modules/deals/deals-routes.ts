/**
 * Deal API: one outlet-linked record stream for Order, Complaint, Task, Lead,
 * Outstanding, Expiry and Highlight Point. Updates made from the Outlet Master
 * panel and from the Deal pages share these endpoints, so both stay in sync.
 *
 * Strict per-user isolation: every query includes ownerId = signed-in user.
 *
 * GET    /api/deals/summary   counts by type/status + total outstanding
 * GET    /api/deals           list (type, outletId, status, priority, q, assignedToId, page, limit)
 * POST   /api/deals           create a deal (ORDER creates a real linked order)
 * PATCH  /api/deals/:id       update status/fields (ORDER status follows order transitions)
 * DELETE /api/deals/:id       remove a deal (linked order is kept in Orders)
 */
import { Router, Response } from 'express';
import { db } from '../../lib/db';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth';
import { getBusinessProfile } from '../../services/business-profile';
import { catalogProductsFromProfile, type CatalogProduct } from '../../services/catalog';
import {
  canTransitionOrderStatus,
  generateOrderNo,
  nextStatusesFor,
  normalizeOrderStatus,
  orderStatusLabel,
  roundMoney,
  snapshotLineTotal,
  type OrderStatus,
} from '../../services/orders';
import {
  DEAL_DEFAULT_STATUS,
  DEAL_PRIORITIES,
  DEAL_STATUSES,
  DEAL_TYPE_LABELS,
  DEAL_TYPES,
  OUTSTANDING_OPEN_STATUSES,
  cleanDealMultiline,
  cleanDealText,
  computeOutstandingStatus,
  dealStatusLabel,
  normalizeDealStatus,
  normalizeDealType,
  normalizePriority,
  type DealType,
} from '../../services/deals';

const router = Router();

// Scoped to /deals* so this router (mounted at /api) never intercepts other
// routes such as /api/cron/scheduled-posts.
router.use('/deals', authenticate);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEAL_INCLUDE: any = {
  outlet: { select: { id: true, name: true, outletCode: true, area: true, route: true, phone: true, city: true } },
  assignedTo: { select: { id: true, name: true } },
  order: {
    select: {
      id: true,
      orderNo: true,
      status: true,
      subtotal: true,
      orderDate: true,
      items: {
        orderBy: { productIndex: 'asc' },
        select: { id: true, productIndex: true, name: true, company: true, quantity: true, unitPrice: true, lineTotal: true },
      },
    },
  },
};

function issue(error: any): string {
  return error?.issues?.[0]?.message || 'Please check the submitted details and try again.';
}

function hasOwn(body: Record<string, any>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const d = new Date(value as any);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parsePositiveInt(value: unknown, fallback: number, max: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function emptyByType(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const type of DEAL_TYPES) counts[type] = 0;
  return counts;
}

async function audit(data: any): Promise<void> {
  try {
    await db.auditLog.create({ data });
  } catch {
    /* audit logging must never fail the main action */
  }
}

function parseOptionalDate(value: unknown, label: string): { ok: true; value: Date | null } | { ok: false; error: string } {
  if (value === '' || value === null || value === undefined) return { ok: true, value: null };
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsed = new Date(`${raw}T12:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) return { ok: false, error: `${label} is not a valid date.` };
    return { ok: true, value: parsed };
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return { ok: false, error: `${label} is not a valid date.` };
  return { ok: true, value: parsed };
}

function parseOptionalMoney(value: unknown, label: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === '' || value === null || value === undefined) return { ok: true, value: null };
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[,\s₹]/g, ''));
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: `${label} must be a non-negative number.` };
  return { ok: true, value: roundMoney(n) };
}

function parseOptionalQuantity(value: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === '' || value === null || value === undefined) return { ok: true, value: null };
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 1_000_000) {
    return { ok: false, error: 'Quantity must be a whole number of at least 1.' };
  }
  return { ok: true, value: n };
}

function serializeDeal(row: any) {
  const type = normalizeDealType(row.type) || String(row.type || '');
  const amount = typeof row.amount === 'number' ? row.amount : null;
  const paidAmount = typeof row.paidAmount === 'number' ? row.paidAmount : null;
  const order = row.order
    ? {
        id: row.order.id,
        orderNo: row.order.orderNo,
        status: normalizeOrderStatus(row.order.status) || 'PENDING',
        statusLabel: orderStatusLabel(row.order.status),
        subtotal: typeof row.order.subtotal === 'number' ? row.order.subtotal : null,
        orderDate: iso(row.order.orderDate),
        items: (Array.isArray(row.order.items) ? row.order.items : []).map((i: any) => ({
          id: i.id,
          productIndex: i.productIndex,
          name: i.name,
          company: i.company || '',
          quantity: i.quantity,
          unitPrice: typeof i.unitPrice === 'number' ? i.unitPrice : null,
          lineTotal: typeof i.lineTotal === 'number' ? i.lineTotal : null,
        })),
        allowedNextStatuses: nextStatusesFor(row.order.status),
      }
    : null;
  const outstandingAmount =
    type === 'OUTSTANDING' ? Math.max(0, roundMoney((amount || 0) - (paidAmount || 0))) : null;
  return {
    id: row.id,
    type,
    typeLabel: (DEAL_TYPE_LABELS as any)[type] || type,
    title: row.title || '',
    description: row.description || '',
    status: String(row.status || ''),
    statusLabel: dealStatusLabel(row.status),
    priority: row.priority || null,
    amount,
    paidAmount,
    outstandingAmount,
    quantity: typeof row.quantity === 'number' ? row.quantity : null,
    productName: row.productName || '',
    batchNo: row.batchNo || '',
    dueDate: iso(row.dueDate),
    expiryDate: iso(row.expiryDate),
    orderId: row.orderId || null,
    outletId: row.outletId,
    outlet: row.outlet
      ? {
          id: row.outlet.id,
          name: row.outlet.name,
          outletCode: row.outlet.outletCode || '',
          area: row.outlet.area || '',
          route: row.outlet.route || '',
          city: row.outlet.city || '',
          phone: row.outlet.phone || '',
        }
      : null,
    assignedToId: row.assignedToId || null,
    assignedTo: row.assignedTo ? { id: row.assignedTo.id, name: row.assignedTo.name } : null,
    order,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

async function findOwnOutlet(userId: string, outletId: string): Promise<any | null> {
  if (!UUID_RE.test(outletId)) return null;
  return db.outlet.findFirst({ where: { id: outletId, ownerId: userId } });
}

async function resolveAssignee(
  userId: string,
  value: unknown
): Promise<{ ok: true; value: string | null } | { ok: false; error: string }> {
  const raw = String(value ?? '').trim();
  if (!raw) return { ok: true, value: null };
  if (!UUID_RE.test(raw)) return { ok: false, error: 'The selected staff member was not found in your Staff Master.' };
  const staff = await db.staff.findFirst({ where: { id: raw, ownerId: userId }, select: { id: true } });
  if (!staff) return { ok: false, error: 'The selected staff member was not found in your Staff Master.' };
  return { ok: true, value: raw };
}

// ============================================================================
// GET /api/deals/summary
// ============================================================================
router.get('/deals/summary', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const grouped: any[] = await (db.outletDeal as any).groupBy({
    by: ['type', 'status'],
    where: { ownerId: user.id },
    _count: { _all: true },
    _sum: { amount: true, paidAmount: true },
  });
  const byType = emptyByType();
  const byStatus: Record<string, number> = {};
  let outstandingAmount = 0;
  let total = 0;
  for (const row of grouped || []) {
    const count = Number(row?._count?._all ?? 0);
    total += count;
    if (byType[row.type] !== undefined) byType[row.type] += count;
    const status = String(row.status || '').toUpperCase();
    byStatus[status] = (byStatus[status] || 0) + count;
    if (row.type === 'OUTSTANDING' && OUTSTANDING_OPEN_STATUSES.includes(status)) {
      const amount = Number(row?._sum?.amount ?? 0);
      const paid = Number(row?._sum?.paidAmount ?? 0);
      outstandingAmount += Math.max(0, amount - paid);
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ summary: { total, byType, byStatus, outstandingAmount: roundMoney(outstandingAmount) } });
});

// ============================================================================
// GET /api/deals
// ============================================================================
router.get('/deals', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const page = parsePositiveInt(req.query.page, 1, 100000);
  const limit = parsePositiveInt(req.query.limit, 20, 100);

  const typeRaw = String(req.query.type ?? '').trim();
  let type: DealType | null = null;
  if (typeRaw) {
    type = normalizeDealType(typeRaw);
    if (!type) {
      return res.status(400).json({ error: `Invalid deal type. Use one of: ${DEAL_TYPES.join(', ')}.` });
    }
  }

  const outletIdRaw = String(req.query.outletId ?? '').trim();
  if (outletIdRaw && !UUID_RE.test(outletIdRaw)) {
    return res.status(400).json({ error: 'Invalid outlet filter.' });
  }

  const priorityRaw = String(req.query.priority ?? '').trim();
  let priority: string | null = null;
  if (priorityRaw && priorityRaw.toLowerCase() !== 'all') {
    priority = normalizePriority(priorityRaw);
    if (!priority) {
      return res.status(400).json({ error: `Invalid priority filter. Use one of: ${DEAL_PRIORITIES.join(', ')}.` });
    }
  }

  const assignedToId = String(req.query.assignedToId ?? '').trim();
  if (assignedToId && !UUID_RE.test(assignedToId)) {
    return res.status(400).json({ error: 'Invalid staff filter.' });
  }

  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const baseWhere: Record<string, any> = { ownerId: user.id };
  if (outletIdRaw) baseWhere.outletId = outletIdRaw;
  if (priority) baseWhere.priority = priority;
  if (assignedToId) baseWhere.assignedToId = assignedToId;
  if (q) {
    baseWhere.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { productName: { contains: q, mode: 'insensitive' } },
      { batchNo: { contains: q, mode: 'insensitive' } },
      { outlet: { name: { contains: q, mode: 'insensitive' } } },
      { outlet: { outletCode: { contains: q, mode: 'insensitive' } } },
      { order: { orderNo: { contains: q, mode: 'insensitive' } } },
    ];
  }

  const scopeWhere: Record<string, any> = { ...baseWhere };
  if (type) scopeWhere.type = type;

  const statusRaw = String(req.query.status ?? '').trim();
  let status: string | null = null;
  if (statusRaw && statusRaw.toLowerCase() !== 'all') {
    if (type) {
      status = normalizeDealStatus(type, statusRaw);
      if (!status) {
        return res.status(400).json({
          error: `Invalid status filter for ${DEAL_TYPE_LABELS[type]}. Use one of: ${DEAL_STATUSES[type].join(', ')}.`,
        });
      }
    } else {
      status = statusRaw.toUpperCase().replace(/[\s-]+/g, '_');
    }
  }

  const where: Record<string, any> = { ...scopeWhere };
  if (status) where.status = status;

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
      where: scopeWhere,
      _count: { _all: true },
      _sum: { amount: true, paidAmount: true },
    }),
  ]);

  const byType = emptyByType();
  const byStatus: Record<string, number> = {};
  let scopeTotal = 0;
  let outstandingAmount = 0;
  for (const row of (grouped || []) as any[]) {
    const count = Number(row?._count?._all ?? 0);
    scopeTotal += count;
    if (byType[row.type] !== undefined) byType[row.type] += count;
    const st = String(row.status || '').toUpperCase();
    if (!type || row.type === type) byStatus[st] = (byStatus[st] || 0) + count;
    if (row.type === 'OUTSTANDING' && OUTSTANDING_OPEN_STATUSES.includes(st)) {
      const amount = Number(row?._sum?.amount ?? 0);
      const paid = Number(row?._sum?.paidAmount ?? 0);
      outstandingAmount += Math.max(0, amount - paid);
    }
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    deals: (rows || []).map(serializeDeal),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    summary: {
      total: scopeTotal,
      byType,
      byStatus,
      outstandingAmount: roundMoney(outstandingAmount),
    },
  });
});

// ============================================================================
// Order snapshot helpers for POST /api/deals (type ORDER)
// ============================================================================

interface PreparedOrderLine {
  productIndex: number;
  name: string;
  company: string | null;
  category: string | null;
  details: string | null;
  priceLabel: string | null;
  mrpLabel: string | null;
  unitPrice: number | null;
  quantity: number;
  lineTotal: number | null;
  photoUrl: string | null;
}

function snapshotFromCatalog(product: CatalogProduct, quantity: number, extraUnitPrice: number | null): PreparedOrderLine {
  const unitPrice = product.rate !== null ? product.rate : extraUnitPrice;
  return {
    productIndex: product.index,
    name: product.name.slice(0, 200),
    company: product.company ? product.company.slice(0, 160) : null,
    category: product.category ? product.category.slice(0, 120) : null,
    details: product.details ? product.details.slice(0, 2000) : null,
    priceLabel: product.price || null,
    mrpLabel: product.mrp || null,
    unitPrice,
    quantity,
    lineTotal: snapshotLineTotal(unitPrice, quantity),
    photoUrl: product.photoUrl || null,
  };
}

async function createOutletOrder(
  user: { id: string; email: string; role: string },
  outlet: any,
  body: Record<string, any>,
  assignedToId: string | null,
  dueDate: Date | null,
  priority: string | null
): Promise<{ ok: true; deal: any; order: any } | { ok: false; status: number; error: string }> {
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    return { ok: false, status: 400, error: 'Add at least one product or item to the order.' };
  }
  if (rawItems.length > 50) {
    return { ok: false, status: 400, error: 'An order can contain at most 50 different items.' };
  }

  const loaded = await getBusinessProfile(user.id, user.role);
  const products = catalogProductsFromProfile(loaded.profile);
  const snapshots: PreparedOrderLine[] = [];

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i] && typeof rawItems[i] === 'object' ? rawItems[i] : {};
    const qtyNum = Number(raw.quantity);
    if (!Number.isFinite(qtyNum) || !Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 9999) {
      return { ok: false, status: 400, error: 'Each order item needs a quantity between 1 and 9,999.' };
    }
    const priceParsed = parseOptionalMoney(raw.unitPrice, 'Unit price');
    if (!priceParsed.ok) return { ok: false, status: 400, error: priceParsed.error };

    const hasIndex = raw.productIndex !== undefined && raw.productIndex !== null && raw.productIndex !== '';
    const productIndexNum = hasIndex ? Number(raw.productIndex) : NaN;
    if (hasIndex && Number.isInteger(productIndexNum) && productIndexNum >= 0 && productIndexNum < products.length) {
      const product = products[productIndexNum];
      if (product && product.name) {
        snapshots.push(snapshotFromCatalog(product, qtyNum, priceParsed.value));
        continue;
      }
    }

    const name = cleanDealText(raw.name, 200);
    if (!name) {
      return {
        ok: false,
        status: 400,
        error: hasIndex
          ? 'One of the selected products no longer exists in Product Master. Pick it again or add a custom item.'
          : 'Enter a product name or choose a product from Product Master.',
      };
    }
    const unitPrice = priceParsed.value;
    snapshots.push({
      productIndex: Number.isInteger(productIndexNum) && productIndexNum >= 0 ? productIndexNum : i,
      name,
      company: cleanDealText(raw.company, 160) || null,
      category: null,
      details: null,
      priceLabel: null,
      mrpLabel: null,
      unitPrice,
      quantity: qtyNum,
      lineTotal: snapshotLineTotal(unitPrice, qtyNum),
      photoUrl: null,
    });
  }

  const priced = snapshots.filter((s) => s.lineTotal !== null);
  const subtotal = priced.length
    ? roundMoney(priced.reduce((sum, s) => sum + (s.lineTotal as number), 0))
    : null;
  const totalItems = snapshots.length;
  const totalQuantity = snapshots.reduce((sum, s) => sum + s.quantity, 0);
  const now = new Date();
  const note = cleanDealText(body.note || body.description, 500) || `Outlet: ${outlet.name} (${outlet.outletCode})`;
  const addressParts = [outlet.address, outlet.city, outlet.state, outlet.pincode].filter(Boolean).join(', ');

  let createdOrder: any = null;
  let lastError: any = null;
  for (let attempt = 0; attempt < 4 && !createdOrder; attempt++) {
    const orderNo = generateOrderNo(now);
    try {
      createdOrder = await db.order.create({
        data: {
          orderNo,
          ownerId: user.id,
          profileId: null,
          profileSlug: null,
          customerName: outlet.name,
          customerPhone: outlet.phone || '',
          customerEmail: outlet.email || null,
          customerAddress: addressParts || null,
          note,
          status: 'PENDING',
          orderDate: now,
          statusDate: null,
          remark: null,
          subtotal,
          totalItems,
          totalQuantity,
          statusHistory: [
            {
              status: 'PENDING',
              at: now.toISOString(),
              remark: 'Order created from Outlet Master deal panel',
              by: user.email,
            },
          ],
          items: { create: snapshots },
        },
        include: { items: { orderBy: { productIndex: 'asc' } } },
      });
    } catch (err: any) {
      lastError = err;
      if (err?.code !== 'P2002') throw err;
    }
  }
  if (!createdOrder) throw lastError || new Error('Could not generate a unique order number.');

  const createdDeal = await db.outletDeal.create({
    data: {
      ownerId: user.id,
      outletId: outlet.id,
      type: 'ORDER',
      title: `Order ${createdOrder.orderNo}`,
      description: cleanDealMultiline(body.description, 1000) || null,
      status: 'PENDING',
      priority,
      amount: subtotal,
      paidAmount: null,
      dueDate,
      orderId: createdOrder.id,
      assignedToId: assignedToId ?? outlet.salesmanId ?? null,
      createdBy: user.id,
      metadata: { source: 'OUTLET_MASTER' },
    },
    include: DEAL_INCLUDE,
  });

  await audit({
    userId: user.id,
    action: 'order_placed',
    resourceType: 'order',
    resourceId: createdOrder.id,
    details: {
      orderNo: createdOrder.orderNo,
      customerName: outlet.name,
      totalItems,
      totalQuantity,
      subtotal,
      outletId: outlet.id,
      source: 'outlet_master',
    },
  });
  await audit({
    userId: user.id,
    action: 'deal_created',
    resourceType: 'outlet_deal',
    resourceId: createdDeal.id,
    details: { type: 'ORDER', title: createdDeal.title, outletName: outlet.name, amount: subtotal },
  });

  return { ok: true, deal: createdDeal, order: createdOrder };
}

// ============================================================================
// POST /api/deals
// ============================================================================
router.post('/deals', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const type = normalizeDealType(body.type);
  if (!type) {
    return res.status(400).json({ error: `Deal type must be one of: ${DEAL_TYPES.join(', ')}.` });
  }
  const outletId = String(body.outletId ?? '').trim();
  if (!outletId) return res.status(400).json({ error: 'Select an outlet for this deal.' });
  const outlet = await findOwnOutlet(user.id, outletId);
  if (!outlet) return res.status(404).json({ error: 'Outlet not found.' });

  let assignedToId: string | null = outlet.salesmanId || null;
  if (hasOwn(body, 'assignedToId')) {
    const resolved = await resolveAssignee(user.id, body.assignedToId);
    if (!resolved.ok) return res.status(400).json({ error: resolved.error });
    assignedToId = resolved.value;
  }

  const priorityInput = hasOwn(body, 'priority') ? body.priority : undefined;
  let priority: string | null = null;
  if (priorityInput !== undefined && priorityInput !== null && String(priorityInput).trim() !== '') {
    const normalized = normalizePriority(priorityInput);
    if (!normalized) {
      return res.status(400).json({ error: `Priority must be one of: ${DEAL_PRIORITIES.join(', ')}.` });
    }
    priority = normalized;
  }

  const dueParsed = parseOptionalDate(body.dueDate, 'Due date');
  if (!dueParsed.ok) return res.status(400).json({ error: dueParsed.error });
  const expiryParsed = parseOptionalDate(body.expiryDate, 'Expiry date');
  if (!expiryParsed.ok) return res.status(400).json({ error: expiryParsed.error });

  if (type === 'ORDER') {
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    const result = await createOutletOrder(
      user,
      outlet,
      body,
      assignedToId,
      dueParsed.value,
      priority || 'MEDIUM'
    );
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.status(201).json({
      message: `Order ${result.order.orderNo} created and added to ${outlet.name}.`,
      deal: serializeDeal(result.deal),
    });
  }

  const productName = cleanDealText(body.productName, 160) || null;
  const batchNo = cleanDealText(body.batchNo, 80) || null;
  let title = cleanDealText(body.title, 160);
  if (!title) {
    if (type === 'OUTSTANDING') title = 'Outstanding';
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
  if (hasOwn(body, 'status') && String(body.status ?? '').trim() !== '') {
    const requested = normalizeDealStatus(type, body.status);
    if (!requested) {
      return res.status(400).json({ error: `Status must be one of: ${DEAL_STATUSES[type].join(', ')}.` });
    }
    status = requested;
  }

  const amountParsed = parseOptionalMoney(body.amount, 'Amount');
  if (!amountParsed.ok) return res.status(400).json({ error: amountParsed.error });
  const paidParsed = parseOptionalMoney(body.paidAmount, 'Paid amount');
  if (!paidParsed.ok) return res.status(400).json({ error: paidParsed.error });
  const qtyParsed = parseOptionalQuantity(body.quantity);
  if (!qtyParsed.ok) return res.status(400).json({ error: qtyParsed.error });

  let amount = amountParsed.value;
  let paidAmount = paidParsed.value;

  if (type === 'OUTSTANDING') {
    if (amount === null || amount <= 0) {
      return res.status(400).json({ error: 'Outstanding amount must be greater than 0.' });
    }
    paidAmount = paidAmount ?? 0;
    if (paidAmount > amount) {
      return res.status(400).json({ error: 'Paid amount cannot be more than the outstanding amount.' });
    }
    if (hasOwn(body, 'status') && status === 'PAID' && !hasOwn(body, 'paidAmount')) {
      paidAmount = amount;
    }
    if (!hasOwn(body, 'status') || String(body.status ?? '').trim() === '') {
      status = computeOutstandingStatus(amount, paidAmount);
    }
  } else if (type === 'EXPIRY') {
    if (qtyParsed.value === null) {
      return res.status(400).json({ error: 'Quantity is required for an expiry entry.' });
    }
  }

  if (type === 'COMPLAINT' || type === 'TASK' || type === 'HIGHLIGHT') {
    priority = priority || 'MEDIUM';
  }

  const created = await db.outletDeal.create({
    data: {
      ownerId: user.id,
      outletId: outlet.id,
      type,
      title,
      description: cleanDealMultiline(body.description, 2000) || null,
      status,
      priority,
      amount,
      paidAmount,
      quantity: qtyParsed.value,
      productName,
      batchNo,
      dueDate: dueParsed.value,
      expiryDate: expiryParsed.value,
      assignedToId,
      createdBy: user.id,
    },
    include: DEAL_INCLUDE,
  });

  await audit({
    userId: user.id,
    action: 'deal_created',
    resourceType: 'outlet_deal',
    resourceId: created.id,
    details: { type, title, outletName: outlet.name, amount: created.amount ?? null, status },
  });

  res.status(201).json({
    message: `${DEAL_TYPE_LABELS[type]} added to ${outlet.name}.`,
    deal: serializeDeal(created),
  });
});

// ============================================================================
// PATCH /api/deals/:id
// ============================================================================
router.patch('/deals/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Deal not found.' });
  const existing = await db.outletDeal.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Deal not found.' });
  const type = normalizeDealType(existing.type);
  if (!type) return res.status(400).json({ error: 'This deal has an unsupported type.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const data: Record<string, any> = {};

  // Shared editable fields
  if (hasOwn(body, 'title') && type !== 'ORDER') {
    const title = cleanDealText(body.title, 160);
    if (!title) return res.status(400).json({ error: 'Title cannot be empty.' });
    data.title = title;
  }
  if (hasOwn(body, 'description')) {
    data.description = cleanDealMultiline(body.description, 2000) || null;
  }
  if (hasOwn(body, 'priority')) {
    const raw = String(body.priority ?? '').trim();
    if (!raw) data.priority = type === 'COMPLAINT' || type === 'TASK' || type === 'HIGHLIGHT' ? 'MEDIUM' : null;
    else {
      const normalized = normalizePriority(raw);
      if (!normalized) {
        return res.status(400).json({ error: `Priority must be one of: ${DEAL_PRIORITIES.join(', ')}.` });
      }
      data.priority = normalized;
    }
  }
  if (hasOwn(body, 'assignedToId')) {
    const resolved = await resolveAssignee(user.id, body.assignedToId);
    if (!resolved.ok) return res.status(400).json({ error: resolved.error });
    data.assignedToId = resolved.value;
  }
  if (hasOwn(body, 'dueDate')) {
    const parsed = parseOptionalDate(body.dueDate, 'Due date');
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    data.dueDate = parsed.value;
  }

  if (type === 'ORDER') {
    for (const blocked of ['amount', 'paidAmount', 'quantity', 'productName', 'batchNo', 'expiryDate', 'outletId', 'items']) {
      if (hasOwn(body, blocked)) {
        return res.status(400).json({
          error: 'Order deals take their items and amount from the linked order. Update the order from Orders instead.',
        });
      }
    }
    let orderUpdate: { id: string; to: OrderStatus; remark: string; history: any[] } | null = null;
    if (hasOwn(body, 'status') && String(body.status ?? '').trim() !== '') {
      const target = normalizeOrderStatus(body.status);
      if (!target) {
        return res.status(400).json({ error: `Status must be one of: ${DEAL_STATUSES.ORDER.join(', ')}.` });
      }
      if (!existing.orderId) {
        return res.status(409).json({ error: 'The linked order no longer exists, so its status cannot be changed.' });
      }
      const order = await db.order.findFirst({
        where: { id: existing.orderId, ownerId: user.id },
        include: { items: { orderBy: { productIndex: 'asc' } } },
      });
      if (!order) {
        return res.status(409).json({ error: 'The linked order no longer exists, so its status cannot be changed.' });
      }
      const current = normalizeOrderStatus(order.status) || 'PENDING';
      if (current !== target) {
        if (!canTransitionOrderStatus(current, target)) {
          return res.status(409).json({
            error: `An order marked as ${orderStatusLabel(current)} cannot be changed to ${orderStatusLabel(target)}.`,
          });
        }
        const remark = cleanDealText(body.remark, 500) || 'Updated from Outlet Master deal panel';
        const history = Array.isArray(order.statusHistory) ? [...(order.statusHistory as any[])] : [];
        history.push({
          from: current,
          status: target,
          at: new Date().toISOString(),
          remark,
          by: user.id,
          byEmail: user.email,
          recordedAt: new Date().toISOString(),
        });
        orderUpdate = { id: order.id, to: target, remark, history };
        data.status = target;
      }
    }
    if (Object.keys(data).length === 0 && !orderUpdate) {
      return res.status(400).json({ error: 'No changes were provided.' });
    }
    if (orderUpdate) {
      await db.order.update({
        where: { id: orderUpdate.id },
        data: {
          status: orderUpdate.to,
          statusDate: new Date(),
          remark: orderUpdate.remark,
          statusHistory: orderUpdate.history as any,
        },
      });
      await audit({
        userId: user.id,
        action: 'order_status_updated',
        resourceType: 'order',
        resourceId: orderUpdate.id,
        details: {
          from: normalizeOrderStatus(existing.status) || existing.status,
          to: orderUpdate.to,
          remark: orderUpdate.remark,
          source: 'outlet_master',
        },
      });
    }
    const updatedOrderDeal = await db.outletDeal.update({
      where: { id: existing.id },
      data,
      include: DEAL_INCLUDE,
    });
    await audit({
      userId: user.id,
      action: 'deal_updated',
      resourceType: 'outlet_deal',
      resourceId: existing.id,
      details: { type, fields: Object.keys(data), outletName: (updatedOrderDeal as any).outlet?.name },
    });
    return res.json({
      message: orderUpdate
        ? `Order status changed to ${orderStatusLabel(orderUpdate.to)}.`
        : 'Deal updated.',
      deal: serializeDeal(updatedOrderDeal),
    });
  }

  // Non-order types
  if (hasOwn(body, 'amount')) {
    const parsed = parseOptionalMoney(body.amount, 'Amount');
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    data.amount = parsed.value;
  }
  if (hasOwn(body, 'paidAmount')) {
    const parsed = parseOptionalMoney(body.paidAmount, 'Paid amount');
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    data.paidAmount = parsed.value;
  }
  if (hasOwn(body, 'quantity')) {
    const parsed = parseOptionalQuantity(body.quantity);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    if (type === 'EXPIRY' && parsed.value === null) {
      return res.status(400).json({ error: 'Quantity is required for an expiry entry.' });
    }
    data.quantity = parsed.value;
  }
  if (hasOwn(body, 'productName')) data.productName = cleanDealText(body.productName, 160) || null;
  if (hasOwn(body, 'batchNo')) data.batchNo = cleanDealText(body.batchNo, 80) || null;
  if (hasOwn(body, 'expiryDate')) {
    const parsed = parseOptionalDate(body.expiryDate, 'Expiry date');
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    data.expiryDate = parsed.value;
  }

  let explicitStatus: string | null = null;
  if (hasOwn(body, 'status') && String(body.status ?? '').trim() !== '') {
    const requested = normalizeDealStatus(type, body.status);
    if (!requested) {
      return res.status(400).json({ error: `Status must be one of: ${DEAL_STATUSES[type].join(', ')}.` });
    }
    explicitStatus = requested;
  }

  if (type === 'OUTSTANDING') {
    const amount = data.amount !== undefined ? data.amount : existing.amount;
    let paid = data.paidAmount !== undefined ? data.paidAmount : existing.paidAmount ?? 0;
    if (!(typeof amount === 'number') || amount < 0) {
      return res.status(400).json({ error: 'Outstanding amount must be a non-negative number.' });
    }
    if (explicitStatus === 'PAID' && !hasOwn(body, 'paidAmount')) paid = amount;
    if (paid === null || paid === undefined) paid = 0;
    if (paid > amount) {
      return res.status(400).json({ error: 'Paid amount cannot be more than the outstanding amount.' });
    }
    data.paidAmount = paid;
    if (explicitStatus) data.status = explicitStatus;
    else if (hasOwn(body, 'amount') || hasOwn(body, 'paidAmount')) {
      data.status = computeOutstandingStatus(amount, paid);
    }
  } else if (explicitStatus) {
    data.status = explicitStatus;
  }

  if (Object.keys(data).length === 0) {
    return res.status(400).json({ error: 'No changes were provided.' });
  }

  const updated = await db.outletDeal.update({
    where: { id: existing.id },
    data,
    include: DEAL_INCLUDE,
  });
  await audit({
    userId: user.id,
    action: 'deal_updated',
    resourceType: 'outlet_deal',
    resourceId: existing.id,
    details: {
      type,
      fields: Object.keys(data),
      status: updated.status,
      outletName: (updated as any).outlet?.name,
    },
  });
  res.json({
    message: `${DEAL_TYPE_LABELS[type]} updated.`,
    deal: serializeDeal(updated),
  });
});

// ============================================================================
// DELETE /api/deals/:id
// ============================================================================
router.delete('/deals/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Deal not found.' });
  const existing = await db.outletDeal.findFirst({
    where: { id, ownerId: user.id },
    include: { outlet: { select: { name: true } } },
  });
  if (!existing) return res.status(404).json({ error: 'Deal not found.' });
  await db.outletDeal.delete({ where: { id: existing.id } });
  await audit({
    userId: user.id,
    action: 'deal_deleted',
    resourceType: 'outlet_deal',
    resourceId: existing.id,
    details: { type: existing.type, title: existing.title, outletName: existing.outlet?.name },
  });
  res.json({
    ok: true,
    message:
      existing.type === 'ORDER'
        ? 'Order removed from this outlet deal list. The order itself stays in Orders.'
        : 'Deal deleted.',
  });
});

export default router;
