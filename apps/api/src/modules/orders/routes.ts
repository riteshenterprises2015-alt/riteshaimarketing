/**
 * Orders API — per-user order management for catalog orders.
 *
 * Strict per-user isolation for every role (OWNER/ADMIN included): a signed-in
 * user only ever lists, views, updates or exports orders that belong to their
 * own catalog (`Order.ownerId === user.id`).
 *
 * GET   /api/orders                 list own orders (+ status summary + filters)
 * GET   /api/orders/export          Excel (.xlsx) or CSV export of own orders
 * GET   /api/orders/:id             own order detail
 * PATCH /api/orders/:id/status      accept / reject / cancel / convert to sale (+ date, remark)
 */
import { Router, Response } from 'express';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth';
import { db } from '../../lib/db';
import { buildCsv, buildXlsx, type XlsxCell } from '../../lib/xlsx';
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  canTransitionOrderStatus,
  formatOrderItemsSummary,
  nextStatusesFor,
  normalizeOrderStatus,
  orderStatusLabel,
  type OrderStatus,
} from '../../services/orders';

const router = Router();

// Scope auth to this router's own paths: an unscoped router.use(authenticate)
// on a router mounted at /api would also intercept unrelated later routes
// (e.g. /api/cron/scheduled-posts) and reject their non-JWT credentials.
router.use('/orders', authenticate);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IST_OFFSET_MS = 330 * 60 * 1000;

function parsePositiveInt(value: unknown, fallback: number, max: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function parseDateBoundary(value: unknown, endOfDay = false): Date | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  // Date-only input (YYYY-MM-DD): treat as start/end of that India day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map((n) => Number.parseInt(n, 10));
    const startIst = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
    const startUtc = startIst - IST_OFFSET_MS;
    return new Date(endOfDay ? startUtc + 24 * 60 * 60 * 1000 - 1 : startUtc);
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

interface OrderFilters {
  status?: string;
  q?: string;
  from?: unknown;
  to?: unknown;
}

function buildOrderWhere(userId: string, filters: OrderFilters): { where: Record<string, any> } | { error: string } {
  const where: Record<string, any> = { ownerId: userId };

  const statusRaw = String(filters.status ?? '').trim();
  if (statusRaw && statusRaw.toLowerCase() !== 'all') {
    const status = normalizeOrderStatus(statusRaw);
    if (!status) {
      return { error: `Invalid status filter. Use one of: ${ORDER_STATUSES.join(', ')}.` };
    }
    where.status = status;
  }

  const from = parseDateBoundary(filters.from, false);
  if (String(filters.from ?? '').trim() && !from) return { error: 'Invalid "from" date filter.' };
  const to = parseDateBoundary(filters.to, true);
  if (String(filters.to ?? '').trim() && !to) return { error: 'Invalid "to" date filter.' };
  if (from || to) {
    where.orderDate = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    };
  }

  const q = String(filters.q ?? '').trim().slice(0, 120);
  if (q) {
    where.OR = [
      { orderNo: { contains: q, mode: 'insensitive' } },
      { customerName: { contains: q, mode: 'insensitive' } },
      { customerPhone: { contains: q, mode: 'insensitive' } },
    ];
  }
  return { where };
}

function serializeOrderItem(item: any) {
  return {
    id: item.id,
    productIndex: item.productIndex,
    name: item.name,
    company: item.company || '',
    category: item.category || '',
    details: item.details || '',
    priceLabel: item.priceLabel || '',
    mrpLabel: item.mrpLabel || '',
    unitPrice: typeof item.unitPrice === 'number' ? item.unitPrice : null,
    quantity: item.quantity,
    freeQty: Number.isFinite(Number(item.freeQty)) ? Number(item.freeQty) : 0,
    discountPercent: typeof item.discountPercent === 'number' ? item.discountPercent : null,
    gstRate: typeof item.gstRate === 'number' ? item.gstRate : null,
    hsn: item.hsn || '',
    itemCode: item.itemCode || '',
    taxableValue: typeof item.taxableValue === 'number' ? item.taxableValue : null,
    gstAmount: typeof item.gstAmount === 'number' ? item.gstAmount : null,
    batchNo: item.batchNo || '',
    expiryDate: item.expiryDate ? new Date(item.expiryDate).toISOString() : null,
    lineTotal: typeof item.lineTotal === 'number' ? item.lineTotal : null,
    photoUrl: item.photoUrl || '',
  };
}

function serializeOrder(order: any) {
  const items = (Array.isArray(order.items) ? order.items : [])
    .map(serializeOrderItem)
    .sort((a: any, b: any) => a.productIndex - b.productIndex);
  const status = normalizeOrderStatus(order.status) || 'PENDING';
  return {
    id: order.id,
    orderNo: order.orderNo,
    status,
    statusLabel: ORDER_STATUS_LABELS[status],
    statusDate: order.statusDate ? new Date(order.statusDate).toISOString() : null,
    remark: order.remark || '',
    orderDate: order.orderDate ? new Date(order.orderDate).toISOString() : null,
    createdAt: order.createdAt ? new Date(order.createdAt).toISOString() : null,
    updatedAt: order.updatedAt ? new Date(order.updatedAt).toISOString() : null,
    customerName: order.customerName || '',
    customerPhone: order.customerPhone || '',
    customerEmail: order.customerEmail || '',
    customerAddress: order.customerAddress || '',
    note: order.note || '',
    subtotal: typeof order.subtotal === 'number' ? order.subtotal : null,
    totalItems: typeof order.totalItems === 'number' ? order.totalItems : items.length,
    totalQuantity:
      typeof order.totalQuantity === 'number'
        ? order.totalQuantity
        : items.reduce((sum: number, i: any) => sum + (Number(i.quantity) || 0), 0),
    profileSlug: order.profileSlug || '',
    items,
    statusHistory: Array.isArray(order.statusHistory) ? order.statusHistory : [],
    allowedNextStatuses: nextStatusesFor(status),
  };
}

function istParts(value: Date | string | null | undefined): { date: string; time: string } {
  if (!value) return { date: '', time: '' };
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return { date: '', time: '' };
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = ist.getUTCFullYear();
  let hours = ist.getUTCHours();
  const minutes = String(ist.getUTCMinutes()).padStart(2, '0');
  const suffix = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return {
    date: `${dd}-${mm}-${yyyy}`,
    time: `${String(hours).padStart(2, '0')}:${minutes} ${suffix}`,
  };
}

// ============================================================================
// GET /api/orders/export — Excel (.xlsx) or CSV download of own orders
// (declared before /orders/:id so "export" is not treated as an id)
// ============================================================================
router.get('/orders/export', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const format = String(req.query.format || 'xlsx').trim().toLowerCase();
  if (!['xlsx', 'csv'].includes(format)) {
    return res.status(400).json({ error: 'Unsupported export format. Use "xlsx" or "csv".' });
  }
  const built = buildOrderWhere(user.id, {
    status: req.query.status as string,
    q: req.query.q as string,
    from: req.query.from,
    to: req.query.to,
  });
  if ('error' in built) return res.status(400).json({ error: built.error });

  const orders = await db.order.findMany({
    where: built.where,
    orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
    take: 5000,
    include: { items: { orderBy: { productIndex: 'asc' } } },
  });

  const header: XlsxCell[] = [
    'Order No',
    'Order Date',
    'Order Time (IST)',
    'Status',
    'Status Date',
    'Status Time (IST)',
    'Party Name',
    'Mobile No',
    'Email',
    'Address',
    'Item Details',
    'Total Items',
    'Total Quantity',
    'Estimated Total (INR)',
    'Remark',
    'Customer Note',
    'Catalog',
    'Last Updated (IST)',
  ];

  const rows: XlsxCell[][] = [header];
  for (const raw of orders as any[]) {
    const o = serializeOrder(raw);
    const orderIst = istParts(o.orderDate);
    const statusIst = istParts(o.statusDate);
    const updatedIst = istParts(o.updatedAt);
    const itemSummary =
      formatOrderItemsSummary(
        o.items.map((i: any) => ({
          name: i.name,
          company: i.company,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          lineTotal: i.lineTotal,
          priceLabel: i.priceLabel,
        }))
      ) || '';
    rows.push([
      o.orderNo,
      orderIst.date,
      orderIst.time,
      o.statusLabel,
      statusIst.date,
      statusIst.time,
      o.customerName,
      o.customerPhone,
      o.customerEmail,
      o.customerAddress,
      itemSummary,
      o.totalItems,
      o.totalQuantity,
      o.subtotal,
      o.remark,
      o.note,
      o.profileSlug,
      `${updatedIst.date} ${updatedIst.time}`.trim(),
    ]);
  }

  const stampIst = new Date(Date.now() + IST_OFFSET_MS);
  const stamp = `${stampIst.getUTCFullYear()}${String(stampIst.getUTCMonth() + 1).padStart(2, '0')}${String(
    stampIst.getUTCDate()
  ).padStart(2, '0')}-${String(stampIst.getUTCHours()).padStart(2, '0')}${String(stampIst.getUTCMinutes()).padStart(2, '0')}`;

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (format === 'csv') {
    const body = buildCsv(rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="orders-${stamp}.csv"`);
    res.setHeader('Content-Length', body.length);
    await db.auditLog.create({
      data: {
        userId: user.id,
        action: 'orders_exported',
        resourceType: 'order',
        resourceId: user.id,
        details: { format: 'csv', count: orders.length, filters: { status: req.query.status || null, q: req.query.q || null } },
      },
    });
    return res.end(body);
  }

  const body = buildXlsx(rows, {
    name: 'Orders',
    columnWidths: [22, 12, 11, 18, 12, 11, 22, 16, 26, 30, 60, 10, 12, 18, 28, 28, 20, 20],
  });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="orders-${stamp}.xlsx"`);
  res.setHeader('Content-Length', body.length);
  await db.auditLog.create({
    data: {
      userId: user.id,
      action: 'orders_exported',
      resourceType: 'order',
      resourceId: user.id,
      details: { format: 'xlsx', count: orders.length, filters: { status: req.query.status || null, q: req.query.q || null } },
    },
  });
  return res.end(body);
});

// ============================================================================
// GET /api/orders — own orders list
// ============================================================================
router.get('/orders', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const page = parsePositiveInt(req.query.page, 1, 100000);
  const limit = parsePositiveInt(req.query.limit, 20, 100);
  const built = buildOrderWhere(user.id, {
    status: req.query.status as string,
    q: req.query.q as string,
    from: req.query.from,
    to: req.query.to,
  });
  if ('error' in built) return res.status(400).json({ error: built.error });

  const [total, rows, grouped] = await Promise.all([
    db.order.count({ where: built.where }),
    db.order.findMany({
      where: built.where,
      orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: { items: { orderBy: { productIndex: 'asc' } } },
    }),
    db.order.groupBy({
      by: ['status'],
      where: { ownerId: user.id },
      _count: { _all: true },
    }),
  ]);

  const byStatus: Record<string, number> = { PENDING: 0, ACCEPTED: 0, REJECTED: 0, CANCELLED: 0, SALE: 0 };
  for (const row of (Array.isArray(grouped) ? grouped : []) as any[]) {
    const key = normalizeOrderStatus(row.status);
    if (!key) continue;
    byStatus[key] = Number(row._count?._all ?? 0);
  }
  const allTotal = Object.values(byStatus).reduce((sum, n) => sum + n, 0);

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    orders: (rows || []).map(serializeOrder),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    summary: {
      total: allTotal,
      byStatus,
      pending: byStatus.PENDING,
      accepted: byStatus.ACCEPTED,
      rejected: byStatus.REJECTED,
      cancelled: byStatus.CANCELLED,
      sale: byStatus.SALE,
    },
  });
});

// ============================================================================
// GET /api/orders/:id — own order detail
// ============================================================================
router.get('/orders/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Order not found.' });
  const order = await db.order.findFirst({
    where: { id, ownerId: user.id },
    include: { items: { orderBy: { productIndex: 'asc' } } },
  });
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ order: serializeOrder(order) });
});

// ============================================================================
// PATCH /api/orders/:id/status — accept / reject / cancel / convert to sale
// ============================================================================
router.patch('/orders/:id/status', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Order not found.' });

  const body = (req.body || {}) as { status?: unknown; remark?: unknown; statusDate?: unknown };
  const target = normalizeOrderStatus(body.status);
  if (!target) {
    return res.status(400).json({
      error: 'Choose a valid action: Accept, Reject, Cancel or Convert to Sale.',
    });
  }
  if (body.remark !== undefined && body.remark !== null && typeof body.remark !== 'string') {
    return res.status(400).json({ error: 'Remark must be text.' });
  }
  const remarkInput = body.remark === undefined || body.remark === null ? null : String(body.remark).trim();
  if (remarkInput !== null && remarkInput.length > 500) {
    return res.status(400).json({ error: 'Remark is too long (maximum 500 characters).' });
  }
  let statusDate = new Date();
  if (body.statusDate !== undefined && body.statusDate !== null && String(body.statusDate).trim() !== '') {
    const parsed = new Date(String(body.statusDate));
    if (Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ error: 'Enter a valid action date.' });
    }
    statusDate = parsed;
  }

  const existing = await db.order.findFirst({
    where: { id, ownerId: user.id },
    include: { items: { orderBy: { productIndex: 'asc' } } },
  });
  if (!existing) return res.status(404).json({ error: 'Order not found.' });

  const current = normalizeOrderStatus(existing.status) || 'PENDING';
  if (current === target) {
    return res.status(400).json({ error: `This order is already marked as ${orderStatusLabel(current)}.` });
  }
  if (!canTransitionOrderStatus(current, target)) {
    return res.status(409).json({
      error: `An order marked as ${orderStatusLabel(current)} cannot be changed to ${orderStatusLabel(target)}.`,
    });
  }

  const history = Array.isArray(existing.statusHistory) ? [...(existing.statusHistory as any[])] : [];
  history.push({
    from: current,
    status: target,
    at: statusDate.toISOString(),
    remark: remarkInput ?? '',
    by: user.id,
    byEmail: user.email,
    recordedAt: new Date().toISOString(),
  });

  const updated = await db.order.update({
    where: { id: existing.id },
    data: {
      status: target,
      statusDate,
      ...(remarkInput !== null ? { remark: remarkInput } : {}),
      statusHistory: history as any,
    },
    include: { items: { orderBy: { productIndex: 'asc' } } },
  });

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: 'order_status_updated',
      resourceType: 'order',
      resourceId: existing.id,
      details: {
        orderNo: existing.orderNo,
        from: current,
        to: target,
        remark: remarkInput ?? '',
        statusDate: statusDate.toISOString(),
      },
    },
  });

  // Keep the outlet-linked deal row (created from Outlet Master) in sync with
  // the order status. Older databases/tests without the table simply skip it.
  try {
    const outletDeal: any = (db as any).outletDeal;
    if (outletDeal && typeof outletDeal.updateMany === 'function') {
      await outletDeal.updateMany({
        where: { orderId: existing.id, ownerId: user.id },
        data: { status: target },
      });
    }
  } catch {
    /* order status update must not fail because the outlet deal link could not sync */
  }

  res.json({
    message: `Order ${existing.orderNo} marked as ${orderStatusLabel(target)}.`,
    order: serializeOrder(updated),
  });
});

export default router;
export type { OrderStatus };
