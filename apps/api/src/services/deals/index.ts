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
};

export const DEAL_STATUSES: Record<DealType, readonly string[]> = {
  ORDER: ORDER_STATUSES,
  COMPLAINT: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  TASK: ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
  LEAD: ['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'CLOSED_WON', 'CLOSED_LOST'],
  OUTSTANDING: ['OPEN', 'PARTIAL', 'PAID', 'WRITTEN_OFF'],
  EXPIRY: ['OPEN', 'CLAIMED', 'SETTLED', 'REJECTED'],
  HIGHLIGHT: ['ACTIVE', 'RESOLVED'],
};

export const DEAL_DEFAULT_STATUS: Record<DealType, string> = {
  ORDER: 'PENDING',
  COMPLAINT: 'OPEN',
  TASK: 'OPEN',
  LEAD: 'NEW',
  OUTSTANDING: 'OPEN',
  EXPIRY: 'OPEN',
  HIGHLIGHT: 'ACTIVE',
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
