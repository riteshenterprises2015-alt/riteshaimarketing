/**
 * Physical Stock Count API.
 *
 * A dated stock verification session snapshots the owner's bulk items (Product
 * Master) with their computer stock, lets staff/owner import a computer stock
 * sheet, search items (group / company / item code / barcode / MRP ...), enter
 * physical stock + batch + expiry (or scan a barcode with the mobile camera),
 * approve fields (updates Product Master stock + approved fields) and compare.
 *
 * Strict per-user isolation: every query is scoped by the owner id. Staff
 * portal routes reuse the exported helpers with the staff member's owner id.
 *
 * GET    /api/stock-counts/import/template
 * POST   /api/stock-counts/import/preview
 * GET    /api/stock-counts                    sessions (by date)
 * POST   /api/stock-counts                    create session (date + options)
 * GET    /api/stock-counts/history            item-level history across dates
 * GET    /api/stock-counts/:id                session + items
 * PATCH  /api/stock-counts/:id                close/reopen / edit title/notes
 * DELETE /api/stock-counts/:id
 * GET    /api/stock-counts/:id/comparison     comparison report
 * POST   /api/stock-counts/:id/items/import   computer stock Excel/CSV import
 * POST   /api/stock-counts/:id/items          add one Product Master item
 * GET    /api/stock-counts/:id/items          search items in the session
 * PATCH  /api/stock-counts/:id/items/:itemId  physical stock / batch / expiry / fields
 * POST   /api/stock-counts/:id/items/:itemId/approve
 * POST   /api/stock-counts/:id/approve        bulk approve
 * POST   /api/stock-counts/:id/scan           barcode / item code / batch lookup
 */
import { Router, Response } from 'express';
import multer from 'multer';
import { db } from '../../lib/db';
import { buildXlsx, type XlsxCell } from '../../lib/xlsx';
import { parseSheetBuffer, SheetReadError } from '../../lib/sheet-reader';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth';
import { getBusinessProfile, type BusinessItem } from '../../services/business-profile';
import {
  STOCK_IMPORT_FIELDS,
  parseImportDate,
  parseImportNumber,
  suggestStockMapping,
} from '../../services/deals';

const router = Router();
router.use('/stock-counts', authenticate);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMPORT_MB = 8;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_MB * 1024 * 1024, files: 1 },
});

export const STOCK_OPTION_FIELDS = ['company', 'unit1', 'unit2', 'rackNo', 'rate', 'mrp'] as const;
export type StockOptionField = (typeof STOCK_OPTION_FIELDS)[number];

export const STOCK_ITEM_INCLUDE: any = {
  updatedByStaff: { select: { id: true, name: true } },
  approvedByStaff: { select: { id: true, name: true } },
};

function iso(value: unknown): string | null {
  if (!value) return null;
  const d = new Date(value as any);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function roundQty(n: number): number {
  return Math.round(n * 100) / 100;
}

function cleanText(value: unknown, max = 200): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function numText(value: unknown): string {
  const s = String(value ?? '').trim();
  return s ? s.slice(0, 120) : '';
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

/** Date-only filter bounds: from = start of day UTC, to = end of day UTC (countDate is stored at 00:00 UTC). */
function parseFilterDate(value: unknown, endOfDay: boolean): Date | null {
  if (value === '' || value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(raw + (endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z'));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseCountDate(value: unknown): Date | null {
  if (value === '' || value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(raw + 'T00:00:00.000Z');
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export interface NormalizedStockOptions {
  includeProductItems: boolean;
  importNewItems: boolean;
  fields: string[];
  company: string;
  group: string;
  category: string;
  rackNo: string;
}

export function normalizeStockOptions(raw: any): NormalizedStockOptions {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawFields = Array.isArray(src.fields) ? src.fields : [];
  const fields = Array.from(
    new Set(
      rawFields
        .map((f: any) => String(f || '').trim())
        .filter((f: string) => (STOCK_OPTION_FIELDS as readonly string[]).includes(f))
    )
  ) as string[];
  return {
    includeProductItems: src.includeProductItems !== false && src.matchBulkItems !== false,
    importNewItems: src.importNewItems !== false,
    fields,
    company: cleanText(src.company, 120),
    group: cleanText(src.group, 120),
    category: cleanText(src.category, 120),
    rackNo: cleanText(src.rackNo, 80),
  };
}

export function serializeStockItem(it: any) {
  const computerStock = Number.isFinite(Number(it.computerStock)) ? Number(it.computerStock) : 0;
  const physicalStock = typeof it.physicalStock === 'number' && Number.isFinite(it.physicalStock) ? it.physicalStock : null;
  return {
    id: it.id,
    stockCountId: it.stockCountId,
    itemIndex: typeof it.itemIndex === 'number' ? it.itemIndex : null,
    itemCode: it.itemCode || '',
    barcode: it.barcode || '',
    name: it.name || '',
    company: it.company || '',
    category: it.category || '',
    groupName: it.groupName || '',
    rackNo: it.rackNo || '',
    unit1: it.unit1 || '',
    unit2: it.unit2 || '',
    mrp: typeof it.mrp === 'number' ? it.mrp : null,
    rate: typeof it.rate === 'number' ? it.rate : null,
    gstRate: typeof it.gstRate === 'number' ? it.gstRate : null,
    hsn: it.hsn || '',
    batchNo: it.batchNo || '',
    expiryDate: iso(it.expiryDate),
    computerStock,
    physicalStock,
    difference: physicalStock === null ? null : roundQty(physicalStock - computerStock),
    approvalStatus: it.approvalStatus || 'PENDING',
    approvedAt: iso(it.approvedAt),
    approvedByUserId: it.approvedByUserId || null,
    updatedByStaff: it.updatedByStaff ? { id: it.updatedByStaff.id, name: it.updatedByStaff.name } : null,
    approvedByStaff: it.approvedByStaff ? { id: it.approvedByStaff.id, name: it.approvedByStaff.name } : null,
    updatedByUserId: it.updatedByUserId || null,
    remark: it.remark || '',
    source: it.source || 'BULK_ITEM',
    createdAt: iso(it.createdAt),
    updatedAt: iso(it.updatedAt),
  };
}

function summarizeRows(rows: Array<{ approvalStatus?: string; physicalStock?: number | null; difference?: number | null }>) {
  let counted = 0;
  let approved = 0;
  let pending = 0;
  let matched = 0;
  let excess = 0;
  let shortage = 0;
  let netDifference = 0;
  let totalPhysical = 0;
  let totalComputer = 0;
  for (const row of rows || []) {
    const hasPhysical = typeof row.physicalStock === 'number';
    if (hasPhysical) counted++;
    if (row.approvalStatus === 'APPROVED') approved++;
    if (row.approvalStatus !== 'APPROVED') pending++;
    if (hasPhysical) {
      const diff = typeof row.difference === 'number' ? row.difference : 0;
      netDifference = roundQty(netDifference + diff);
      if (diff === 0) matched++;
      else if (diff > 0) excess++;
      else shortage++;
    }
  }
  return {
    totalItems: (rows || []).length,
    counted,
    pending,
    approved,
    matched,
    excess,
    shortage,
    netDifference,
    totalPhysical: roundQty(totalPhysical),
    totalComputer: roundQty(totalComputer),
  };
}

function serializeSession(row: any) {
  let options: NormalizedStockOptions = normalizeStockOptions(null);
  try {
    options = normalizeStockOptions(row.options);
  } catch {
    /* ignore */
  }
  return {
    id: row.id,
    countDate: iso(row.countDate),
    title: row.title || '',
    notes: row.notes || '',
    status: row.status || 'OPEN',
    options,
    createdByStaff: row.createdByStaff ? { id: row.createdByStaff.id, name: row.createdByStaff.name } : null,
    approvedAt: iso(row.approvedAt),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function buildOptionsFilter(options: NormalizedStockOptions) {
  const where: Record<string, any> = {};
  if (options.company) where.company = options.company;
  if (options.group) where.groupName = options.group;
  if (options.category) where.category = options.category;
  if (options.rackNo) where.rackNo = options.rackNo;
  return where;
}

function itemFromProduct(product: BusinessItem, index: number, source: string) {
  return {
    itemIndex: index,
    itemCode: cleanText(product.itemCode, 120) || null,
    barcode: cleanText(product.barcode, 120) || null,
    name: String(product.name || '').trim().slice(0, 200),
    company: cleanText(product.company, 160) || null,
    category: cleanText(product.category, 120) || null,
    groupName: cleanText((product as any).group, 120) || null,
    rackNo: cleanText(product.rackNo, 80) || null,
    unit1: cleanText(product.unit1, 60) || null,
    unit2: cleanText(product.unit2, 60) || null,
    mrp: parseImportNumber((product as any).mrp),
    rate: parseImportNumber((product as any).price),
    gstRate: parseImportNumber((product as any).gst),
    hsn: cleanText(product.hsn, 40) || null,
    computerStock: parseImportNumber((product as any).stock) ?? 0,
    source,
  };
}

async function audit(data: any) {
  try {
    await db.auditLog.create({ data });
  } catch {
    /* audit must not break the action */
  }
}

// ============================================================================
// Exported helpers (shared with the staff portal routes)
// ============================================================================

export async function getStockSessionDetail(
  ownerId: string,
  id: string,
  opts: { q?: string; status?: string; page?: number; limit?: number; sort?: string } = {}
) {
  const session = await db.stockCount.findFirst({
    where: { id, ownerId },
    include: { createdByStaff: { select: { id: true, name: true } } },
  });
  if (!session) return null;
  const allItems = await db.stockCountItem.findMany({
    where: { stockCountId: id },
    select: { approvalStatus: true, physicalStock: true, difference: true },
  });
  const summary = summarizeRows(allItems as any[]);
  const limit = opts.limit === 0 ? 0 : Math.min(Math.max(opts.limit || 100, 1), 500);
  if (limit === 0) {
    return { session: serializeSession(session), items: [] as any[], total: summary.totalItems, page: 1, limit: 0, summary };
  }
  const where: Record<string, any> = { stockCountId: id };
  const q = String(opts.q ?? '').trim().slice(0, 120);
  if (q) {
    const or: any[] = [
      { name: { contains: q, mode: 'insensitive' } },
      { itemCode: { contains: q, mode: 'insensitive' } },
      { barcode: { contains: q, mode: 'insensitive' } },
      { company: { contains: q, mode: 'insensitive' } },
      { groupName: { contains: q, mode: 'insensitive' } },
      { rackNo: { contains: q, mode: 'insensitive' } },
      { category: { contains: q, mode: 'insensitive' } },
      { batchNo: { contains: q, mode: 'insensitive' } },
    ];
    const qn = Number(q);
    if (Number.isFinite(qn)) {
      or.push({ mrp: qn }, { rate: qn }, { computerStock: qn }, { physicalStock: qn });
    }
    where.OR = or;
  }
  const status = String(opts.status ?? '').trim().toUpperCase();
  if (status && status !== 'ALL') {
    if (status === 'COUNTED') where.physicalStock = { not: null };
    else if (status === 'PENDING' || status === 'APPROVED') where.approvalStatus = status;
  }
  const page = Math.max(1, Number(opts.page) || 1);
  const orderBy: any[] =
    opts.sort === 'difference'
      ? [{ difference: 'asc' }, { name: 'asc' }]
      : opts.sort === 'rack'
        ? [{ rackNo: 'asc' }, { name: 'asc' }]
        : opts.sort === 'company'
          ? [{ company: 'asc' }, { name: 'asc' }]
          : [{ name: 'asc' }];
  const [total, items] = await Promise.all([
    db.stockCountItem.count({ where }),
    db.stockCountItem.findMany({
      where,
      include: STOCK_ITEM_INCLUDE,
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  return {
    session: serializeSession(session),
    items: (items as any[]).map(serializeStockItem),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    summary,
  };
}

export async function createStockSession(
  ownerId: string,
  staffId: string | null,
  body: Record<string, any>
): Promise<{ ok: true; sessionId: string; itemsCreated: number } | { ok: false; status: number; error: string }> {
  const countDate = parseCountDate(body.countDate);
  if (!countDate) return { ok: false, status: 400, error: 'Select a valid count date (YYYY-MM-DD).' };
  const options = normalizeStockOptions(body.options || body);
  const loaded = await getBusinessProfile(ownerId, 'OWNER');
  const products = (loaded.profile.items || []) as BusinessItem[];

  const session = await db.stockCount.create({
    data: {
      ownerId,
      countDate,
      title: cleanText(body.title, 160) || null,
      notes: cleanText(body.notes, 1000) || null,
      options: options as any,
      status: 'OPEN',
      createdByStaffId: staffId,
    },
  });

  const rows: any[] = [];
  if (options.includeProductItems) {
    products.forEach((product, index) => {
      if (!product || !String(product.name || '').trim()) return;
      if (options.company && String(product.company || '').trim().toLowerCase() !== options.company.toLowerCase()) return;
      if (options.group && String((product as any).group || '').trim().toLowerCase() !== options.group.toLowerCase()) return;
      if (options.category && String(product.category || '').trim().toLowerCase() !== options.category.toLowerCase()) return;
      if (options.rackNo && String(product.rackNo || '').trim().toLowerCase() !== options.rackNo.toLowerCase()) return;
      rows.push({
        stockCountId: session.id,
        ...itemFromProduct(product, index, 'BULK_ITEM'),
      });
    });
  }
  if (rows.length > 0) {
    await db.stockCountItem.createMany({ data: rows });
  }
  await audit({
    userId: ownerId,
    action: 'stock_count_created',
    resourceType: 'stock_count',
    resourceId: session.id,
    details: { countDate: iso(countDate), items: rows.length, staffId: staffId || null, options },
  });
  return { ok: true, sessionId: session.id, itemsCreated: rows.length };
}

export async function updateStockItem(
  ownerId: string,
  sessionId: string,
  itemId: string,
  body: Record<string, any>,
  actor: { staffId?: string; userId?: string }
): Promise<{ ok: true; item: any } | { ok: false; status: number; error: string }> {
  const session = await db.stockCount.findFirst({ where: { id: sessionId, ownerId } });
  if (!session) return { ok: false, status: 404, error: 'Stock count session not found.' };
  if ((session as any).status === 'COMPLETED') {
    return { ok: false, status: 409, error: 'This stock count is closed. Reopen it from the owner panel to edit.' };
  }
  const item = await db.stockCountItem.findFirst({ where: { id: itemId, stockCountId: sessionId } });
  if (!item) return { ok: false, status: 404, error: 'Stock count item not found.' };

  const data: Record<string, any> = {};
  let touchedCount = false;
  if (Object.prototype.hasOwnProperty.call(body, 'physicalStock')) {
    const raw = body.physicalStock;
    if (raw === '' || raw === null || raw === undefined) {
      data.physicalStock = null;
      data.difference = null;
    } else {
      const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/[,\s]/g, ''));
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) {
        return { ok: false, status: 400, error: 'Physical stock must be a non-negative number.' };
      }
      data.physicalStock = roundQty(n);
      const computerStock = Number.isFinite(Number(item.computerStock)) ? Number(item.computerStock) : 0;
      data.difference = roundQty(roundQty(n) - computerStock);
    }
    touchedCount = true;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'batchNo')) data.batchNo = cleanText(body.batchNo, 80) || null;
  if (Object.prototype.hasOwnProperty.call(body, 'expiryDate')) {
    if (body.expiryDate === '' || body.expiryDate === null) data.expiryDate = null;
    else {
      const parsed = parseOptionalDate(body.expiryDate);
      if (!parsed) return { ok: false, status: 400, error: 'Expiry date is not a valid date.' };
      data.expiryDate = parsed;
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'remark')) data.remark = cleanText(body.remark, 500) || null;
  if (Object.prototype.hasOwnProperty.call(body, 'computerStock')) {
    const n = typeof body.computerStock === 'number' ? body.computerStock : parseImportNumber(body.computerStock);
    if (n === null || n < 0) return { ok: false, status: 400, error: 'Computer stock must be a non-negative number.' };
    data.computerStock = roundQty(n);
    const physical = data.physicalStock !== undefined ? data.physicalStock : item.physicalStock;
    data.difference = typeof physical === 'number' ? roundQty(physical - roundQty(n)) : null;
  }
  // Optional field corrections (company, unit1, unit2, rackNo, rate, mrp)
  const rawFields = body.fields && typeof body.fields === 'object' && !Array.isArray(body.fields) ? body.fields : body;
  let fieldTouched = false;
  const strFields: Array<[string, number]> = [
    ['company', 160],
    ['unit1', 60],
    ['unit2', 60],
    ['rackNo', 80],
    ['category', 120],
    ['groupName', 120],
    ['hsn', 40],
    ['itemCode', 120],
    ['barcode', 120],
  ];
  for (const [key, max] of strFields) {
    if (Object.prototype.hasOwnProperty.call(rawFields, key) && key in item) {
      if (key === 'itemCode' || key === 'barcode' || key === 'hsn' || key === 'category' || key === 'groupName') continue;
      data[key] = cleanText(rawFields[key], max) || null;
      fieldTouched = true;
    }
  }
  for (const key of ['rate', 'mrp'] as const) {
    if (Object.prototype.hasOwnProperty.call(rawFields, key)) {
      const raw = rawFields[key];
      if (raw === '' || raw === null || raw === undefined) {
        data[key] = null;
      } else {
        const n = typeof raw === 'number' ? raw : parseImportNumber(raw);
        if (n === null || n < 0) return { ok: false, status: 400, error: key.toUpperCase() + ' must be a non-negative number.' };
        data[key] = roundQty(n);
      }
      fieldTouched = true;
    }
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, status: 400, error: 'No changes were provided.' };
  }
  if (touchedCount || fieldTouched || Object.keys(data).some((k) => ['batchNo', 'expiryDate', 'remark'].includes(k))) {
    // Any change after approval needs a fresh approval.
    if (item.approvalStatus === 'APPROVED') {
      data.approvalStatus = 'PENDING';
      data.approvedAt = null;
      data.approvedByUserId = null;
      data.approvedByStaffId = null;
    }
  }
  if (actor.staffId) {
    data.updatedByStaffId = actor.staffId;
    data.updatedByUserId = null;
  } else if (actor.userId) {
    data.updatedByUserId = actor.userId;
  }
  const updated = await db.stockCountItem.update({
    where: { id: item.id },
    data,
    include: STOCK_ITEM_INCLUDE,
  });
  return { ok: true, item: serializeStockItem(updated) };
}

/**
 * Update the owner's Product Master items JSON (used on approved stock rows).
 */
async function updateOwnerProducts(ownerId: string, mutator: (items: BusinessItem[]) => void): Promise<BusinessItem[]> {
  const loaded = await getBusinessProfile(ownerId, 'OWNER');
  const items = (loaded.profile.items || []).map((it) => ({ ...it })) as BusinessItem[];
  mutator(items);
  const existing = await db.businessProfile.findFirst({
    where: { OR: [{ userId: ownerId }, { userId: null }] },
    orderBy: { updatedAt: 'desc' },
  });
  if (existing) {
    await db.businessProfile.update({ where: { id: existing.id }, data: { items: items as any } });
  } else {
    await db.businessProfile.create({
      data: {
        businessName: 'My Business',
        businessType: 'Business',
        location: 'India',
        items: items as any,
        userId: ownerId,
      },
    });
  }
  return items;
}

export function productKeyMatches(
  a: { itemCode?: string | null; barcode?: string | null; name?: string | null; company?: string | null },
  b: { itemCode?: string | null; barcode?: string | null; name?: string | null; company?: string | null }
): boolean {
  const aCode = String(a.itemCode || '').trim().toLowerCase();
  const bCode = String(b.itemCode || '').trim().toLowerCase();
  if (aCode && bCode && aCode === bCode) return true;
  const aBar = String(a.barcode || '').trim().toLowerCase();
  const bBar = String(b.barcode || '').trim().toLowerCase();
  if (aBar && bBar && aBar === bBar) return true;
  const aName = String(a.name || '').trim().toLowerCase();
  const bName = String(b.name || '').trim().toLowerCase();
  if (aName && bName && aName === bName) {
    const aCo = String(a.company || '').trim().toLowerCase();
    const bCo = String(b.company || '').trim().toLowerCase();
    return !aCo || !bCo || aCo === bCo;
  }
  return false;
}

function findProductIndex(items: BusinessItem[], item: any): number {
  if (item.itemCode) {
    const i = items.findIndex((p) => String(p.itemCode || '').trim().toLowerCase() === String(item.itemCode).trim().toLowerCase());
    if (i >= 0) return i;
  }
  if (item.barcode) {
    const i = items.findIndex((p) => String(p.barcode || '').trim().toLowerCase() === String(item.barcode).trim().toLowerCase());
    if (i >= 0) return i;
  }
  if (typeof item.itemIndex === 'number' && items[item.itemIndex] && productKeyMatches(items[item.itemIndex] as any, item)) {
    return item.itemIndex;
  }
  return items.findIndex((p) => productKeyMatches(p as any, item));
}

export async function approveStockItem(
  ownerId: string,
  sessionId: string,
  itemId: string,
  approver: { userId?: string; staffId?: string | null },
  body: Record<string, any> = {}
): Promise<{ ok: true; item: any; appliedFields: string[]; productStock: number } | { ok: false; status: number; error: string }> {
  const session = await db.stockCount.findFirst({ where: { id: sessionId, ownerId } });
  if (!session) return { ok: false, status: 404, error: 'Stock count session not found.' };
  if ((session as any).status === 'COMPLETED') {
    return { ok: false, status: 409, error: 'This stock count is closed. Reopen it to approve items.' };
  }
  // Apply any inline edits sent with the approval first.
  // `fields` is the list of Product Master fields to apply on approval, not an inline item edit.
  const inlineKeys = ['physicalStock', 'batchNo', 'expiryDate', 'remark', 'company', 'unit1', 'unit2', 'rackNo', 'rate', 'mrp'];
  const hasInline = inlineKeys.some((k) => Object.prototype.hasOwnProperty.call(body, k));
  if (hasInline) {
    const updated = await updateStockItem(ownerId, sessionId, itemId, body, { userId: approver.userId, staffId: approver.staffId || undefined });
    if (!updated.ok) return updated;
  }
  const item = await db.stockCountItem.findFirst({ where: { id: itemId, stockCountId: sessionId } });
  if (!item) return { ok: false, status: 404, error: 'Stock count item not found.' };
  if (item.physicalStock === null || item.physicalStock === undefined) {
    return { ok: false, status: 400, error: 'Enter physical stock before approving this item.' };
  }
  const options = normalizeStockOptions((session as any).options);
  const requestedFields = Array.isArray(body.fields) && body.fields.length > 0 ? body.fields : options.fields;
  const applySet = new Set<string>(['stock']);
  for (const f of requestedFields) {
    if ((STOCK_OPTION_FIELDS as readonly string[]).includes(String(f))) applySet.add(String(f));
  }

  const approvedItem = await db.stockCountItem.update({
    where: { id: item.id },
    data: {
      approvalStatus: 'APPROVED',
      approvedAt: new Date(),
      approvedByUserId: approver.userId || null,
      approvedByStaffId: approver.staffId || null,
    },
    include: STOCK_ITEM_INCLUDE,
  });

  // Batch-wise rows for the same item are summed into the product's stock.
  const approvedRows = await db.stockCountItem.findMany({
    where: { stockCountId: sessionId, approvalStatus: 'APPROVED' },
  });
  const sameItemRows = (approvedRows as any[]).filter((r) => productKeyMatches(r, item));
  const hasBatchRows = sameItemRows.some((r) => String(r.batchNo || '').trim() || r.expiryDate);
  const totalStock = sameItemRows.reduce((sum, r) => sum + (typeof r.physicalStock === 'number' ? r.physicalStock : 0), 0);
  const productStock = hasBatchRows ? roundQty(totalStock) : roundQty(typeof item.physicalStock === 'number' ? item.physicalStock : 0);

  let createdNew = false;
  await updateOwnerProducts(ownerId, (items) => {
    let idx = findProductIndex(items, item);
    if (idx < 0 && options.importNewItems) {
      items.push({
        name: String(item.name || '').slice(0, 200),
        itemCode: item.itemCode || undefined,
        barcode: item.barcode || undefined,
        company: item.company || undefined,
        category: item.category || undefined,
        group: item.groupName || undefined,
        rackNo: item.rackNo || undefined,
        unit1: item.unit1 || undefined,
        unit2: item.unit2 || undefined,
        mrp: typeof item.mrp === 'number' ? String(item.mrp) : undefined,
        price: typeof item.rate === 'number' ? String(item.rate) : undefined,
        gst: typeof item.gstRate === 'number' ? String(item.gstRate) : undefined,
        hsn: item.hsn || undefined,
        stock: String(productStock),
      });
      idx = items.length - 1;
      createdNew = true;
    }
    if (idx < 0 || !items[idx]) return;
    const product: any = { ...items[idx] };
    if (applySet.has('stock')) product.stock = String(productStock);
    if (applySet.has('company') && item.company) product.company = item.company;
    if (applySet.has('unit1') && item.unit1) product.unit1 = item.unit1;
    if (applySet.has('unit2') && item.unit2) product.unit2 = item.unit2;
    if (applySet.has('rackNo') && item.rackNo) product.rackNo = item.rackNo;
    if (applySet.has('rate') && typeof item.rate === 'number') product.price = String(item.rate);
    if (applySet.has('mrp') && typeof item.mrp === 'number') product.mrp = String(item.mrp);
    items[idx] = product;
  });

  await audit({
    userId: approver.userId || ownerId,
    action: 'stock_count_approved',
    resourceType: 'stock_count_item',
    resourceId: item.id,
    details: {
      stockCountId: sessionId,
      name: item.name,
      itemCode: item.itemCode || null,
      barcode: item.barcode || null,
      batchNo: item.batchNo || null,
      expiryDate: iso(item.expiryDate),
      computerStock: item.computerStock,
      physicalStock: item.physicalStock,
      difference: item.difference,
      approvedFields: Array.from(applySet),
      appliedStock: productStock,
      createdNewProduct: createdNew,
    },
  });

  return {
    ok: true,
    item: serializeStockItem(approvedItem),
    appliedFields: Array.from(applySet),
    productStock,
  };
}

export async function scanStockItem(
  ownerId: string,
  sessionId: string,
  code: string,
  opts: { addIfMissing?: boolean } = {}
): Promise<{ ok: true; matches: any[]; added?: boolean } | { ok: false; status: number; error: string }> {
  const trimmed = String(code || '').trim().slice(0, 160);
  if (!trimmed) return { ok: false, status: 400, error: 'Scan or type a barcode / item code first.' };
  const session = await db.stockCount.findFirst({ where: { id: sessionId, ownerId } });
  if (!session) return { ok: false, status: 404, error: 'Stock count session not found.' };
  const eq = { equals: trimmed, mode: 'insensitive' as const };
  let matches = await db.stockCountItem.findMany({
    where: {
      stockCountId: sessionId,
      OR: [{ barcode: eq }, { itemCode: eq }, { batchNo: eq }],
    },
    include: STOCK_ITEM_INCLUDE,
    take: 20,
  });
  let added = false;
  if ((matches as any[]).length === 0) {
    // Look up the code in the owner's Product Master and auto-add to the session.
    const loaded = await getBusinessProfile(ownerId, 'OWNER');
    const products = (loaded.profile.items || []) as BusinessItem[];
    const lower = trimmed.toLowerCase();
    const idx = products.findIndex((p) => {
      const code2 = String((p as any).itemCode || '').trim().toLowerCase();
      const bar = String((p as any).barcode || '').trim().toLowerCase();
      return (code2 && code2 === lower) || (bar && bar === lower);
    });
    if (idx >= 0 && opts.addIfMissing !== false) {
      const created = await db.stockCountItem.create({
        data: { stockCountId: sessionId, ...itemFromProduct(products[idx], idx, 'SCAN') },
        include: STOCK_ITEM_INCLUDE,
      });
      matches = [created] as any;
      added = true;
    }
  }
  return { ok: true, matches: (matches as any[]).map(serializeStockItem), added };
}

// ============================================================================
// Sheet parsing for computer stock import
// ============================================================================

function sheetToStockTable(rows: string[][]): { headerIndex: number; columns: string[]; dataRows: string[][] } {
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const cells = (rows[i] || []).map((c) => String(c ?? '').trim());
    if (!cells.some(Boolean)) continue;
    const norm = cells.map((c, idx) => c || 'Column ' + (idx + 1));
    const mapping = suggestStockMapping(norm);
    const hits = [mapping.name, mapping.itemCode, mapping.barcode, mapping.stock].filter(Boolean).length;
    if (mapping.stock && hits >= 2) {
      return { headerIndex: i, columns: norm, dataRows: rows.slice(i + 1) };
    }
  }
  const first = (rows[0] || []).map((c, idx) => String(c ?? '').trim() || 'Column ' + (idx + 1));
  return { headerIndex: 0, columns: first, dataRows: rows.slice(1) };
}

function stockFieldValue(key: string, raw: unknown): any {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  if (key === 'mrp' || key === 'rate' || key === 'stock' || key === 'gst') {
    const n = parseImportNumber(text);
    return n === null ? null : n;
  }
  if (key === 'expiryDate') return parseImportDate(text);
  const max = key === 'name' ? 200 : key === 'company' ? 160 : key === 'batchNo' ? 80 : 120;
  return text.slice(0, max);
}

function parseStockRows(rows: string[][], mappingInput?: Record<string, string | null> | null) {
  const table = sheetToStockTable(rows || []);
  const columns = table.columns;
  let mapping: Record<string, string | null>;
  if (mappingInput && Object.values(mappingInput).some(Boolean)) {
    mapping = {};
    for (const field of STOCK_IMPORT_FIELDS) {
      const requested = mappingInput[field.key];
      mapping[field.key] = requested && columns.includes(String(requested)) ? String(requested) : null;
    }
  } else {
    mapping = suggestStockMapping(columns);
  }
  if (!mapping.stock) {
    throw new Error('Map the Computer Stock column before importing.');
  }
  const colIdx = (key: string): number => {
    const col = mapping[key];
    return col ? columns.indexOf(col) : -1;
  };
  const parsed: Array<Record<string, any>> = [];
  const errors: string[] = [];
  table.dataRows.forEach((row, i) => {
    if (!(row || []).some((c) => String(c ?? '').trim() !== '')) return;
    const excelRow = table.headerIndex + 2 + i;
    const out: Record<string, any> = {};
    for (const field of STOCK_IMPORT_FIELDS) {
      const idx = colIdx(field.key);
      if (idx < 0) continue;
      const value = stockFieldValue(field.key, row[idx]);
      if (value !== null && value !== undefined) out[field.key] = value;
    }
    if (!out.name && !out.itemCode && !out.barcode) {
      errors.push('Row ' + excelRow + ': item name / code / barcode is missing.');
      return;
    }
    if (typeof out.stock !== 'number' || out.stock < 0) {
      errors.push('Row ' + excelRow + ' (' + (out.itemCode || out.barcode || out.name) + '): computer stock is not a valid number.');
      return;
    }
    parsed.push({ ...out, rowNumber: excelRow });
  });
  return { columns, mapping, parsed, errors };
}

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

function readMapping(body: any): Record<string, string | null> | null {
  const raw = body?.mapping;
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string | null>) : null;
  } catch {
    return null;
  }
}

// ============================================================================
// Routes
// ============================================================================

// GET /api/stock-counts/import/template
router.get('/stock-counts/import/template', async (_req: AuthenticatedRequest, res: Response) => {
  const headers = STOCK_IMPORT_FIELDS.map((f) => f.label);
  const sample: XlsxCell[] = [
    '590',
    '8901234567890',
    'AG LED BULB SMART 12W',
    'AGARO',
    '',
    'Lighting',
    'R-04',
    'PCS',
    'BOX',
    '300',
    '120',
    '18',
    '85393110',
    'BATCH-01',
    '31-Dec-2027',
    '18',
  ];
  const buffer = buildXlsx([headers as XlsxCell[], sample], {
    name: 'Computer Stock',
    columnWidths: [14, 16, 30, 16, 14, 14, 12, 10, 10, 10, 10, 8, 14, 14, 14, 14],
  });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="computer-stock-sample.xlsx"');
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

// POST /api/stock-counts/import/preview
router.post('/stock-counts/import/preview', async (req: AuthenticatedRequest, res: Response) => {
  const up = await handleSheetUpload(req, res);
  if (up.error) return res.status(up.status || 400).json({ error: up.error });
  const file = up.file;
  if (!file) return res.status(400).json({ error: 'Attach an .xlsx or .csv file in the "file" field.' });
  try {
    const sheet = await parseSheetBuffer(file.buffer, file.originalname || 'stock.xlsx');
    const result = parseStockRows(sheet.rows || []);
    res.json({
      columns: result.columns,
      mapping: result.mapping,
      fields: STOCK_IMPORT_FIELDS,
      sampleRows: result.parsed.slice(0, 10),
      totalRows: result.parsed.length,
      errors: result.errors.slice(0, 20),
    });
  } catch (err: any) {
    if (err instanceof SheetReadError) return res.status(400).json({ error: err.message });
    res.status(400).json({ error: err?.message || 'Could not read the uploaded file.' });
  }
});

// GET /api/stock-counts — sessions by date
router.get('/stock-counts', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const from = parseFilterDate(req.query.from, false);
  const to = parseFilterDate(req.query.to, true);
  const where: Record<string, any> = { ownerId: user.id };
  if (from || to) {
    where.countDate = {};
    if (from) where.countDate.gte = from;
    if (to) where.countDate.lte = to;
  }
  const sessions = await db.stockCount.findMany({
    where,
    orderBy: [{ countDate: 'desc' }, { createdAt: 'desc' }],
    take: 200,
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
  for (const r of rows as any[]) {
    (grouped[r.stockCountId] ||= []).push(r);
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    stockCounts: (sessions as any[]).map((s) => ({
      ...serializeSession(s),
      summary: summarizeRows(grouped[s.id] || []),
    })),
    total: sessions.length,
  });
});

// POST /api/stock-counts — create a dated session
router.post('/stock-counts', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const result = await createStockSession(user.id, (user as any).staffId || null, body);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  const detail = await getStockSessionDetail(user.id, result.sessionId, { limit: 200 });
  res.status(201).json({
    message: 'Stock count session created with ' + result.itemsCreated + ' item(s).',
    ...detail,
  });
});

// GET /api/stock-counts/history — item-level history across sessions
router.get('/stock-counts/history', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const from = parseFilterDate(req.query.from, false);
  const to = parseFilterDate(req.query.to, true);
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const itemCode = String(req.query.itemCode ?? '').trim().slice(0, 120);
  const barcode = String(req.query.barcode ?? '').trim().slice(0, 120);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const sessionWhere: Record<string, any> = { ownerId: user.id };
  if (from || to) {
    sessionWhere.countDate = {};
    if (from) sessionWhere.countDate.gte = from;
    if (to) sessionWhere.countDate.lte = to;
  }
  const where: Record<string, any> = { stockCount: sessionWhere };
  if (itemCode) where.itemCode = { equals: itemCode, mode: 'insensitive' };
  if (barcode) where.barcode = { equals: barcode, mode: 'insensitive' };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { itemCode: { contains: q, mode: 'insensitive' } },
      { barcode: { contains: q, mode: 'insensitive' } },
      { company: { contains: q, mode: 'insensitive' } },
      { batchNo: { contains: q, mode: 'insensitive' } },
    ];
  }
  const [total, rows] = await Promise.all([
    db.stockCountItem.count({ where }),
    db.stockCountItem.findMany({
      where,
      orderBy: [{ stockCount: { countDate: 'desc' } }, { name: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        ...STOCK_ITEM_INCLUDE,
        stockCount: {
          select: {
            id: true,
            countDate: true,
            title: true,
            status: true,
            createdByStaff: { select: { id: true, name: true } },
          },
        },
      },
    }),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    history: (rows as any[]).map((r) => ({
      ...serializeStockItem(r),
      session: r.stockCount
        ? {
            id: r.stockCount.id,
            countDate: iso(r.stockCount.countDate),
            title: r.stockCount.title || '',
            status: r.stockCount.status || 'OPEN',
            createdByStaff: r.stockCount.createdByStaff || null,
          }
        : null,
    })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

// GET /api/stock-counts/:id
router.get('/stock-counts/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const detail = await getStockSessionDetail(user.id, id, {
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

// GET /api/stock-counts/:id/items — search / filter within the session
router.get('/stock-counts/:id/items', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const detail = await getStockSessionDetail(user.id, id, {
    q: String(req.query.q ?? ''),
    status: String(req.query.status ?? ''),
    page: Number(req.query.page) || 1,
    limit: req.query.limit !== undefined ? Number(req.query.limit) : 100,
    sort: String(req.query.sort ?? ''),
  });
  if (!detail) return res.status(404).json({ error: 'Stock count session not found.' });
  res.json({ items: detail.items, total: detail.total, page: detail.page, totalPages: detail.totalPages, summary: detail.summary, session: detail.session });
});

// GET /api/stock-counts/:id/comparison — comparison report
router.get('/stock-counts/:id/comparison', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const detail = await getStockSessionDetail(user.id, id, { limit: 500 });
  if (!detail) return res.status(404).json({ error: 'Stock count session not found.' });
  const items = (detail.items as any[]).map((it) => {
    const diff = typeof it.difference === 'number' ? it.difference : null;
    const unit = typeof it.rate === 'number' ? it.rate : typeof it.mrp === 'number' ? it.mrp : 0;
    return { ...it, valueImpact: diff === null ? null : roundQty(diff * unit) };
  });
  const totalValueImpact = roundQty(items.reduce((sum, it: any) => sum + (typeof it.valueImpact === 'number' ? it.valueImpact : 0), 0));
  const approvedValueImpact = roundQty(
    items
      .filter((it: any) => it.approvalStatus === 'APPROVED')
      .reduce((sum, it: any) => sum + (typeof it.valueImpact === 'number' ? it.valueImpact : 0), 0)
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    session: detail.session,
    summary: { ...detail.summary, totalValueImpact, approvedValueImpact },
    items: items.slice(0, 500),
    total: detail.total,
  });
});

// PATCH /api/stock-counts/:id — title / notes / close / reopen
router.patch('/stock-counts/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const existing = await db.stockCount.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Stock count session not found.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const data: Record<string, any> = {};
  if (Object.prototype.hasOwnProperty.call(body, 'title')) data.title = cleanText(body.title, 160) || null;
  if (Object.prototype.hasOwnProperty.call(body, 'notes')) data.notes = cleanText(body.notes, 1000) || null;
  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    const status = String(body.status || '').trim().toUpperCase();
    if (status !== 'OPEN' && status !== 'COMPLETED') {
      return res.status(400).json({ error: 'Status must be OPEN or COMPLETED.' });
    }
    data.status = status;
    if (status === 'COMPLETED') data.approvedAt = new Date();
    else data.approvedAt = null;
  }
  if (Object.keys(data).length === 0) return res.status(400).json({ error: 'No changes were provided.' });
  await db.stockCount.update({ where: { id: existing.id }, data });
  await audit({
    userId: user.id,
    action: 'stock_count_updated',
    resourceType: 'stock_count',
    resourceId: id,
    details: { fields: Object.keys(data), status: data.status || existing.status },
  });
  const detail = await getStockSessionDetail(user.id, id, { limit: 0 });
  res.json({ message: 'Stock count updated.', ...detail });
});

// DELETE /api/stock-counts/:id
router.delete('/stock-counts/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const existing = await db.stockCount.findFirst({ where: { id, ownerId: user.id }, include: { _count: { select: { items: true } } } });
  if (!existing) return res.status(404).json({ error: 'Stock count session not found.' });
  await db.stockCount.delete({ where: { id: existing.id } });
  await audit({
    userId: user.id,
    action: 'stock_count_deleted',
    resourceType: 'stock_count',
    resourceId: id,
    details: { items: (existing as any)._count?.items ?? null, title: existing.title || null },
  });
  res.json({ ok: true, message: 'Stock count session deleted.' });
});

// POST /api/stock-counts/:id/items/import — import computer stock sheet
router.post('/stock-counts/:id/items/import', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const session = await db.stockCount.findFirst({ where: { id, ownerId: user.id } });
  if (!session) return res.status(404).json({ error: 'Stock count session not found.' });
  if ((session as any).status === 'COMPLETED') return res.status(409).json({ error: 'This stock count is closed. Reopen it to import computer stock.' });
  const up = await handleSheetUpload(req, res);
  if (up.error) return res.status(up.status || 400).json({ error: up.error });
  const file = up.file;
  if (!file) return res.status(400).json({ error: 'Attach an .xlsx or .csv file in the "file" field.' });
  const mapping = readMapping(req.body);
  let result: ReturnType<typeof parseStockRows>;
  try {
    const sheet = await parseSheetBuffer(file.buffer, file.originalname || 'stock.xlsx');
    result = parseStockRows(sheet.rows || [], mapping);
  } catch (err: any) {
    if (err instanceof SheetReadError) return res.status(400).json({ error: err.message });
    return res.status(400).json({ error: err?.message || 'Could not read the uploaded file.' });
  }
  if (result.parsed.length === 0) {
    return res.status(400).json({ error: 'No stock rows were found in the sheet.' + (result.errors[0] ? ' ' + result.errors[0] : ''), errors: result.errors.slice(0, 20) });
  }
  const options = normalizeStockOptions((session as any).options);
  const existingItems = await db.stockCountItem.findMany({ where: { stockCountId: id } });
  const byCode = new Map<string, any>();
  const byBarcode = new Map<string, any>();
  const byName = new Map<string, any>();
  for (const it of existingItems as any[]) {
    const code = String(it.itemCode || '').trim().toLowerCase();
    const bar = String(it.barcode || '').trim().toLowerCase();
    if (code) byCode.set(code, it);
    if (bar) byBarcode.set(bar, it);
    const nameKey = String(it.name || '').trim().toLowerCase() + '|' + String(it.company || '').trim().toLowerCase();
    if (nameKey !== '|') byName.set(nameKey, it);
  }
  const usedKeys = new Set<string>();
  let updated = 0;
  let created = 0;
  let skipped = 0;
  const errors: string[] = [...result.errors];

  for (const row of result.parsed) {
    try {
      const code = String(row.itemCode || '').trim().toLowerCase();
      const bar = String(row.barcode || '').trim().toLowerCase();
      const nameKey = (String(row.name || '').trim().toLowerCase() + '|' + String(row.company || '').trim().toLowerCase());
      let existing = (code && byCode.get(code)) || (bar && byBarcode.get(bar)) || (row.name && byName.get(nameKey)) || null;
      const fields: Record<string, any> = {};
      for (const key of ['itemCode', 'barcode', 'name', 'company', 'groupName', 'category', 'rackNo', 'unit1', 'unit2', 'mrp', 'rate', 'gstRate', 'hsn', 'batchNo', 'expiryDate']) {
        if (row[key] !== undefined && row[key] !== null && row[key] !== '') fields[key] = row[key];
      }
      if (existing) {
        const phys = typeof existing.physicalStock === 'number' ? existing.physicalStock : null;
        const data: Record<string, any> = {
          computerStock: roundQty(row.stock),
          difference: phys === null ? null : roundQty(phys - roundQty(row.stock)),
          source: existing.source === 'BULK_ITEM' ? 'BULK_ITEM' : existing.source,
        };
        // Fill metadata from the sheet only when the session row does not have it yet.
        for (const [k, v] of Object.entries(fields)) {
          if (k === 'name' || k === 'itemCode' || k === 'barcode') continue;
          if ((existing as any)[k] === null || (existing as any)[k] === undefined || (existing as any)[k] === '') data[k] = v;
        }
        await db.stockCountItem.update({ where: { id: existing.id }, data });
        if (options.fields.length > 0) {
          // Sheet values for chosen verification fields replace missing values only; physical count decides approval.
        }
        updated++;
        usedKeys.add(existing.id);
      } else if (options.importNewItems) {
        const createdRow = await db.stockCountItem.create({
          data: {
            stockCountId: id,
            name: String(row.name || row.itemCode || row.barcode || 'Imported item').slice(0, 200),
            itemCode: cleanText(row.itemCode, 120) || null,
            barcode: cleanText(row.barcode, 120) || null,
            company: cleanText(row.company, 160) || null,
            category: cleanText(row.category, 120) || null,
            groupName: cleanText(row.group, 120) || null,
            rackNo: cleanText(row.rackNo, 80) || null,
            unit1: cleanText(row.unit1, 60) || null,
            unit2: cleanText(row.unit2, 60) || null,
            mrp: typeof row.mrp === 'number' ? row.mrp : null,
            rate: typeof row.rate === 'number' ? row.rate : null,
            gstRate: typeof row.gst === 'number' ? row.gst : null,
            hsn: cleanText(row.hsn, 40) || null,
            batchNo: cleanText(row.batchNo, 80) || null,
            expiryDate: row.expiryDate instanceof Date ? row.expiryDate : null,
            computerStock: roundQty(row.stock),
            source: 'IMPORT',
          },
        });
        if (code) byCode.set(code, createdRow);
        if (bar) byBarcode.set(bar, createdRow);
        if (row.name) byName.set(nameKey, createdRow);
        created++;
      } else {
        skipped++;
      }
    } catch (err: any) {
      errors.push('Row ' + row.rowNumber + ': ' + (err?.message || 'Could not save stock row.'));
    }
  }

  await audit({
    userId: user.id,
    action: 'stock_computer_imported',
    resourceType: 'stock_count',
    resourceId: id,
    details: { fileName: file.originalname || null, updated, created, skipped, totalRows: result.parsed.length, staffId: (user as any).staffId || null },
  });

  res.json({
    message: 'Computer stock import complete: ' + updated + ' updated, ' + created + ' new, ' + skipped + ' skipped.',
    updated,
    created,
    skipped,
    failed: errors.length - result.errors.length,
    totalRows: result.parsed.length,
    errors: errors.slice(0, 30),
  });
});

// POST /api/stock-counts/:id/items — add one Product Master item to the session
router.post('/stock-counts/:id/items', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const session = await db.stockCount.findFirst({ where: { id, ownerId: user.id } });
  if (!session) return res.status(404).json({ error: 'Stock count session not found.' });
  if ((session as any).status === 'COMPLETED') return res.status(409).json({ error: 'This stock count is closed.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const loaded = await getBusinessProfile(user.id, 'OWNER');
  const products = (loaded.profile.items || []) as BusinessItem[];
  let idx = -1;
  if (body.productIndex !== undefined && body.productIndex !== null && body.productIndex !== '') idx = Number(body.productIndex);
  if ((idx < 0 || idx >= products.length || !Number.isInteger(idx)) && (body.itemCode || body.barcode)) {
    const code = String(body.itemCode || '').trim().toLowerCase();
    const bar = String(body.barcode || '').trim().toLowerCase();
    idx = products.findIndex((p) => {
      if (code && String((p as any).itemCode || '').trim().toLowerCase() === code) return true;
      if (bar && String((p as any).barcode || '').trim().toLowerCase() === bar) return true;
      return false;
    });
  }
  if (!Number.isInteger(idx) || idx < 0 || idx >= products.length) {
    return res.status(404).json({ error: 'Product not found in Product Master.' });
  }
  const product = products[idx];
  const existingRows = await db.stockCountItem.findMany({ where: { stockCountId: id } });
  const dup = (existingRows as any[]).find((r) => {
    const pCode = String(product.itemCode || '').trim().toLowerCase();
    const pBar = String(product.barcode || '').trim().toLowerCase();
    return (
      (pCode && String(r.itemCode || '').trim().toLowerCase() === pCode) ||
      (pBar && String(r.barcode || '').trim().toLowerCase() === pBar) ||
      (!pCode && !pBar && productKeyMatches(r, product as any))
    );
  });
  if (dup) {
    const detail = await db.stockCountItem.findUnique({ where: { id: dup.id }, include: STOCK_ITEM_INCLUDE });
    return res.json({ message: 'This item is already in the stock count.', alreadyExists: true, item: serializeStockItem(detail) });
  }
  const createdRow = await db.stockCountItem.create({
    data: { stockCountId: id, ...itemFromProduct(product, idx, 'MANUAL') },
    include: STOCK_ITEM_INCLUDE,
  });
  res.status(201).json({ message: 'Item added to the stock count.', item: serializeStockItem(createdRow) });
});

// PATCH /api/stock-counts/:id/items/:itemId
router.patch('/stock-counts/:id/items/:itemId', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  const itemId = String(req.params.itemId || '');
  if (!UUID_RE.test(id) || !UUID_RE.test(itemId)) return res.status(404).json({ error: 'Stock count item not found.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const result = await updateStockItem(user.id, id, itemId, body, { userId: user.id });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.json({ message: 'Stock count item updated.', item: result.item });
});

// POST /api/stock-counts/:id/items/:itemId/approve
router.post('/stock-counts/:id/items/:itemId/approve', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  const itemId = String(req.params.itemId || '');
  if (!UUID_RE.test(id) || !UUID_RE.test(itemId)) return res.status(404).json({ error: 'Stock count item not found.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const result = await approveStockItem(user.id, id, itemId, { userId: user.id }, body);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.json({
    message: 'Approved. Product stock updated to ' + result.productStock + '.',
    item: result.item,
    appliedFields: result.appliedFields,
    productStock: result.productStock,
  });
});

// POST /api/stock-counts/:id/approve — bulk approve
router.post('/stock-counts/:id/approve', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const session = await db.stockCount.findFirst({ where: { id, ownerId: user.id } });
  if (!session) return res.status(404).json({ error: 'Stock count session not found.' });
  const ids: string[] = Array.isArray(body.itemIds)
    ? body.itemIds.map((v: any) => String(v || '')).filter((v: string) => UUID_RE.test(v))
    : [];
  const where: Record<string, any> = { stockCountId: id };
  if (!body.all) where.id = { in: ids };
  if (!body.all && ids.length === 0) return res.status(400).json({ error: 'Select at least one counted item to approve.' });
  const candidates = await db.stockCountItem.findMany({ where });
  let approved = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const it of candidates as any[]) {
    if (it.physicalStock === null || it.physicalStock === undefined) {
      skipped++;
      continue;
    }
    if (it.approvalStatus === 'APPROVED' && !body.reapprove) {
      skipped++;
      continue;
    }
    const res2 = await approveStockItem(user.id, id, it.id, { userId: user.id }, { fields: body.fields });
    if (res2.ok) approved++;
    else {
      skipped++;
      if (errors.length < 20) errors.push(it.name + ': ' + res2.error);
    }
  }
  const detail = await getStockSessionDetail(user.id, id, { limit: 0 });
  res.json({
    message: approved + ' item(s) approved' + (skipped ? ', ' + skipped + ' skipped' : '') + '.',
    approved,
    skipped,
    errors,
    summary: detail?.summary,
  });
});

// POST /api/stock-counts/:id/scan
router.post('/stock-counts/:id/scan', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Stock count session not found.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
  const code = String(body.code ?? body.barcode ?? body.itemCode ?? '').trim();
  const result = await scanStockItem(user.id, id, code, { addIfMissing: body.addIfMissing !== false });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  if (result.matches.length === 0) {
    return res.status(404).json({
      error: 'No item matched "' + code + '" in this stock count or Product Master.',
      matches: [],
    });
  }
  res.json({
    message: result.added ? 'Item found in Product Master and added to the count.' : 'Item matched.',
    matches: result.matches,
    added: !!result.added,
  });
});

export default router;
