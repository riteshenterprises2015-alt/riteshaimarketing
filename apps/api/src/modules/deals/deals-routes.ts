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
import multer from 'multer';
import { randomBytes } from 'node:crypto';
import { db } from '../../lib/db';
import { buildXlsx, type XlsxCell } from '../../lib/xlsx';
import { parseSheetBuffer, SheetReadError } from '../../lib/sheet-reader';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth';
import { getBusinessProfile, type BusinessItem, type BusinessProfileData } from '../../services/business-profile';
import { catalogProductsFromProfile, type CatalogProduct } from '../../services/catalog';
import {
  canTransitionOrderStatus,
  generateOrderNo,
  nextStatusesFor,
  normalizeOrderStatus,
  orderStatusLabel,
  parsePriceValue,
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
  OUTSTANDING_IMPORT_FIELDS,
  cleanDealMultiline,
  cleanDealText,
  computeOutstandingStatus,
  dealStatusLabel,
  normalizeDealStatus,
  normalizeDealType,
  normalizePriority,
  parseImportDate,
  parseImportNumber,
  suggestOutstandingMapping,
  type DealType,
} from '../../services/deals';

const router = Router();

// Scoped to /deals* so this router (mounted at /api) never intercepts other
// routes such as /api/cron/scheduled-posts.
router.use('/deals', authenticate);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_IMPORT_MB = 8;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_MB * 1024 * 1024, files: 1 },
});

export const DEAL_INCLUDE: any = {
  outlet: { select: { id: true, name: true, outletCode: true, area: true, route: true, phone: true, city: true, color: true } },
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
        select: {
          id: true,
          productIndex: true,
          name: true,
          company: true,
          itemCode: true,
          hsn: true,
          quantity: true,
          freeQty: true,
          unitPrice: true,
          discountPercent: true,
          gstRate: true,
          taxableValue: true,
          gstAmount: true,
          batchNo: true,
          expiryDate: true,
          lineTotal: true,
        },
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
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[,\sâ‚¹]/g, ''));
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

export function serializeDeal(row: any) {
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
          itemCode: i.itemCode || '',
          hsn: i.hsn || '',
          quantity: i.quantity,
          freeQty: Number.isFinite(Number(i.freeQty)) ? Number(i.freeQty) : 0,
          unitPrice: typeof i.unitPrice === 'number' ? i.unitPrice : null,
          discountPercent: typeof i.discountPercent === 'number' ? i.discountPercent : null,
          gstRate: typeof i.gstRate === 'number' ? i.gstRate : null,
          taxableValue: typeof i.taxableValue === 'number' ? i.taxableValue : null,
          gstAmount: typeof i.gstAmount === 'number' ? i.gstAmount : null,
          batchNo: i.batchNo || '',
          expiryDate: iso(i.expiryDate),
          lineTotal: typeof i.lineTotal === 'number' ? i.lineTotal : null,
        })),
        allowedNextStatuses: nextStatusesFor(row.order.status),
      }
    : null;
  const outstandingAmount =
    type === 'OUTSTANDING' ? Math.max(0, roundMoney((amount || 0) - (paidAmount || 0))) : null;
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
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
    billNo: row.billNo || '',
    billDate: iso(row.billDate),
    remark: row.remark || '',
    billValue:
      type === 'OUTSTANDING'
        ? typeof meta.billValue === 'number'
          ? meta.billValue
          : amount
        : null,
    recd:
      type === 'OUTSTANDING'
        ? typeof meta.recd === 'number'
          ? meta.recd
          : paidAmount
        : null,
    due:
      type === 'OUTSTANDING'
        ? typeof meta.due === 'number'
          ? meta.due
          : outstandingAmount
        : null,
    deletedAt: iso(row.deletedAt),
    quoteNo: meta.quoteNo || null,
    highlightedBy: meta.highlightedBy || null,
    highlightedAt: meta.highlightedAt || null,
    items: Array.isArray(meta.items) ? meta.items : null,
    validUntil: meta.validUntil || null,
    totals: meta.totals || null,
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
          color: row.outlet.color || '',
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
    where: { ownerId: user.id, deletedAt: null },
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
  const deletedOnly = String(req.query.deleted ?? '') === 'true';
  const baseWhere: Record<string, any> = { ownerId: user.id };
  if (deletedOnly) {
    if (type && type !== 'OUTSTANDING') {
      return res.status(400).json({ error: 'Deleted records are available for Outstanding only.' });
    }
    baseWhere.deletedAt = { not: null };
    if (!type) type = 'OUTSTANDING';
  } else {
    baseWhere.deletedAt = null;
  }
  if (outletIdRaw) baseWhere.outletId = outletIdRaw;
  if (priority) baseWhere.priority = priority;
  if (assignedToId) baseWhere.assignedToId = assignedToId;
  if (q) {
    baseWhere.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { productName: { contains: q, mode: 'insensitive' } },
      { batchNo: { contains: q, mode: 'insensitive' } },
      { billNo: { contains: q, mode: 'insensitive' } },
      { remark: { contains: q, mode: 'insensitive' } },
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

export interface PreparedOrderLine {
  productIndex: number;
  name: string;
  company: string | null;
  category: string | null;
  details: string | null;
  priceLabel: string | null;
  mrpLabel: string | null;
  unitPrice: number | null;
  quantity: number;
  freeQty: number;
  discountPercent: number | null;
  gstRate: number | null;
  hsn: string | null;
  itemCode: string | null;
  batchNo: string | null;
  expiryDate: Date | null;
  taxableValue: number | null;
  gstAmount: number | null;
  lineTotal: number | null;
  photoUrl: string | null;
}

function parseRatePercent(value: unknown, label: string): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === '' || value === null || value === undefined) return { ok: true, value: null };
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[,\s%]/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false, error: label + ' must be between 0 and 100.' };
  return { ok: true, value: Math.round(n * 100) / 100 };
}

/**
 * Build priced order/quotation lines from the Product Master (bulk items).
 * Supports lookup by productIndex, Item Code or Barcode, custom items, free
 * quantity, editable rate, discount % and GST %. Without discount/GST the line
 * total stays unitPrice * quantity, so older catalog orders are unchanged.
 */
export async function buildItemLines(
  user: { id: string; role: string },
  rawItems: any[]
): Promise<{ ok: true; lines: PreparedOrderLine[] } | { ok: false; status: number; error: string }> {
  if (rawItems.length === 0) {
    return { ok: false, status: 400, error: 'Add at least one product or item.' };
  }
  if (rawItems.length > 50) {
    return { ok: false, status: 400, error: 'At most 50 different items can be added at once.' };
  }
  const loaded = await getBusinessProfile(user.id, user.role);
  const items: BusinessItem[] = Array.isArray(loaded.profile.items) ? (loaded.profile.items as BusinessItem[]) : [];
  const catalog = catalogProductsFromProfile(loaded.profile);
  const lines: PreparedOrderLine[] = [];

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i] && typeof rawItems[i] === 'object' ? rawItems[i] : {};
    const qtyNum = Number(raw.quantity);
    if (!Number.isFinite(qtyNum) || !Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 9999) {
      return { ok: false, status: 400, error: 'Each order item needs a quantity between 1 and 9,999.' };
    }
    let freeQty = 0;
    if (raw.freeQty !== undefined && raw.freeQty !== null && String(raw.freeQty).trim() !== '') {
      const fq = Number(raw.freeQty);
      if (!Number.isFinite(fq) || !Number.isInteger(fq) || fq < 0 || fq > 99999) {
        return { ok: false, status: 400, error: 'Free quantity must be a whole number of 0 or more.' };
      }
      freeQty = fq;
    }
    const priceParsed = parseOptionalMoney(raw.unitPrice, 'Unit price');
    if (!priceParsed.ok) return { ok: false, status: 400, error: priceParsed.error };
    const discParsed = parseRatePercent(raw.discountPercent ?? raw.discount, 'Discount %');
    if (!discParsed.ok) return { ok: false, status: 400, error: discParsed.error };
    const gstParsed = parseRatePercent(raw.gstRate ?? raw.gst, 'GST %');
    if (!gstParsed.ok) return { ok: false, status: 400, error: gstParsed.error };
    const batchNo = cleanDealText(raw.batchNo, 80) || null;
    const expiryParsed = parseOptionalDate(raw.expiryDate, 'Expiry date');
    if (!expiryParsed.ok) return { ok: false, status: 400, error: expiryParsed.error };

    const hasIndex = raw.productIndex !== undefined && raw.productIndex !== null && raw.productIndex !== '';
    const idxNum = hasIndex ? Number(raw.productIndex) : NaN;
    let product: CatalogProduct | null = null;
    let ext: BusinessItem | null = null;
    let productIndex = NaN;
    if (hasIndex && Number.isInteger(idxNum) && idxNum >= 0 && idxNum < catalog.length && catalog[idxNum] && catalog[idxNum].name) {
      product = catalog[idxNum];
      ext = items[idxNum] || null;
      productIndex = idxNum;
    } else {
      const code = String(raw.itemCode ?? '').trim().toLowerCase();
      const barcode = String(raw.barcode ?? '').trim().toLowerCase();
      if (code || barcode) {
        for (let p = 0; p < items.length; p++) {
          const it: any = items[p];
          if (!it || !it.name) continue;
          if (
            (code && String(it.itemCode || '').trim().toLowerCase() === code) ||
            (barcode && String(it.barcode || '').trim().toLowerCase() === barcode)
          ) {
            ext = it;
            product = catalog[p] || null;
            productIndex = p;
            break;
          }
        }
      }
    }
    const name = product ? String(product.name).slice(0, 200) : cleanDealText(raw.name, 200);
    if (!name) {
      return {
        ok: false,
        status: 400,
        error: hasIndex
          ? 'One of the selected products no longer exists in Product Master. Pick it again or add a custom item.'
          : 'Enter a product name or choose a product from Product Master.',
      };
    }
    if (!product) productIndex = Number.isInteger(idxNum) && idxNum >= 0 ? idxNum : i;

    const productRate = product ? product.rate : null;
    const unitPrice =
      priceParsed.value !== null ? priceParsed.value : product ? (productRate !== null ? productRate : null) : null;
    const productGst = ext ? parseRatePercent((ext as any).gst, 'GST %') : ({ ok: true, value: null } as const);
    const gstRate = gstParsed.value !== null ? gstParsed.value : productGst.ok ? productGst.value : null;
    const discountPercent = discParsed.value;
    const gross = unitPrice !== null ? roundMoney(unitPrice * qtyNum) : null;
    const discountValue = gross !== null ? roundMoney(gross * ((discountPercent ?? 0) / 100)) : null;
    const taxableValue = gross !== null ? roundMoney(gross - (discountValue ?? 0)) : null;
    const gstAmount = taxableValue !== null ? roundMoney(taxableValue * ((gstRate ?? 0) / 100)) : null;
    const lineTotal = taxableValue !== null ? roundMoney(taxableValue + (gstAmount ?? 0)) : null;

    lines.push({
      productIndex,
      name,
      company: product ? product.company.slice(0, 160) || null : cleanDealText(raw.company, 160) || null,
      category: product ? product.category.slice(0, 120) || null : cleanDealText(raw.category, 120) || null,
      details: product ? product.details.slice(0, 2000) || null : cleanDealText(raw.details, 2000) || null,
      priceLabel: product ? product.price || null : null,
      mrpLabel: product ? product.mrp || null : null,
      unitPrice,
      quantity: qtyNum,
      freeQty,
      discountPercent,
      gstRate,
      hsn: ext ? String((ext as any).hsn || '').slice(0, 40) || null : cleanDealText(raw.hsn, 40) || null,
      itemCode: ext
        ? String((ext as any).itemCode || '').slice(0, 120) || null
        : cleanDealText(raw.itemCode, 120) || null,
      batchNo,
      expiryDate: expiryParsed.value,
      taxableValue,
      gstAmount,
      lineTotal,
      photoUrl: product ? product.photoUrl || null : null,
    });
  }
  return { ok: true, lines };
}

export function linesToMetaItems(lines: PreparedOrderLine[]) {
  return lines.map((l) => ({
    productIndex: l.productIndex,
    name: l.name,
    company: l.company || '',
    category: l.category || '',
    itemCode: l.itemCode || '',
    hsn: l.hsn || '',
    quantity: l.quantity,
    freeQty: l.freeQty,
    unitPrice: l.unitPrice,
    mrpLabel: l.mrpLabel || '',
    priceLabel: l.priceLabel || '',
    discountPercent: l.discountPercent,
    gstRate: l.gstRate,
    taxableValue: l.taxableValue,
    gstAmount: l.gstAmount,
    batchNo: l.batchNo || '',
    expiryDate: iso(l.expiryDate),
    lineTotal: l.lineTotal,
  }));
}

export function quotationTotals(lines: PreparedOrderLine[]) {
  const priced = lines.filter((l) => l.lineTotal !== null);
  const taxable = roundMoney(priced.reduce((sum, l) => sum + (l.taxableValue ?? 0), 0));
  const gst = roundMoney(priced.reduce((sum, l) => sum + (l.gstAmount ?? 0), 0));
  const grandTotal = roundMoney(priced.reduce((sum, l) => sum + (l.lineTotal as number), 0));
  return {
    subtotal: taxable,
    taxableValue: taxable,
    gstAmount: gst,
    grandTotal,
    totalItems: lines.length,
    totalQuantity: lines.reduce((sum, l) => sum + l.quantity, 0),
    totalFreeQty: lines.reduce((sum, l) => sum + l.freeQty, 0),
  };
}

function generateQuoteNo(now: Date): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return 'QTN-' + y + m + d + '-' + randomBytes(2).toString('hex').toUpperCase();
}

export function buildQuotationRecord(
  user: { id: string; email: string },
  outlet: any,
  body: Record<string, any>,
  lines: PreparedOrderLine[],
  validUntil: Date | null,
  assignedToId: string | null,
  priority: string | null,
  status: string
) {
  const now = new Date();
  const quoteNo = generateQuoteNo(now);
  const totals = quotationTotals(lines);
  const title = cleanDealText(body.title, 160) || ('Quotation ' + quoteNo);
  const description = cleanDealMultiline(body.description ?? body.notes, 1000) || null;
  return {
    ownerId: user.id,
    outletId: outlet.id,
    type: 'QUOTATION',
    title,
    description,
    status,
    priority,
    amount: totals.grandTotal,
    paidAmount: null,
    dueDate: validUntil,
    assignedToId: assignedToId ?? outlet.salesmanId ?? null,
    createdBy: user.id,
    metadata: {
      quoteNo,
      items: linesToMetaItems(lines),
      validUntil: iso(validUntil),
      totals,
      notes: description,
      source: cleanDealText(body.source, 40) || 'DEAL_PANEL',
    },
  };
}

export async function createOutletOrder(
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
  const built = await buildItemLines(user, rawItems);
  if (!built.ok) return built;
  const snapshots = built.lines;

  const priced = snapshots.filter((s) => s.lineTotal !== null);
  const subtotal = priced.length
    ? roundMoney(priced.reduce((sum, s) => sum + (s.lineTotal as number), 0))
    : null;
  const totalItems = snapshots.length;
  const totalQuantity = snapshots.reduce((sum, s) => sum + s.quantity, 0);
  const now = new Date();
  const note = cleanDealText(body.note || body.description, 500) || ('Outlet: ' + outlet.name + ' (' + outlet.outletCode + ')');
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
      title: 'Order ' + createdOrder.orderNo,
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

  if (type === 'QUOTATION') {
    const built = await buildItemLines(user, Array.isArray(body.items) ? body.items : []);
    if (!built.ok) return res.status(built.status).json({ error: built.error });
    const validParsed = parseOptionalDate(body.validUntil, 'Valid until');
    if (!validParsed.ok) return res.status(400).json({ error: validParsed.error });
    let status = DEAL_DEFAULT_STATUS.QUOTATION;
    if (hasOwn(body, 'status') && String(body.status ?? '').trim() !== '') {
      const requested = normalizeDealStatus('QUOTATION', body.status);
      if (!requested) {
        return res.status(400).json({ error: 'Status must be one of: ' + DEAL_STATUSES.QUOTATION.join(', ') + '.' });
      }
      status = requested;
    }
    const record = buildQuotationRecord(
      user,
      outlet,
      body,
      built.lines,
      validParsed.value,
      assignedToId,
      priority || 'MEDIUM',
      status
    );
    const createdQuote = await db.outletDeal.create({ data: record, include: DEAL_INCLUDE });
    await audit({
      userId: user.id,
      action: 'deal_created',
      resourceType: 'outlet_deal',
      resourceId: createdQuote.id,
      details: {
        type: 'QUOTATION',
        title: createdQuote.title,
        outletName: outlet.name,
        amount: createdQuote.amount ?? null,
        status,
      },
    });
    return res.status(201).json({
      message: 'Quotation ' + record.metadata.quoteNo + ' created for ' + outlet.name + '.',
      deal: serializeDeal(createdQuote),
    });
  }

  const productName = cleanDealText(body.productName, 160) || null;
  const batchNo = cleanDealText(body.batchNo, 80) || null;
  const billNoRaw = cleanDealText(body.billNo, 80);
  const billNo = billNoRaw || null;
  const billDateParsed = parseOptionalDate(body.billDate, 'Bill date');
  if (!billDateParsed.ok) return res.status(400).json({ error: billDateParsed.error });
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

  let metadata: Record<string, any> | undefined;
  if (type === 'HIGHLIGHT') {
    metadata = {
      highlightedBy: cleanDealText(body.highlightedBy, 120) || user.email || '',
      highlightedAt: new Date().toISOString(),
    };
  } else if (type === 'OUTSTANDING') {
    metadata = { source: cleanDealText(body.source, 40) || 'DEAL_PANEL' };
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
      billNo: type === 'OUTSTANDING' ? billNo : null,
      billDate: type === 'OUTSTANDING' ? billDateParsed.value : null,
      remark: type === 'OUTSTANDING' ? remark : null,
      assignedToId,
      createdBy: user.id,
      ...(metadata ? { metadata } : {}),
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
  if ((existing as any).deletedAt) {
    return res.status(409).json({ error: 'This record is in Deleted Records. Restore it before editing.' });
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const data: Record<string, any> = {};

  if (type === 'HIGHLIGHT' && hasOwn(body, 'highlightedBy')) {
    const existingMeta = existing.metadata && typeof existing.metadata === 'object' ? (existing.metadata as any) : {};
    data.metadata = {
      ...existingMeta,
      highlightedBy: cleanDealText(body.highlightedBy, 120) || null,
      highlightedAt: existingMeta.highlightedAt || new Date().toISOString(),
    };
  }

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
    if (hasOwn(body, 'billNo')) data.billNo = cleanDealText(body.billNo, 80) || null;
    if (hasOwn(body, 'billDate')) {
      const parsed = parseOptionalDate(body.billDate, 'Bill date');
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });
      data.billDate = parsed.value;
    }
    if (hasOwn(body, 'remark')) data.remark = cleanDealText(body.remark, 500) || null;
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

  if (type === 'QUOTATION') {
    const existingMeta = existing.metadata && typeof existing.metadata === 'object' ? { ...(existing.metadata as any) } : {};
    let metaChanged = false;
    if (hasOwn(body, 'validUntil')) {
      const parsed = parseOptionalDate(body.validUntil, 'Valid until');
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });
      existingMeta.validUntil = iso(parsed.value);
      data.dueDate = parsed.value;
      metaChanged = true;
    }
    if (hasOwn(body, 'items')) {
      const built = await buildItemLines(user, Array.isArray(body.items) ? body.items : []);
      if (!built.ok) return res.status(built.status).json({ error: built.error });
      const totals = quotationTotals(built.lines);
      existingMeta.items = linesToMetaItems(built.lines);
      existingMeta.totals = totals;
      data.amount = totals.grandTotal;
      metaChanged = true;
    }
    if (hasOwn(body, 'notes')) {
      existingMeta.notes = cleanDealMultiline(body.notes, 1000) || null;
      metaChanged = true;
    }
    if (metaChanged) data.metadata = existingMeta;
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
  const deleteType = normalizeDealType(existing.type);
  if (deleteType === 'OUTSTANDING') {
    if ((existing as any).deletedAt) {
      return res.json({ ok: true, softDeleted: true, message: 'This outstanding record is already in Deleted Records.' });
    }
    await db.outletDeal.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
    await audit({
      userId: user.id,
      action: 'deal_deleted',
      resourceType: 'outlet_deal',
      resourceId: existing.id,
      details: { type: existing.type, title: existing.title, outletName: existing.outlet?.name, soft: true },
    });
    return res.json({
      ok: true,
      softDeleted: true,
      id: existing.id,
      message: 'Outstanding record moved to Deleted Records. You can restore it from there.',
    });
  }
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

// ============================================================================
// Outstanding â€” Excel import (template / preview / commit), bulk delete,
// deleted-records view and restore. Legacy party-grouped statements (party
// header rows followed by bill rows with leading "*") are supported too.
// ============================================================================

function handleSheetUpload(req: any, res: any): Promise<{ file?: Express.Multer.File; error?: string; status?: number }> {
  return new Promise((resolve) => {
    upload.single('file')(req, res, (err: any) => {
      if (err) {
        resolve({
          error: err.code === 'LIMIT_FILE_SIZE' ? 'The file is too large. Maximum size is ' + MAX_IMPORT_MB + ' MB.' : err.message || 'Upload failed.',
          status: err.code === 'LIMIT_FILE_SIZE' ? 413 : 400,
        });
      } else {
        resolve({ file: (req as any).file });
      }
    });
  });
}

function collapseSpaces(value: string): string {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

interface OutstandingParsedRow {
  rowNumber: number;
  outletName: string;
  billNo: string;
  billDate: string | null;
  dueDate: string | null;
  remark: string;
  billValue: number;
  recd: number;
  due: number;
}

function parseOutstandingSheet(
  rows: string[][],
  mappingInput?: Record<string, string | null> | null
): {
  columns: string[];
  mapping: Record<string, string | null>;
  parsed: OutstandingParsedRow[];
  errors: string[];
} {
  const cellRows = (rows || []).map((r) => (r || []).map((c) => String(c ?? '').trim()));
  let headerIndex = -1;
  let columns: string[] = [];
  let detected: Record<string, string | null> = {};
  for (let i = 0; i < Math.min(cellRows.length, 40); i++) {
    const cells = cellRows[i] || [];
    if (!cells.some(Boolean)) continue;
    const norm = cells.map((c, idx) => c || 'Column ' + (idx + 1));
    const m = suggestOutstandingMapping(norm);
    if (m.billNo && m.billValue) {
      headerIndex = i;
      columns = norm;
      detected = m;
      break;
    }
  }
  if (headerIndex < 0) {
    throw new Error('Could not find the header row. The sheet needs at least Bill No and Bill Value / Bill Amt columns.');
  }
  let mapping = detected;
  if (mappingInput) {
    const provided = Object.entries(mappingInput).filter(([, v]) => !!v);
    if (provided.length > 0) {
      mapping = {};
      for (const field of OUTSTANDING_IMPORT_FIELDS) {
        const requested = mappingInput[field.key];
        mapping[field.key] = requested && columns.includes(String(requested)) ? String(requested) : null;
      }
    }
  }
  if (!mapping.billNo || !mapping.billValue) {
    throw new Error('Map both the Bill No and Bill Value columns before importing.');
  }
  const colIndex = (key: string): number => {
    const col = mapping[key];
    return col ? columns.indexOf(col) : -1;
  };
  const idx = {
    outlet: colIndex('outlet'),
    billNo: colIndex('billNo'),
    billDate: colIndex('billDate'),
    remark: colIndex('remark'),
    billValue: colIndex('billValue'),
    recd: colIndex('recd'),
    due: colIndex('due'),
    dueDate: colIndex('dueDate'),
  };
  const get = (row: string[], i: number): string => (i >= 0 ? String(row[i] ?? '').trim() : '');

  let currentParty = '';
  const parsed: OutstandingParsedRow[] = [];
  const errors: string[] = [];
  for (let r = headerIndex + 1; r < cellRows.length; r++) {
    const row = cellRows[r] || [];
    if (!row.some(Boolean)) continue;
    const excelRow = r + 1;
    const partyCell = collapseSpaces(get(row, idx.outlet));
    const billNoRaw = get(row, idx.billNo);
    const billValueN = parseImportNumber(get(row, idx.billValue));
    if (!billNoRaw) {
      if (partyCell) currentParty = partyCell;
      if (billValueN !== null && billValueN !== 0) {
        errors.push('Row ' + excelRow + ': Bill No is missing' + (partyCell ? ' for ' + partyCell : '') + '.');
      }
      continue;
    }
    const outletName = collapseSpaces(partyCell || currentParty).slice(0, 160);
    if (!outletName) {
      errors.push('Row ' + excelRow + ': Party / Outlet name is missing.');
      continue;
    }
    const billNo = billNoRaw.replace(/^\*+/, '').trim().slice(0, 80);
    if (!billNo) {
      errors.push('Row ' + excelRow + ': Bill No is missing.');
      continue;
    }
    if (billValueN === null || billValueN <= 0) {
      errors.push('Row ' + excelRow + ' (' + billNo + '): Bill Value must be a number greater than 0.');
      continue;
    }
    const billValue = roundMoney(billValueN);
    let recd = parseImportNumber(get(row, idx.recd));
    if (recd === null) recd = 0;
    recd = roundMoney(Math.max(0, recd));
    const dueRaw = parseImportNumber(get(row, idx.due));
    const due = dueRaw === null ? roundMoney(Math.max(0, billValue - recd)) : roundMoney(dueRaw);
    if (due < 0) {
      errors.push('Row ' + excelRow + ' (' + billNo + '): Due amount cannot be negative.');
      continue;
    }
    const billDate = parseImportDate(get(row, idx.billDate));
    const dueDate = parseImportDate(get(row, idx.dueDate));
    parsed.push({
      rowNumber: excelRow,
      outletName,
      billNo,
      billDate: iso(billDate),
      dueDate: iso(dueDate),
      remark: get(row, idx.remark).slice(0, 500),
      billValue,
      recd,
      due,
    });
  }
  return { columns, mapping, parsed, errors };
}

function readMappingField(body: any): Record<string, string | null> | null {
  const raw = body?.mapping;
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string | null>) : null;
  } catch {
    return null;
  }
}

// GET /api/deals/outstanding/import/template
router.get('/deals/outstanding/import/template', async (_req: AuthenticatedRequest, res: Response) => {
  const headers = OUTSTANDING_IMPORT_FIELDS.map((f) => f.label);
  const sample: XlsxCell[] = [
    'A.K ENTERPRISES AKOLA',
    'SC03304',
    '31-Mar-2024',
    'Enter party remark',
    '13116',
    '0',
    '13116',
    '31-Mar-2024',
  ];
  const buffer = buildXlsx([headers as XlsxCell[], sample], {
    name: 'Outstanding',
    columnWidths: [28, 16, 14, 28, 14, 14, 14, 14],
  });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="outstanding-import-sample.xlsx"');
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

// POST /api/deals/outstanding/import/preview
router.post('/deals/outstanding/import/preview', async (req: AuthenticatedRequest, res: Response) => {
  const up = await handleSheetUpload(req, res);
  if (up.error) return res.status(up.status || 400).json({ error: up.error });
  const file = up.file;
  if (!file) return res.status(400).json({ error: 'Attach an .xlsx or .csv file in the "file" field.' });
  try {
    const sheet = await parseSheetBuffer(file.buffer, file.originalname || 'outstanding.xlsx');
    const result = parseOutstandingSheet(sheet.rows || []);
    res.json({
      columns: result.columns,
      mapping: result.mapping,
      fields: OUTSTANDING_IMPORT_FIELDS,
      sampleRows: result.parsed.slice(0, 15),
      totalRows: result.parsed.length,
      errors: result.errors.slice(0, 20),
    });
  } catch (err: any) {
    if (err instanceof SheetReadError) return res.status(400).json({ error: err.message });
    res.status(400).json({ error: err?.message || 'Could not read the uploaded file.' });
  }
});

// POST /api/deals/outstanding/import
router.post('/deals/outstanding/import', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const up = await handleSheetUpload(req, res);
  if (up.error) return res.status(up.status || 400).json({ error: up.error });
  const file = up.file;
  if (!file) return res.status(400).json({ error: 'Attach an .xlsx or .csv file in the "file" field.' });
  const mappingInput = readMappingField(req.body);
  let result: ReturnType<typeof parseOutstandingSheet>;
  try {
    const sheet = await parseSheetBuffer(file.buffer, file.originalname || 'outstanding.xlsx');
    result = parseOutstandingSheet(sheet.rows || [], mappingInput);
  } catch (err: any) {
    if (err instanceof SheetReadError) return res.status(400).json({ error: err.message });
    return res.status(400).json({ error: err?.message || 'Could not read the uploaded file.' });
  }
  if (result.parsed.length === 0) {
    return res.status(400).json({
      error: 'No bill rows were found in the sheet.' + (result.errors[0] ? ' ' + result.errors[0] : ''),
      errors: result.errors.slice(0, 20),
    });
  }

  const outletRows = await db.outlet.findMany({
    where: { ownerId: user.id },
    select: { id: true, name: true, salesmanId: true },
  });
  const outletByKey = new Map<string, { id: string; name: string; salesmanId: string | null }>();
  for (const o of outletRows as any[]) outletByKey.set(collapseSpaces(o.name).toLowerCase(), o);

  const existingDeals = await db.outletDeal.findMany({
    where: { ownerId: user.id, type: 'OUTSTANDING', deletedAt: null },
    select: { outletId: true, billNo: true },
  });
  const seen = new Set<string>();
  for (const d of existingDeals as any[]) {
    if (d.billNo) seen.add(String(d.outletId) + '|' + String(d.billNo).trim().toLowerCase());
  }

  let created = 0;
  let skipped = 0;
  let outletsCreated = 0;
  const errors: string[] = [...result.errors];

  for (const row of result.parsed) {
    try {
      const key = row.outletName.toLowerCase();
      let outlet: { id: string; name: string; salesmanId: string | null } | undefined = outletByKey.get(key);
      if (!outlet) {
        const createdOutlet = await db.outlet.create({
          data: {
            ownerId: user.id,
            outletCode: 'AUTO-' + randomBytes(3).toString('hex').toUpperCase(),
            name: row.outletName,
            notes: 'Auto-created from outstanding import',
            source: 'IMPORT',
            isActive: true,
          },
          select: { id: true, name: true, salesmanId: true },
        });
        const createdRow = createdOutlet as unknown as { id: string; name: string; salesmanId: string | null };
        outlet = createdRow;
        outletByKey.set(key, createdRow);
        outletsCreated++;
      }
      const activeOutlet = outlet as { id: string; name: string; salesmanId: string | null };
      const dupKey = String(activeOutlet.id) + '|' + row.billNo.toLowerCase();
      if (seen.has(dupKey)) {
        skipped++;
        continue;
      }
      seen.add(dupKey);
      const dealAmount = roundMoney(Math.max(row.billValue, row.due));
      const paidAmount = roundMoney(Math.max(0, dealAmount - row.due));
      await db.outletDeal.create({
        data: {
          ownerId: user.id,
          outletId: activeOutlet.id,
          type: 'OUTSTANDING',
          title: 'Bill ' + row.billNo,
          description: null,
          status: computeOutstandingStatus(dealAmount, paidAmount),
          priority: null,
          amount: dealAmount,
          paidAmount,
          billNo: row.billNo,
          billDate: row.billDate ? new Date(row.billDate) : null,
          remark: row.remark || null,
          dueDate: row.dueDate ? new Date(row.dueDate) : null,
          assignedToId: activeOutlet.salesmanId || null,
          createdBy: user.id,
          metadata: {
            billValue: row.billValue,
            recd: row.recd,
            due: row.due,
            source: 'EXCEL_IMPORT',
          },
        },
      });
      created++;
    } catch (err: any) {
      errors.push('Row ' + row.rowNumber + ' (' + row.billNo + '): ' + (err?.message || 'Could not save this bill.'));
    }
  }

  await audit({
    userId: user.id,
    action: 'outstanding_imported',
    resourceType: 'outlet_deal',
    details: { fileName: file.originalname || null, created, skipped, outletsCreated, totalRows: result.parsed.length },
  });

  res.status(201).json({
    message:
      'Outstanding import complete: ' + created + ' bill(s) imported, ' + skipped + ' duplicate(s) skipped' +
      (outletsCreated ? ', ' + outletsCreated + ' new outlet(s) created' : '') + '.',
    created,
    skipped,
    failed: errors.length - result.errors.length,
    outletsCreated,
    totalRows: result.parsed.length,
    errors: errors.slice(0, 30),
  });
});

// POST /api/deals/outstanding/bulk-delete
router.post('/deals/outstanding/bulk-delete', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const IDs: string[] = Array.isArray(body.ids)
    ? Array.from(new Set(body.ids.map((v: any) => String(v || '').trim()).filter((v: string) => UUID_RE.test(v))))
    : [];
  if (!body.all && IDs.length === 0) {
    return res.status(400).json({ error: 'Select at least one outstanding record to delete.' });
  }
  const where: Record<string, any> = { ownerId: user.id, type: 'OUTSTANDING', deletedAt: null };
  if (!body.all) where.id = { in: IDs };
  const result = await (db.outletDeal as any).updateMany({ where, data: { deletedAt: new Date() } });
  const count = Number(result?.count ?? 0);
  await audit({
    userId: user.id,
    action: 'outstanding_bulk_deleted',
    resourceType: 'outlet_deal',
    details: { count, all: !!body.all },
  });
  res.json({ ok: true, deleted: count, message: count + ' outstanding record(s) moved to Deleted Records.' });
});

// POST /api/deals/outstanding/restore
router.post('/deals/outstanding/restore', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const IDs: string[] = Array.isArray(body.ids)
    ? Array.from(new Set(body.ids.map((v: any) => String(v || '').trim()).filter((v: string) => UUID_RE.test(v))))
    : [];
  if (!body.all && IDs.length === 0) {
    return res.status(400).json({ error: 'Select at least one deleted record to restore.' });
  }
  const where: Record<string, any> = { ownerId: user.id, type: 'OUTSTANDING', deletedAt: { not: null } };
  if (!body.all) where.id = { in: IDs };
  const result = await (db.outletDeal as any).updateMany({ where, data: { deletedAt: null } });
  const count = Number(result?.count ?? 0);
  await audit({
    userId: user.id,
    action: 'outstanding_restored',
    resourceType: 'outlet_deal',
    details: { count, all: !!body.all },
  });
  res.json({ ok: true, restored: count, message: count + ' outstanding record(s) restored.' });
});

// ============================================================================
// Quotation â€” bulk creation for many outlets at once
// ============================================================================
router.post('/deals/quotations/bulk', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const outletIds: string[] = Array.isArray(body.outletIds)
    ? Array.from(new Set(body.outletIds.map((v: any) => String(v || '').trim()).filter((v: string) => UUID_RE.test(v))))
    : [];
  if (outletIds.length === 0) return res.status(400).json({ error: 'Select at least one outlet for the bulk quotation.' });
  if (outletIds.length > 100) return res.status(400).json({ error: 'A bulk quotation can cover at most 100 outlets at once.' });
  const built = await buildItemLines(user, Array.isArray(body.items) ? body.items : []);
  if (!built.ok) return res.status(built.status).json({ error: built.error });
  const validParsed = parseOptionalDate(body.validUntil, 'Valid until');
  if (!validParsed.ok) return res.status(400).json({ error: validParsed.error });
  let status = DEAL_DEFAULT_STATUS.QUOTATION;
  if (hasOwn(body, 'status') && String(body.status ?? '').trim() !== '') {
    const requested = normalizeDealStatus('QUOTATION', body.status);
    if (!requested) return res.status(400).json({ error: 'Status must be one of: ' + DEAL_STATUSES.QUOTATION.join(', ') + '.' });
    status = requested;
  }
  let priority: string | null = null;
  if (body.priority !== undefined && body.priority !== null && String(body.priority).trim() !== '') {
    const normalized = normalizePriority(body.priority);
    if (!normalized) return res.status(400).json({ error: 'Priority must be one of: ' + DEAL_PRIORITIES.join(', ') + '.' });
    priority = normalized;
  }
  let assignedToId: string | null = null;
  if (hasOwn(body, 'assignedToId') && String(body.assignedToId ?? '').trim() !== '') {
    const resolved = await resolveAssignee(user.id, body.assignedToId);
    if (!resolved.ok) return res.status(400).json({ error: resolved.error });
    assignedToId = resolved.value;
  }

  const outlets = await db.outlet.findMany({
    where: { ownerId: user.id, id: { in: outletIds } },
  });
  const byId = new Map<string, any>();
  for (const o of outlets as any[]) byId.set(o.id, o);
  const createdDeals: any[] = [];
  const errors: string[] = [];
  for (const oid of outletIds) {
    const outlet = byId.get(oid);
    if (!outlet) {
      errors.push('Outlet ' + oid + ' was not found in your Outlet Master.');
      continue;
    }
    try {
      const record = buildQuotationRecord(user, outlet, body, built.lines, validParsed.value, assignedToId, priority || 'MEDIUM', status);
      const created = await db.outletDeal.create({ data: record, include: DEAL_INCLUDE });
      createdDeals.push(serializeDeal(created));
    } catch (err: any) {
      errors.push(outlet.name + ': ' + (err?.message || 'Could not create the quotation.'));
    }
  }
  if (createdDeals.length > 0) {
    await audit({
      userId: user.id,
      action: 'deals_bulk_created',
      resourceType: 'outlet_deal',
      details: { type: 'QUOTATION', created: createdDeals.length, failed: errors.length },
    });
  }
  res.status(createdDeals.length > 0 ? 201 : 400).json({
    message: createdDeals.length + ' quotation(s) created' + (errors.length ? ', ' + errors.length + ' failed' : '') + '.',
    created: createdDeals.length,
    failed: errors.length,
    quotations: createdDeals,
    errors,
  });
});

export default router;

