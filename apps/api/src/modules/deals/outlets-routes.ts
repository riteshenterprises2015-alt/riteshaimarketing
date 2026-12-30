/**
 * Outlet Master API: manual outlet feed, Excel/CSV import with column
 * mapping, sample template and geo/area/route/salesman filtered listing.
 *
 * Strict per-user isolation: every query is scoped to the signed-in user's
 * ownerId, for every role (OWNER/ADMIN/MARKETER/VIEWER).
 *
 * GET    /api/outlets                    list + filters (q, area, route, salesmanId, lat/lng/radiusKm)
 * GET    /api/outlets/options            slim list for select dropdowns
 * GET    /api/outlets/import/template    sample .xlsx file
 * POST   /api/outlets/import/preview     parse uploaded sheet + suggest column mapping
 * POST   /api/outlets/import             import rows using the chosen column mapping
 * POST   /api/outlets                    manual add
 * GET    /api/outlets/:id                one outlet
 * PATCH  /api/outlets/:id                edit
 * DELETE /api/outlets/:id                delete (its outlet deals are removed; orders are kept)
 */
import { Router, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { db } from '../../lib/db';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth';
import { buildXlsx, type XlsxCell } from '../../lib/xlsx';
import { parseSheetBuffer, SheetReadError } from '../../lib/sheet-reader';
import {
  OUTLET_IMPORT_FIELDS,
  haversineKm,
  roundMoney,
  suggestOutletMapping,
  validLatitude,
  validLongitude,
} from '../../services/deals';

const router = Router();

// Scoped to /outlets* so this router (mounted at /api) never intercepts other
// routes such as /api/cron/scheduled-posts.
router.use('/outlets', authenticate);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMPORT_MB = 8;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_MB * 1024 * 1024, files: 1 },
});

const optionalEmail = z
  .string()
  .trim()
  .max(160, 'Email is too long.')
  .optional()
  .nullable()
  .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.');

const OutletCreateSchema = z.object({
  name: z.string().trim().min(1, 'Outlet name is required.').max(160, 'Outlet name is too long.'),
  outletCode: z.string().trim().max(60, 'Outlet code is too long.').optional().nullable(),
  contactPerson: z.string().trim().max(120, 'Contact person is too long.').optional().nullable(),
  phone: z.string().trim().max(30, 'Phone number is too long.').optional().nullable(),
  email: optionalEmail,
  address: z.string().trim().max(500, 'Address is too long.').optional().nullable(),
  area: z.string().trim().max(120, 'Area is too long.').optional().nullable(),
  route: z.string().trim().max(120, 'Route is too long.').optional().nullable(),
  city: z.string().trim().max(120, 'City is too long.').optional().nullable(),
  state: z.string().trim().max(120, 'State is too long.').optional().nullable(),
  pincode: z.string().trim().max(20, 'Pincode is too long.').optional().nullable(),
  category: z.string().trim().max(80, 'Category is too long.').optional().nullable(),
  gstin: z.string().trim().max(30, 'GSTIN is too long.').optional().nullable(),
  latitude: z.any().optional(),
  longitude: z.any().optional(),
  creditLimit: z.any().optional(),
  notes: z.string().trim().max(2000, 'Notes are too long.').optional().nullable(),
  color: z.string().trim().max(20, 'Colour is too long.').optional().nullable(),
  salesmanId: z.string().trim().optional().nullable(),
  isActive: z.any().optional(),
});
const OutletUpdateSchema = OutletCreateSchema.partial();

function cleanOrNull(value: unknown, max: number): string | null {
  const text = String(value ?? '').trim().slice(0, max);
  return text ? text : null;
}

function has(body: Record<string, any>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function parseBool(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  const s = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'active'].includes(s)) return true;
  if (['false', '0', 'no', 'inactive'].includes(s)) return false;
  return fallback;
}

function parseCreditLimit(value: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === '' || value === null || value === undefined) return { ok: true, value: null };
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return { ok: false, error: 'Credit limit must be a non-negative number.' };
    return { ok: true, value: roundMoney(value) };
  }
  const cleaned = String(value).replace(/[,\s₹]/g, '');
  const n = Number(cleaned);
  if (!cleaned || !Number.isFinite(n) || n < 0) {
    return { ok: false, error: 'Credit limit must be a non-negative number.' };
  }
  return { ok: true, value: roundMoney(n) };
}

function issueMessage(error: z.ZodError): string {
  return error.issues[0]?.message || 'Please check the submitted details and try again.';
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const d = new Date(value as any);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function audit(data: any): Promise<void> {
  try {
    await db.auditLog.create({ data });
  } catch {
    /* audit logging must never fail the main action */
  }
}

function serializeOutlet(row: any, extra: Record<string, any> = {}) {
  return {
    id: row.id,
    outletCode: row.outletCode || '',
    name: row.name || '',
    contactPerson: row.contactPerson || '',
    phone: row.phone || '',
    email: row.email || '',
    address: row.address || '',
    area: row.area || '',
    route: row.route || '',
    city: row.city || '',
    state: row.state || '',
    pincode: row.pincode || '',
    category: row.category || '',
    gstin: row.gstin || '',
    latitude: typeof row.latitude === 'number' ? row.latitude : null,
    longitude: typeof row.longitude === 'number' ? row.longitude : null,
    creditLimit: typeof row.creditLimit === 'number' ? row.creditLimit : null,
    notes: row.notes || '',
    color: row.color || '',
    isActive: row.isActive !== false,
    source: row.source || 'MANUAL',
    salesmanId: row.salesmanId || null,
    salesman: row.salesman ? { id: row.salesman.id, name: row.salesman.name } : null,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    ...extra,
  };
}

function parseOutletBody(body: Record<string, any>, mode: 'create' | 'update'):
  | { ok: true; data: Record<string, any> }
  | { ok: false; status: number; error: string } {
  const parsed = (mode === 'create' ? OutletCreateSchema : OutletUpdateSchema).safeParse(body || {});
  if (!parsed.success) return { ok: false, status: 400, error: issueMessage(parsed.error) };
  const input = parsed.data as Record<string, any>;
  const data: Record<string, any> = {};

  if (input.name !== undefined) data.name = input.name;
  if (input.outletCode !== undefined) data.outletCode = cleanOrNull(input.outletCode, 60);
  const textFields: Array<[string, number]> = [
    ['contactPerson', 120],
    ['phone', 30],
    ['address', 500],
    ['area', 120],
    ['route', 120],
    ['city', 120],
    ['state', 120],
    ['pincode', 20],
    ['category', 80],
    ['gstin', 30],
    ['notes', 2000],
    ['color', 20],
  ];
  for (const [key, max] of textFields) {
    if (input[key] !== undefined) data[key] = cleanOrNull(input[key], max);
  }
  if (input.email !== undefined) data.email = cleanOrNull(input.email, 160);
  if (input.isActive !== undefined) data.isActive = parseBool(input.isActive, mode === 'create');

  if (has(body, 'latitude') && input.latitude !== undefined) {
    if (input.latitude === '' || input.latitude === null) data.latitude = null;
    else {
      const lat = validLatitude(input.latitude);
      if (lat === null) return { ok: false, status: 400, error: 'Latitude must be a number between -90 and 90.' };
      data.latitude = lat;
    }
  }
  if (has(body, 'longitude') && input.longitude !== undefined) {
    if (input.longitude === '' || input.longitude === null) data.longitude = null;
    else {
      const lng = validLongitude(input.longitude);
      if (lng === null) return { ok: false, status: 400, error: 'Longitude must be a number between -180 and 180.' };
      data.longitude = lng;
    }
  }
  if (has(body, 'creditLimit') && input.creditLimit !== undefined) {
    const parsedLimit = parseCreditLimit(input.creditLimit);
    if (!parsedLimit.ok) return { ok: false, status: 400, error: parsedLimit.error };
    data.creditLimit = parsedLimit.value;
  }
  if (has(body, 'salesmanId') && input.salesmanId !== undefined) {
    const raw = String(input.salesmanId ?? '').trim();
    data.salesmanId = raw || null;
  }
  if (mode === 'update' && Object.keys(data).length === 0) {
    return { ok: false, status: 400, error: 'No changes were provided.' };
  }
  return { ok: true, data };
}

async function ensureSalesmanBelongsToUser(userId: string, salesmanId: string | null | undefined): Promise<boolean> {
  if (!salesmanId) return true;
  if (!UUID_RE.test(salesmanId)) return false;
  const staff = await db.staff.findFirst({ where: { id: salesmanId, ownerId: userId }, select: { id: true } });
  return !!staff;
}

async function generateOutletCode(userId: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = `OUT-${randomBytes(3).toString('hex').toUpperCase()}`;
    const exists = await db.outlet.findFirst({
      where: { ownerId: userId, outletCode: code },
      select: { id: true },
    });
    if (!exists) return code;
  }
  return `OUT-${Date.now().toString(36).toUpperCase()}`;
}

// ---------------------------------------------------------------------------
// Outlet summaries (deal chips + highlight points) for listed outlets
// ---------------------------------------------------------------------------

interface OutletSummary {
  orders: number;
  openComplaints: number;
  openTasks: number;
  openExpiry: number;
  outstandingAmount: number;
  highlightPoints: number;
  highlights: Array<{ id: string; text: string; createdAt: string | null }>;
}

const EMPTY_SUMMARY: OutletSummary = {
  orders: 0,
  openComplaints: 0,
  openTasks: 0,
  openExpiry: 0,
  outstandingAmount: 0,
  highlightPoints: 0,
  highlights: [],
};

async function buildOutletSummaries(userId: string, outletIds: string[]): Promise<Record<string, OutletSummary>> {
  const result: Record<string, OutletSummary> = {};
  for (const id of outletIds) result[id] = { ...EMPTY_SUMMARY, highlights: [] };
  if (outletIds.length === 0) return result;

  const outletDeal: any = (db as any).outletDeal;
  if (!outletDeal) return result;
  const [grouped, highlights] = await Promise.all([
    outletDeal.groupBy({
      by: ['outletId', 'type', 'status'],
      where: { ownerId: userId, outletId: { in: outletIds }, deletedAt: null },
      _count: { _all: true },
      _sum: { amount: true, paidAmount: true },
    }),
    outletDeal.findMany({
      where: { ownerId: userId, outletId: { in: outletIds }, type: 'HIGHLIGHT', status: 'ACTIVE', deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: { id: true, outletId: true, title: true, createdAt: true },
    }),
  ]);

  for (const row of (Array.isArray(grouped) ? grouped : []) as any[]) {
    const summary = result[row.outletId];
    if (!summary) continue;
    const count = Number(row?._count?._all ?? 0);
    const status = String(row.status || '').toUpperCase();
    switch (row.type) {
      case 'ORDER':
        summary.orders += count;
        break;
      case 'COMPLAINT':
        if (!['RESOLVED', 'CLOSED'].includes(status)) summary.openComplaints += count;
        break;
      case 'TASK':
        if (!['DONE', 'CANCELLED'].includes(status)) summary.openTasks += count;
        break;
      case 'EXPIRY':
        if (!['SETTLED', 'REJECTED'].includes(status)) summary.openExpiry += count;
        break;
      case 'OUTSTANDING':
        if (['OPEN', 'PARTIAL'].includes(status)) {
          const amount = Number(row?._sum?.amount ?? 0);
          const paid = Number(row?._sum?.paidAmount ?? 0);
          summary.outstandingAmount = roundMoney(summary.outstandingAmount + Math.max(0, amount - paid));
        }
        break;
      default:
        break;
    }
  }
  for (const h of (Array.isArray(highlights) ? highlights : []) as any[]) {
    const summary = result[h.outletId];
    if (!summary) continue;
    summary.highlightPoints += 1;
    if (summary.highlights.length < 2) {
      summary.highlights.push({ id: h.id, text: h.title || '', createdAt: iso(h.createdAt) });
    }
  }
  return result;
}

async function outletMeta(userId: string) {
  const [totalOutlets, withLocation, areaRows, routeRows, cityRows, staffRows] = await Promise.all([
    db.outlet.count({ where: { ownerId: userId } }),
    db.outlet.count({ where: { ownerId: userId, latitude: { not: null }, longitude: { not: null } } }),
    db.outlet.findMany({
      where: { ownerId: userId, area: { not: null } },
      distinct: ['area'],
      select: { area: true },
      orderBy: { area: 'asc' },
    }),
    db.outlet.findMany({
      where: { ownerId: userId, route: { not: null } },
      distinct: ['route'],
      select: { route: true },
      orderBy: { route: 'asc' },
    }),
    db.outlet.findMany({
      where: { ownerId: userId, city: { not: null } },
      distinct: ['city'],
      select: { city: true },
      orderBy: { city: 'asc' },
    }),
    db.staff.findMany({
      where: { ownerId: userId },
      select: { id: true, name: true, isActive: true },
      orderBy: { name: 'asc' },
    }),
  ]);
  const cleanList = (rows: any[], key: string) =>
    rows.map((r) => String(r?.[key] ?? '').trim()).filter(Boolean);
  return {
    totalOutlets,
    withLocation,
    areas: cleanList(areaRows, 'area'),
    routes: cleanList(routeRows, 'route'),
    cities: cleanList(cityRows, 'city'),
    staff: (staffRows || []).map((s: any) => ({ id: s.id, name: s.name, isActive: s.isActive !== false })),
  };
}

// ============================================================================
// GET /api/outlets/options (before /outlets/:id)
// ============================================================================
router.get('/outlets/options', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const rows = await db.outlet.findMany({
    where: { ownerId: user.id },
    orderBy: { name: 'asc' },
    take: 2000,
    select: {
      id: true,
      name: true,
      outletCode: true,
      area: true,
      route: true,
      city: true,
      phone: true,
      color: true,
      salesman: { select: { id: true, name: true } },
    },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    outlets: (rows || []).map((o: any) => ({
      id: o.id,
      name: o.name,
      outletCode: o.outletCode || '',
      area: o.area || '',
      route: o.route || '',
      city: o.city || '',
      phone: o.phone || '',
      color: o.color || '',
      salesman: o.salesman ? { id: o.salesman.id, name: o.salesman.name } : null,
    })),
  });
});

// ============================================================================
// GET /api/outlets/import/template — sample Excel file
// ============================================================================
const TEMPLATE_HEADERS = OUTLET_IMPORT_FIELDS.map((f) => f.label);

router.get('/outlets/import/template', async (_req: AuthenticatedRequest, res: Response) => {
  const rows: XlsxCell[][] = [
    [...TEMPLATE_HEADERS],
    [
      'Shree Balaji Traders',
      'OUT-0001',
      'Rakesh Sharma',
      '9876543210',
      'balaji@example.com',
      '12 MG Road',
      'Vijay Nagar',
      'Route 1',
      'Amit Kumar',
      'Indore',
      'Madhya Pradesh',
      '452010',
      'Retailer',
      '23ABCDE1234F1Z5',
      22.7533,
      75.8937,
      50000,
      'Prefers delivery before 11 AM',
    ],
    [
      'Annapurna General Store',
      'OUT-0002',
      'Sunita Patel',
      '9812345678',
      '',
      '45 Ring Road',
      'Palasia',
      'Route 2',
      'Amit Kumar',
      'Indore',
      'Madhya Pradesh',
      '452001',
      'Wholesaler',
      '',
      22.7244,
      75.8836,
      75000,
      'Weekly order on Monday',
    ],
  ];
  const body = buildXlsx(rows, {
    name: 'Outlets',
    columnWidths: [26, 14, 18, 16, 24, 28, 16, 14, 16, 14, 16, 10, 14, 18, 12, 12, 14, 32],
  });
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="outlet-master-sample.xlsx"');
  res.setHeader('Content-Length', body.length);
  res.end(body);
});

// ============================================================================
// Upload + sheet parsing helpers
// ============================================================================

async function readUploadedFile(req: AuthenticatedRequest, res: Response): Promise<{
  file?: Express.Multer.File;
  fileError?: string;
  fileErrorStatus?: number;
}> {
  const state: { error: string | null; status: number } = { error: null, status: 400 };
  await new Promise<void>((resolve) => {
    upload.single('file')(req as any, res as any, (err: any) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          state.error = `File is too large. Maximum upload size is ${MAX_IMPORT_MB} MB.`;
          state.status = 413;
        } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
          state.error = 'Attach one file in the "file" field.';
        } else {
          state.error = err.message || 'Upload failed.';
        }
      }
      resolve();
    });
  });
  if (state.error) return { fileError: state.error, fileErrorStatus: state.status };
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file || !file.buffer || file.size === 0) {
    return { fileError: 'Attach an Excel (.xlsx) or CSV file in the "file" field.', fileErrorStatus: 400 };
  }
  return { file };
}

function columnLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

interface ParsedImportTable {
  columns: string[];
  rows: Array<{ rowNumber: number; values: Record<string, string> }>;
  format: 'xlsx' | 'csv';
}

function buildImportTable(buffer: Buffer, fileName: string): ParsedImportTable {
  const parsed = parseSheetBuffer(buffer, fileName);
  const allRows = parsed.rows;
  const hasContent = (row: string[] | undefined) => Array.isArray(row) && row.some((c) => String(c ?? '').trim() !== '');
  const headerIndex = allRows.findIndex(hasContent);
  if (headerIndex < 0) throw new SheetReadError('The file has no rows to import.');

  const rawHeader = allRows[headerIndex] || [];
  const width = Math.min(120, Math.max(rawHeader.length, ...allRows.slice(headerIndex + 1).map((r) => (r || []).length)));
  const counts = new Map<string, number>();
  const columns: string[] = [];
  for (let i = 0; i < Math.max(width, 1); i++) {
    const base = String(rawHeader[i] ?? '').trim() || `Column ${columnLetter(i)}`;
    const n = (counts.get(base) || 0) + 1;
    counts.set(base, n);
    columns.push(n === 1 ? base : `${base} (${n})`);
  }

  const rows: Array<{ rowNumber: number; values: Record<string, string> }> = [];
  for (let r = headerIndex + 1; r < allRows.length; r++) {
    const raw = allRows[r] || [];
    if (!hasContent(raw)) continue;
    const values: Record<string, string> = {};
    for (let c = 0; c < columns.length; c++) {
      values[columns[c]] = String(raw[c] ?? '').trim();
    }
    rows.push({ rowNumber: r + 1, values });
  }
  if (rows.length === 0) throw new SheetReadError('The file has a header row but no data rows to import.');
  return { columns, rows, format: parsed.format };
}

function sheetErrorResponse(res: Response, err: unknown): boolean {
  if (err instanceof SheetReadError) {
    res.status(400).json({ error: err.message });
    return true;
  }
  return false;
}

// ============================================================================
// POST /api/outlets/import/preview
// ============================================================================
router.post('/outlets/import/preview', async (req: AuthenticatedRequest, res: Response) => {
  const uploaded = await readUploadedFile(req, res);
  if (uploaded.fileError) return res.status(uploaded.fileErrorStatus || 400).json({ error: uploaded.fileError });
  const file = uploaded.file!;
  const fileName = String(file.originalname || 'outlets.xlsx').slice(0, 160);

  let table: ParsedImportTable;
  try {
    table = buildImportTable(file.buffer, fileName);
  } catch (err) {
    if (sheetErrorResponse(res, err)) return;
    throw err;
  }

  const mapping = suggestOutletMapping(table.columns);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    fileName,
    format: table.format,
    columns: table.columns,
    totalRows: table.rows.length,
    previewRows: table.rows.slice(0, 8).map((r) => ({ rowNumber: r.rowNumber, values: r.values })),
    mapping,
    fields: OUTLET_IMPORT_FIELDS.map((f) => ({
      key: f.key,
      label: f.label,
      required: !!f.required,
      hint: f.hint || '',
    })),
  });
});

// ============================================================================
// POST /api/outlets/import — commit rows using chosen mapping
// ============================================================================
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/outlets/import', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const uploaded = await readUploadedFile(req, res);
  if (uploaded.fileError) return res.status(uploaded.fileErrorStatus || 400).json({ error: uploaded.fileError });
  const file = uploaded.file!;
  const fileName = String(file.originalname || 'outlets.xlsx').slice(0, 160);

  let mappingRaw: any;
  try {
    mappingRaw = typeof req.body?.mapping === 'string' ? JSON.parse(req.body.mapping) : req.body?.mapping;
  } catch {
    return res.status(400).json({ error: 'The field mapping is not valid JSON.' });
  }
  if (!mappingRaw || typeof mappingRaw !== 'object' || Array.isArray(mappingRaw)) {
    return res.status(400).json({ error: 'Field mapping is required. Map sheet columns to outlet fields first.' });
  }
  const mapping: Record<string, string> = {};
  for (const field of OUTLET_IMPORT_FIELDS) {
    const selected = mappingRaw[field.key];
    if (typeof selected === 'string' && selected.trim()) mapping[field.key] = selected.trim();
  }

  let table: ParsedImportTable;
  try {
    table = buildImportTable(file.buffer, fileName);
  } catch (err) {
    if (sheetErrorResponse(res, err)) return;
    throw err;
  }

  for (const [key, column] of Object.entries(mapping)) {
    if (!table.columns.includes(column)) {
      return res.status(400).json({ error: `Mapped column "${column}" for "${key}" was not found in the uploaded file.` });
    }
  }
  if (!mapping.name) {
    return res.status(400).json({ error: 'Map the "Outlet Name" field to a sheet column before importing.' });
  }

  const errors: Array<{ row: number; reason: string }> = [];
  const warnings: Array<{ row: number; reason: string }> = [];

  const staffRows = await db.staff.findMany({
    where: { ownerId: user.id },
    select: { id: true, name: true, employeeCode: true },
  });
  const staffByName = new Map<string, string>();
  const staffByCode = new Map<string, string>();
  for (const s of (staffRows || []) as any[]) {
    if (s.name) staffByName.set(String(s.name).trim().toLowerCase(), s.id);
    if (s.employeeCode) staffByCode.set(String(s.employeeCode).trim().toLowerCase(), s.id);
  }

  const get = (row: { values: Record<string, string> }, key: string): string => {
    const col = mapping[key];
    return col ? String(row.values[col] ?? '').trim() : '';
  };

  const prepared: Array<{ rowNumber: number; codeProvided: boolean; data: Record<string, any> }> = [];
  for (const row of table.rows) {
    const name = get(row, 'name');
    if (!name) {
      errors.push({ row: row.rowNumber, reason: 'Outlet name is empty.' });
      continue;
    }
    const code = get(row, 'outletCode');
    let latitude: number | null = null;
    const latRaw = get(row, 'latitude');
    if (latRaw) {
      latitude = validLatitude(latRaw);
      if (latitude === null) {
        errors.push({ row: row.rowNumber, reason: 'Latitude must be a number between -90 and 90.' });
        continue;
      }
    }
    let longitude: number | null = null;
    const lngRaw = get(row, 'longitude');
    if (lngRaw) {
      longitude = validLongitude(lngRaw);
      if (longitude === null) {
        errors.push({ row: row.rowNumber, reason: 'Longitude must be a number between -180 and 180.' });
        continue;
      }
    }
    const creditRaw = get(row, 'creditLimit');
    const credit = parseCreditLimit(creditRaw);
    if (!credit.ok) {
      errors.push({ row: row.rowNumber, reason: credit.error });
      continue;
    }
    let email = cleanOrNull(get(row, 'email'), 160);
    if (email && !EMAIL_RE.test(email)) {
      warnings.push({ row: row.rowNumber, reason: `Email "${email}" is not valid and was left blank.` });
      email = null;
    }
    let salesmanId: string | null = null;
    const salesmanRaw = get(row, 'salesman');
    if (salesmanRaw) {
      const key = salesmanRaw.toLowerCase();
      salesmanId = staffByCode.get(key) || staffByName.get(key) || null;
      if (!salesmanId) {
        warnings.push({
          row: row.rowNumber,
          reason: `Salesman "${salesmanRaw}" was not found in Staff Master and was left unassigned.`,
        });
      }
    }
    prepared.push({
      rowNumber: row.rowNumber,
      codeProvided: !!code,
      data: {
        ownerId: user.id,
        outletCode: code || '',
        name: name.slice(0, 160),
        contactPerson: cleanOrNull(get(row, 'contactPerson'), 120),
        phone: cleanOrNull(get(row, 'phone'), 30),
        email,
        address: cleanOrNull(get(row, 'address'), 500),
        area: cleanOrNull(get(row, 'area'), 120),
        route: cleanOrNull(get(row, 'route'), 120),
        city: cleanOrNull(get(row, 'city'), 120),
        state: cleanOrNull(get(row, 'state'), 120),
        pincode: cleanOrNull(get(row, 'pincode'), 20),
        category: cleanOrNull(get(row, 'category'), 80),
        gstin: cleanOrNull(get(row, 'gstin'), 30),
        latitude,
        longitude,
        creditLimit: credit.value,
        notes: cleanOrNull(get(row, 'notes'), 2000),
        salesmanId,
        isActive: true,
        source: 'IMPORT',
      },
    });
  }

  // Check outlet code collisions against existing rows and within the file.
  const providedCodes = Array.from(new Set(prepared.filter((r) => r.codeProvided).map((r) => r.data.outletCode)));
  const existingRows: any[] = providedCodes.length
    ? await db.outlet.findMany({
        where: { ownerId: user.id, outletCode: { in: providedCodes } },
        select: { outletCode: true },
      })
    : [];
  const existingCodes = new Set((existingRows || []).map((r: any) => String(r.outletCode)));
  const usedCodes = new Set<string>(Array.from(existingCodes));

  const accepted: Array<{ rowNumber: number; data: Record<string, any> }> = [];
  for (const item of prepared) {
    if (item.codeProvided) {
      const code = item.data.outletCode;
      if (existingCodes.has(code)) {
        errors.push({ row: item.rowNumber, reason: `Outlet code "${code}" already exists.` });
        continue;
      }
      if (usedCodes.has(code)) {
        errors.push({ row: item.rowNumber, reason: `Outlet code "${code}" is duplicated in the file.` });
        continue;
      }
      usedCodes.add(code);
    } else {
      let code = '';
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = `OUT-${randomBytes(3).toString('hex').toUpperCase()}`;
        if (!usedCodes.has(candidate)) {
          code = candidate;
          break;
        }
      }
      if (!code) code = `OUT-${Date.now().toString(36).toUpperCase()}-${accepted.length + 1}`;
      usedCodes.add(code);
      item.data.outletCode = code;
    }
    accepted.push(item);
  }

  errors.sort((a, b) => a.row - b.row);
  warnings.sort((a, b) => a.row - b.row);

  let created = 0;
  const chunkSize = 200;
  for (let i = 0; i < accepted.length; i += chunkSize) {
    const chunk = accepted.slice(i, i + chunkSize);
    try {
      const result: any = await db.outlet.createMany({ data: chunk.map((c) => c.data) as any[] });
      created += Number(result?.count ?? chunk.length);
    } catch {
      // Rare race or unexpected row issue: fall back to per-row inserts so the
      // response reports exactly which rows failed.
      for (const item of chunk) {
        try {
          await db.outlet.create({ data: item.data as any });
          created += 1;
        } catch (err: any) {
          const reason =
            err?.code === 'P2002'
              ? `Outlet code "${item.data.outletCode}" already exists.`
              : 'This row could not be saved. Check the values and try again.';
          errors.push({ row: item.rowNumber, reason });
        }
      }
    }
  }
  errors.sort((a, b) => a.row - b.row);

  const totalRows = table.rows.length;
  const skipped = totalRows - created;
  const importedAt = new Date().toISOString();
  await audit({
    userId: user.id,
    action: 'outlets_imported',
    resourceType: 'outlet',
    resourceId: user.id,
    details: { fileName, totalRows, created, skipped, columnsMapped: Object.keys(mapping) },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    created,
    skipped,
    totalRows,
    errors: errors.slice(0, 100),
    warnings: warnings.slice(0, 50),
    fileName,
    importedAt,
  });
});

// ============================================================================
// GET /api/outlets — filtered list
// ============================================================================
function parsePositiveInt(value: unknown, fallback: number, max: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

router.get('/outlets', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const page = parsePositiveInt(req.query.page, 1, 100000);
  const limit = parsePositiveInt(req.query.limit, 20, 200);
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const area = String(req.query.area ?? '').trim().slice(0, 120);
  const route = String(req.query.route ?? '').trim().slice(0, 120);
  const city = String(req.query.city ?? '').trim().slice(0, 120);
  const salesmanId = String(req.query.salesmanId ?? '').trim();
  const activeFilter = String(req.query.active ?? '').trim().toLowerCase();

  const where: Record<string, any> = { ownerId: user.id };
  if (activeFilter === 'active') where.isActive = true;
  else if (activeFilter === 'inactive') where.isActive = false;
  if (area) where.area = { equals: area, mode: 'insensitive' };
  if (route) where.route = { equals: route, mode: 'insensitive' };
  if (city) where.city = { equals: city, mode: 'insensitive' };
  if (salesmanId) {
    if (!UUID_RE.test(salesmanId)) {
      return res.status(400).json({ error: 'Invalid salesman filter.' });
    }
    where.salesmanId = salesmanId;
  }
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { outletCode: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q, mode: 'insensitive' } },
      { contactPerson: { contains: q, mode: 'insensitive' } },
      { area: { contains: q, mode: 'insensitive' } },
      { route: { contains: q, mode: 'insensitive' } },
      { address: { contains: q, mode: 'insensitive' } },
    ];
  }

  const latRaw = String(req.query.lat ?? '').trim();
  const lngRaw = String(req.query.lng ?? '').trim();
  const hasGeoParams = latRaw !== '' || lngRaw !== '';
  let geo: { lat: number; lng: number; radiusKm: number } | null = null;
  if (hasGeoParams) {
    const lat = validLatitude(latRaw);
    const lng = validLongitude(lngRaw);
    if (lat === null || lng === null) {
      return res.status(400).json({ error: 'Provide a valid current latitude and longitude to filter by location.' });
    }
    const radiusParsed = Number.parseFloat(String(req.query.radiusKm ?? '10'));
    const radiusKm = Number.isFinite(radiusParsed) ? Math.min(500, Math.max(0.5, radiusParsed)) : 10;
    geo = { lat, lng, radiusKm };
  }

  let rows: any[] = [];
  let total = 0;
  if (geo) {
    const candidates: any[] = await db.outlet.findMany({
      where,
      orderBy: { name: 'asc' },
      take: 5000,
      include: { salesman: { select: { id: true, name: true } } },
    });
    const withDistance = (candidates || [])
      .map((row) => {
        if (typeof row.latitude !== 'number' || typeof row.longitude !== 'number') return null;
        const km = haversineKm(geo!.lat, geo!.lng, row.latitude, row.longitude);
        return { row, km };
      })
      .filter((x): x is { row: any; km: number } => !!x && x.km <= geo!.radiusKm)
      .sort((a, b) => a.km - b.km);
    total = withDistance.length;
    rows = withDistance.slice((page - 1) * limit, page * limit).map((x) => ({ ...x.row, distanceKm: x.km }));
  } else {
    const [count, list] = await Promise.all([
      db.outlet.count({ where }),
      db.outlet.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { salesman: { select: { id: true, name: true } } },
      }),
    ]);
    total = count;
    rows = list || [];
  }

  const ids = rows.map((r) => r.id);
  const [summaries, meta] = await Promise.all([buildOutletSummaries(user.id, ids), outletMeta(user.id)]);
  const outlets = rows.map((row) => {
    const km = typeof row.distanceKm === 'number' ? row.distanceKm : undefined;
    const extra: Record<string, any> = { summary: summaries[row.id] || { ...EMPTY_SUMMARY, highlights: [] } };
    if (km !== undefined) extra.distanceKm = Math.round(km * 10) / 10;
    return serializeOutlet(row, extra);
  });

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    outlets,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    geo: geo
      ? { lat: geo.lat, lng: geo.lng, radiusKm: geo.radiusKm }
      : null,
    meta,
  });
});

// ============================================================================
// POST /api/outlets — manual add
// ============================================================================
router.post('/outlets', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const parsed = parseOutletBody(req.body || {}, 'create');
  if (!parsed.ok) return res.status(parsed.status).json({ error: parsed.error });
  const data = parsed.data;
  data.ownerId = user.id;
  data.source = 'MANUAL';
  data.outletCode = data.outletCode || (await generateOutletCode(user.id));
  if (!data.name) return res.status(400).json({ error: 'Outlet name is required.' });
  if (!(await ensureSalesmanBelongsToUser(user.id, data.salesmanId))) {
    return res.status(400).json({ error: 'The selected salesman was not found in your Staff Master.' });
  }
  try {
    const created = await db.outlet.create({
      data: data as any,
      include: { salesman: { select: { id: true, name: true } } },
    });
    await audit({
      userId: user.id,
      action: 'outlet_created',
      resourceType: 'outlet',
      resourceId: created.id,
      details: { name: created.name, outletCode: created.outletCode, source: 'MANUAL' },
    });
    res.status(201).json({
      message: 'Outlet added.',
      outlet: serializeOutlet(created, { summary: { ...EMPTY_SUMMARY, highlights: [] } }),
    });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: `An outlet with code "${data.outletCode}" already exists.` });
    }
    throw err;
  }
});

// ============================================================================
// GET /api/outlets/:id
// ============================================================================
router.get('/outlets/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Outlet not found.' });
  const row = await db.outlet.findFirst({
    where: { id, ownerId: user.id },
    include: { salesman: { select: { id: true, name: true } } },
  });
  if (!row) return res.status(404).json({ error: 'Outlet not found.' });
  const summaries = await buildOutletSummaries(user.id, [row.id]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ outlet: serializeOutlet(row, { summary: summaries[row.id] || { ...EMPTY_SUMMARY, highlights: [] } }) });
});

// ============================================================================
// PATCH /api/outlets/:id
// ============================================================================
router.patch('/outlets/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Outlet not found.' });
  const existing = await db.outlet.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Outlet not found.' });
  const parsed = parseOutletBody(req.body || {}, 'update');
  if (!parsed.ok) return res.status(parsed.status).json({ error: parsed.error });
  const data = parsed.data;
  if (data.outletCode === null) data.outletCode = existing.outletCode;
  if (Object.prototype.hasOwnProperty.call(data, 'salesmanId')) {
    if (!(await ensureSalesmanBelongsToUser(user.id, data.salesmanId))) {
      return res.status(400).json({ error: 'The selected salesman was not found in your Staff Master.' });
    }
  }
  try {
    const updated = await db.outlet.update({
      where: { id: existing.id },
      data,
      include: { salesman: { select: { id: true, name: true } } },
    });
    await audit({
      userId: user.id,
      action: 'outlet_updated',
      resourceType: 'outlet',
      resourceId: updated.id,
      details: { name: updated.name, outletCode: updated.outletCode, fields: Object.keys(data) },
    });
    res.json({ message: 'Outlet updated.', outlet: serializeOutlet(updated) });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: `An outlet with code "${data.outletCode}" already exists.` });
    }
    throw err;
  }
});

// ============================================================================
// DELETE /api/outlets/:id
// ============================================================================
router.delete('/outlets/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Outlet not found.' });
  const existing = await db.outlet.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Outlet not found.' });
  await db.outlet.delete({ where: { id: existing.id } });
  await audit({
    userId: user.id,
    action: 'outlet_deleted',
    resourceType: 'outlet',
    resourceId: existing.id,
    details: { name: existing.name, outletCode: existing.outletCode },
  });
  res.json({ ok: true, message: 'Outlet deleted. Its linked orders are kept in Orders.' });
});

export default router;
