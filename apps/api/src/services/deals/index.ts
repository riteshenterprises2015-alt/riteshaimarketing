/**
 * Field Sales "Deal" domain helpers.
 *
 * A Deal is one outlet-linked record (order, complaint, task, outstanding,
 * expiry or highlight point). All status values are validated against the
 * statuses allowed for that deal type so lists and dashboards stay consistent.
 */
import { ORDER_STATUSES, type OrderStatus } from '../orders';

export const DEAL_TYPES = [
  'ORDER',
  'COMPLAINT',
  'TASK',
  'LEAD',
  'OUTSTANDING',
  'EXPIRY',
  'HIGHLIGHT',
  'QUOTATION',
] as const;

export type DealType = (typeof DEAL_TYPES)[number];

export const DEAL_TYPE_LABELS: Record<DealType, string> = {
  ORDER: 'Order',
  COMPLAINT: 'Complaint',
  TASK: 'Task',
  LEAD: 'Lead',
  OUTSTANDING: 'Outstanding',
  EXPIRY: 'Expiry',
  HIGHLIGHT: 'Highlight Point',
  QUOTATION: 'Quotation',
};

export const DEAL_STATUSES: Record<DealType, readonly string[]> = {
  ORDER: ORDER_STATUSES,
  COMPLAINT: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  TASK: ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
  LEAD: ['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'CLOSED_WON', 'CLOSED_LOST'],
  OUTSTANDING: ['OPEN', 'PARTIAL', 'PAID', 'WRITTEN_OFF'],
  EXPIRY: ['OPEN', 'CLAIMED', 'SETTLED', 'REJECTED'],
  HIGHLIGHT: ['ACTIVE', 'RESOLVED'],
  QUOTATION: ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED'],
};

export const DEAL_DEFAULT_STATUS: Record<DealType, string> = {
  ORDER: 'PENDING',
  COMPLAINT: 'OPEN',
  TASK: 'OPEN',
  LEAD: 'NEW',
  OUTSTANDING: 'OPEN',
  EXPIRY: 'OPEN',
  HIGHLIGHT: 'ACTIVE',
  QUOTATION: 'DRAFT',
};

export const DEAL_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  SALE: 'Converted to Sale',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
  DONE: 'Completed',
  NEW: 'New',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  DEMO_BOOKED: 'Demo Booked',
  CLOSED_WON: 'Closed Won',
  CLOSED_LOST: 'Closed Lost',
  PARTIAL: 'Partially Paid',
  PAID: 'Paid',
  WRITTEN_OFF: 'Written Off',
  CLAIMED: 'Claimed',
  SETTLED: 'Settled',
  ACTIVE: 'Active',
  DRAFT: 'Draft',
  SENT: 'Sent',
  EXPIRED: 'Expired',
};

export const DEAL_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type DealPriority = (typeof DEAL_PRIORITIES)[number];
export const DEAL_PRIORITY_LABELS: Record<string, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

export function isDealType(value: unknown): value is DealType {
  return typeof value === 'string' && (DEAL_TYPES as readonly string[]).includes(value);
}

export function normalizeDealType(value: unknown): DealType | null {
  const raw = String(value ?? '').trim().toUpperCase();
  if (!raw) return null;
  if (raw === 'EXPIRY' || raw === 'EXPIRE') return 'EXPIRY';
  if (raw === 'HIGHLIGHT' || raw === 'HIGHLIGHT_POINT' || raw === 'HIGHLIGHTPOINT') return 'HIGHLIGHT';
  if (raw === 'QUOTE' || raw === 'QUOTATION') return 'QUOTATION';
  return isDealType(raw) ? raw : null;
}

export function normalizePriority(value: unknown): DealPriority | null {
  const raw = String(value ?? '').trim().toUpperCase();
  return (DEAL_PRIORITIES as readonly string[]).includes(raw) ? (raw as DealPriority) : null;
}

export function normalizeDealStatus(type: DealType, value: unknown): string | null {
  const raw = String(value ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!raw) return null;
  return DEAL_STATUSES[type].includes(raw) ? raw : null;
}

export function dealStatusLabel(status: string): string {
  return DEAL_STATUS_LABELS[String(status || '').toUpperCase()] || String(status || '');
}

export function dealStatusOptions(type: DealType): Array<{ value: string; label: string }> {
  return DEAL_STATUSES[type].map((value) => ({ value, label: dealStatusLabel(value) }));
}

export const OUTSTANDING_OPEN_STATUSES = ['OPEN', 'PARTIAL'];

/** Paid >= total (with a positive total) is PAID, any payment is PARTIAL, else OPEN. */
export function computeOutstandingStatus(amount: number, paidAmount: number): string {
  if (amount > 0 && paidAmount >= amount) return 'PAID';
  if (paidAmount > 0) return 'PARTIAL';
  return 'OPEN';
}

export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function cleanDealText(value: unknown, max = 2000): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function cleanDealMultiline(value: unknown, max = 2000): string {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, max);
}

/** Haversine distance in kilometres between two WGS84 coordinates. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371.0088;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function validLatitude(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) && n >= -90 && n <= 90 ? n : null;
}

export function validLongitude(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) && n >= -180 && n <= 180 ? n : null;
}

// ---------------------------------------------------------------------------
// Order status helpers (kept here so `masters-routes` and deals routes share them)
// ---------------------------------------------------------------------------

export { ORDER_STATUSES };
export type { OrderStatus };

// ---------------------------------------------------------------------------
// Outlet Master import field catalogue + auto mapping
// ---------------------------------------------------------------------------

export interface OutletImportField {
  key: string;
  label: string;
  required?: boolean;
  synonyms: string[];
  hint?: string;
}

export const OUTLET_IMPORT_FIELDS: OutletImportField[] = [
  { key: 'name', label: 'Outlet Name', required: true, synonyms: ['outlet name', 'name', 'shop name', 'firm name', 'party name', 'store name', 'customer name', 'outlet'] },
  { key: 'outletCode', label: 'Outlet Code', synonyms: ['outlet code', 'code', 'outlet id', 'party code', 'customer code', 'outletcode'] },
  { key: 'contactPerson', label: 'Contact Person', synonyms: ['contact person', 'contact', 'owner name', 'person', 'contact name', 'proprietor'] },
  { key: 'phone', label: 'Phone', synonyms: ['phone', 'mobile', 'mobile no', 'phone no', 'contact no', 'contact number', 'whatsapp', 'number'] },
  { key: 'email', label: 'Email', synonyms: ['email', 'email id', 'mail', 'e mail'] },
  { key: 'address', label: 'Address', synonyms: ['address', 'full address', 'shop address', 'location address'] },
  { key: 'area', label: 'Area', synonyms: ['area', 'market', 'locality', 'territory', 'beat'] },
  { key: 'route', label: 'Route', synonyms: ['route', 'route name', 'route no', 'line', 'route code'] },
  { key: 'salesman', label: 'Salesman', synonyms: ['salesman', 'sales man', 'salesperson', 'sales officer', 'sales executive', 'salesman name', 'so'] },
  { key: 'city', label: 'City', synonyms: ['city', 'town', 'district'] },
  { key: 'state', label: 'State', synonyms: ['state', 'region'] },
  { key: 'pincode', label: 'Pincode', synonyms: ['pincode', 'pin code', 'pin', 'zip', 'zip code', 'postal code'] },
  { key: 'category', label: 'Category', synonyms: ['category', 'outlet type', 'type', 'class', 'channel', 'segment'] },
  { key: 'gstin', label: 'GSTIN', synonyms: ['gstin', 'gst', 'gst no', 'gst number', 'tax id'] },
  { key: 'latitude', label: 'Latitude', synonyms: ['latitude', 'lat'] },
  { key: 'longitude', label: 'Longitude', synonyms: ['longitude', 'lng', 'long', 'lon'] },
  { key: 'creditLimit', label: 'Credit Limit', synonyms: ['credit limit', 'credit', 'limit'] },
  { key: 'notes', label: 'Notes', synonyms: ['notes', 'note', 'remarks', 'remark', 'comment'] },
];

function normalizeHeader(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Best-guess mapping from sheet column headers to Outlet fields. */
export function suggestOutletMapping(columns: string[]): Record<string, string | null> {
  const mapping: Record<string, string | null> = {};
  const normalizedCols = columns.map((c) => normalizeHeader(c));
  for (const field of OUTLET_IMPORT_FIELDS) {
    let found: string | null = null;
    for (let i = 0; i < columns.length && !found; i++) {
      const col = normalizedCols[i];
      if (!col) continue;
      if (field.synonyms.some((s) => normalizeHeader(s) === col)) {
        found = columns[i];
        break;
      }
    }
    if (!found) {
      for (let i = 0; i < columns.length && !found; i++) {
        const col = normalizedCols[i];
        if (!col) continue;
        if (
          field.synonyms.some((s) => {
            const syn = normalizeHeader(s);
            return syn.length >= 4 && (col.includes(syn) || syn.includes(col));
          })
        ) {
          found = columns[i];
        }
      }
    }
    mapping[field.key] = found;
  }
  return mapping;
}

// ---------------------------------------------------------------------------
// Staff portal menu permissions
// Each Staff row stores a JSON map { [menuKey]: level } where level controls
// what the staff member can do in the separate staff dashboard.
// ---------------------------------------------------------------------------

export const STAFF_MENU_KEYS = [
  'dashboard',
  'outlets',
  'orders',
  'quotations',
  'complaints',
  'tasks',
  'leads',
  'outstanding',
  'expiry',
  'highlights',
  'stockCount',
] as const;
export type StaffMenuKey = (typeof STAFF_MENU_KEYS)[number];

export const STAFF_MENU_LABELS: Record<StaffMenuKey, string> = {
  dashboard: 'Dashboard',
  outlets: 'Outlets',
  orders: 'Orders',
  quotations: 'Quotations',
  complaints: 'Complaints',
  tasks: 'Tasks',
  leads: 'Leads',
  outstanding: 'Outstanding',
  expiry: 'Expiry',
  highlights: 'Highlight Points',
  stockCount: 'Physical Stock Count',
};

export const STAFF_PERMISSION_LEVELS = ['HIDDEN', 'PRINT', 'VIEW', 'NEW', 'DELETE'] as const;
export type StaffPermissionLevel = (typeof STAFF_PERMISSION_LEVELS)[number];

export const STAFF_PERMISSION_LABELS: Record<StaffPermissionLevel, string> = {
  HIDDEN: 'Not Seen',
  PRINT: 'Only Print',
  VIEW: 'View',
  NEW: 'New (Add / Edit)',
  DELETE: 'Delete',
};

export const DEAL_TYPE_MENU_KEY: Record<DealType, StaffMenuKey> = {
  ORDER: 'orders',
  QUOTATION: 'quotations',
  COMPLAINT: 'complaints',
  TASK: 'tasks',
  LEAD: 'leads',
  OUTSTANDING: 'outstanding',
  EXPIRY: 'expiry',
  HIGHLIGHT: 'highlights',
};

export function normalizeStaffPermissions(value: unknown): Record<StaffMenuKey, StaffPermissionLevel> {
  const src = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const out = {} as Record<StaffMenuKey, StaffPermissionLevel>;
  for (const key of STAFF_MENU_KEYS) {
    const raw = String(src[key] ?? '').trim().toUpperCase();
    out[key] = (STAFF_PERMISSION_LEVELS as readonly string[]).includes(raw)
      ? (raw as StaffPermissionLevel)
      : 'VIEW';
  }
  return out;
}

export function staffPermissionFor(
  permissions: unknown,
  key: StaffMenuKey
): StaffPermissionLevel {
  return normalizeStaffPermissions(permissions)[key] || 'VIEW';
}

export type StaffAction = 'view' | 'print' | 'create' | 'update' | 'delete';

export function staffCan(level: StaffPermissionLevel | string | undefined, action: StaffAction): boolean {
  const lvl = String(level || 'HIDDEN').toUpperCase();
  if (lvl === 'HIDDEN') return false;
  if (action === 'view') return true;
  if (action === 'print') return lvl === 'PRINT' || lvl === 'VIEW' || lvl === 'NEW' || lvl === 'DELETE';
  if (action === 'create' || action === 'update') return lvl === 'NEW' || lvl === 'DELETE';
  if (action === 'delete') return lvl === 'DELETE';
  return false;
}

// ---------------------------------------------------------------------------
// Excel import field catalogues (product bulk items, outstanding bills, stock)
// ---------------------------------------------------------------------------

export interface ImportField {
  key: string;
  label: string;
  required?: boolean;
  synonyms: string[];
}

function normHeader(value: string): string {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function suggestMapping(fields: ImportField[], columns: string[]): Record<string, string | null> {
  const mapping: Record<string, string | null> = {};
  const normalizedCols = columns.map((c) => normHeader(c));
  for (const field of fields) {
    let found: string | null = null;
    for (const syn of field.synonyms) {
      if (found) break;
      const normSyn = normHeader(syn);
      if (!normSyn) continue;
      const idx = normalizedCols.findIndex((col) => col && col === normSyn);
      if (idx >= 0) found = columns[idx];
    }
    if (!found) {
      for (let i = 0; i < columns.length && !found; i++) {
        const col = normalizedCols[i];
        if (!col) continue;
        if (field.synonyms.some((s) => { const syn = normHeader(s); return syn.length >= 4 && (col.includes(syn) || syn.includes(col)); })) {
          found = columns[i];
        }
      }
    }
    mapping[field.key] = found;
  }
  return mapping;
}

export const PRODUCT_IMPORT_FIELDS: ImportField[] = [
  { key: 'name', label: 'Item Name', required: true, synonyms: ['item name', 'name', 'product name', 'itemname', 'description', 'item'] },
  { key: 'company', label: 'Company', synonyms: ['company', 'brand', 'manufacturer', 'mfg', 'company name'] },
  { key: 'itemCode', label: 'Item Code', synonyms: ['item code', 'itemcode', 'code', 'item id', 'itemid', 'sku'] },
  { key: 'barcode', label: 'Barcode', synonyms: ['barcode', 'bar code', 'ean', 'upc'] },
  { key: 'partNo', label: 'Part No', synonyms: ['part no', 'partno', 'part number', 'part'] },
  { key: 'group', label: 'Group', synonyms: ['group', 'group name', 'item group'] },
  { key: 'rackNo', label: 'Rack No', synonyms: ['rack no', 'rackno', 'rack', 'rack number'] },
  { key: 'category', label: 'Category', synonyms: ['category', 'cat', 'type', 'item category'] },
  { key: 'mrp', label: 'MRP', synonyms: ['mrp', 'm r p', 'maximum retail price'] },
  { key: 'rate', label: 'Rate', synonyms: ['rate', 'selling rate', 'sales rate', 'price', 'sp'] },
  { key: 'wholesaleRate', label: 'Wholesale Rate', synonyms: ['wholesale rate', 'whole rate', 'wholesale', 'ws rate', 'w rate'] },
  { key: 'purchaseRate', label: 'Purchase Rate', synonyms: ['purchase rate', 'pur rate', 'p rate', 'p rate', 'cost', 'cost rate', 'purchase'] },
  { key: 'hsn', label: 'HSN', synonyms: ['hsn', 'hsn code', 'hsncode'] },
  { key: 'gst', label: 'GST %', synonyms: ['gst', 'gst rate', 'gst percent', 'tax', 'igst', 'tax rate'] },
  { key: 'unit1', label: 'Unit 1', synonyms: ['unit1', 'unit 1', 'unit', 'primary unit', 'uom'] },
  { key: 'unit2', label: 'Unit 2', synonyms: ['unit2', 'unit 2', 'secondary unit', 'alt unit'] },
  { key: 'stock', label: 'Stock', synonyms: ['stock', 'qty', 'quantity', 'opening stock', 'closing stock', 'current stock'] },
  { key: 'remark', label: 'Remark', synonyms: ['remark', 'remarks', 'note', 'notes', 'details'] },
];

export function suggestProductMapping(columns: string[]): Record<string, string | null> {
  return suggestMapping(PRODUCT_IMPORT_FIELDS, columns);
}

export const OUTSTANDING_IMPORT_FIELDS: ImportField[] = [
  { key: 'outlet', label: 'Outlet / Party Name', synonyms: ['outlet', 'party name', 'outlet name', 'party', 'customer', 'customer name', 'firm name'] },
  { key: 'billNo', label: 'Bill No', required: true, synonyms: ['bill no', 'billno', 'bill number', 'invoice no', 'invoice number', 'bill'] },
  { key: 'billDate', label: 'Date', synonyms: ['date', 'bill date', 'invoice date', 'billdate'] },
  { key: 'remark', label: 'Remark', synonyms: ['remark', 'remarks', 'note', 'notes', 'narration'] },
  { key: 'billValue', label: 'Bill Value', required: true, synonyms: ['bill value', 'bill amt', 'bill amount', 'amount', 'value', 'billamt', 'total'] },
  { key: 'recd', label: 'Received', synonyms: ['recd', 'received', 'received amount', 'recd amt', 'paid', 'paid amount'] },
  { key: 'due', label: 'Due', synonyms: ['due', 'balance', 'due amount', 'balance amount', 'outstanding', 'pending'] },
  { key: 'dueDate', label: 'Due Date', synonyms: ['due date', 'duedate', 'payment due date'] },
];

export function suggestOutstandingMapping(columns: string[]): Record<string, string | null> {
  return suggestMapping(OUTSTANDING_IMPORT_FIELDS, columns);
}

export const STOCK_IMPORT_FIELDS: ImportField[] = [
  { key: 'itemCode', label: 'Item Code', synonyms: ['item code', 'itemcode', 'code', 'item id', 'itemid', 'sku'] },
  { key: 'barcode', label: 'Barcode', synonyms: ['barcode', 'bar code', 'ean', 'upc'] },
  { key: 'name', label: 'Item Name', synonyms: ['item name', 'name', 'product name', 'itemname', 'description', 'item'] },
  { key: 'company', label: 'Company', synonyms: ['company', 'brand', 'manufacturer'] },
  { key: 'group', label: 'Group', synonyms: ['group', 'group name', 'item group'] },
  { key: 'category', label: 'Category', synonyms: ['category', 'type'] },
  { key: 'rackNo', label: 'Rack No', synonyms: ['rack no', 'rackno', 'rack', 'rack number'] },
  { key: 'unit1', label: 'Unit 1', synonyms: ['unit1', 'unit 1', 'unit', 'primary unit', 'uom'] },
  { key: 'unit2', label: 'Unit 2', synonyms: ['unit2', 'unit 2', 'secondary unit', 'alt unit'] },
  { key: 'mrp', label: 'MRP', synonyms: ['mrp', 'm r p', 'maximum retail price'] },
  { key: 'rate', label: 'Rate', synonyms: ['rate', 'price', 'selling rate'] },
  { key: 'gst', label: 'GST %', synonyms: ['gst', 'gst rate', 'tax', 'igst'] },
  { key: 'hsn', label: 'HSN', synonyms: ['hsn', 'hsn code'] },
  { key: 'batchNo', label: 'Batch No', synonyms: ['batch no', 'batch', 'batch number', 'batchno'] },
  { key: 'expiryDate', label: 'Expiry Date', synonyms: ['expiry date', 'expiry', 'exp date', 'exp', 'expirydate'] },
  { key: 'stock', label: 'Computer Stock', synonyms: ['computer stock', 'stock', 'qty', 'quantity', 'closing stock', 'current stock', 'balance'] },
];

export function suggestStockMapping(columns: string[]): Record<string, string | null> {
  return suggestMapping(STOCK_IMPORT_FIELDS, columns);
}

/** Parse a sheet number: strips currency symbols, commas and spaces. */
export function parseImportNumber(value: unknown): number | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const cleaned = raw.replace(/[,\s₹]/g, '').replace(/[^0-9.\-]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Parse flexible sheet dates (dd-MMM-yy, dd/mm/yyyy, yyyy-mm-dd, Excel serial). */
export function parseImportDate(value: unknown): Date | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(raw + 'T12:00:00.000Z');
    return Number.isNaN(d.getTime()) ? null : d;
  }
  // Excel serial date (e.g. 45381)
  if (/^\d{5}(\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    const utc = Math.round((serial - 25569) * 86400 * 1000);
    const d = new Date(utc);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const dmy = raw.match(/^(\d{1,2})[\/\-. ]([A-Za-z]{3,9}|\d{1,2})[\/\-. ](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const monthRaw = dmy[2];
    let month = Number(monthRaw);
    if (/^[A-Za-z]+$/.test(monthRaw)) {
      const idx = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].findIndex((m) =>
        monthRaw.toLowerCase().startsWith(m)
      );
      month = idx >= 0 ? idx + 1 : NaN;
    }
    let year = Number(dmy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1900 && year <= 2200) {
      const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
