/**
 * Field Sales (Digital Karke) Master + Deal shared helpers.
 *
 * Keep these labels/status lists aligned with the API's services/deals module
 * so dropdowns only offer statuses the server accepts.
 */

export type DealType =
  | 'ORDER'
  | 'COMPLAINT'
  | 'TASK'
  | 'LEAD'
  | 'OUTSTANDING'
  | 'EXPIRY'
  | 'HIGHLIGHT'
  | 'QUOTATION';

export const DEAL_TYPES: DealType[] = [
  'ORDER',
  'COMPLAINT',
  'TASK',
  'LEAD',
  'OUTSTANDING',
  'EXPIRY',
  'HIGHLIGHT',
  'QUOTATION',
];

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

export const DEAL_TYPE_DESCRIPTIONS: Partial<Record<DealType, string>> = {
  ORDER: 'Place an order for this outlet. It creates a real order in Orders and a linked deal here.',
  COMPLAINT: 'Log a complaint raised by this outlet and track it until it is resolved.',
  TASK: 'Assign a field task for this outlet and update its status as work progresses.',
  EXPIRY: 'Record near-expiry or expired stock at this outlet and track its claim status.',
  HIGHLIGHT: 'Note an important observation about this outlet, such as preferred timing or competition.',
  OUTSTANDING: 'Track pending payment from this outlet and record part or full recovery.',
  QUOTATION: 'Prepare a price quotation for this outlet. Print or share it, then mark it accepted or rejected.',
};

export const DEAL_STATUSES: Record<DealType, string[]> = {
  ORDER: ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'SALE'],
  COMPLAINT: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  TASK: ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
  LEAD: ['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'CLOSED_WON', 'CLOSED_LOST'],
  OUTSTANDING: ['OPEN', 'PARTIAL', 'PAID', 'WRITTEN_OFF'],
  EXPIRY: ['OPEN', 'CLAIMED', 'SETTLED', 'REJECTED'],
  HIGHLIGHT: ['ACTIVE', 'RESOLVED'],
  QUOTATION: ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED'],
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

export const DEAL_STATUS_BADGES: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  ACCEPTED: 'bg-sky-50 text-sky-800 border-sky-200',
  SALE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
  CANCELLED: 'bg-slate-100 text-slate-700 border-slate-200',
  OPEN: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-sky-50 text-sky-800 border-sky-200',
  RESOLVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-700 border-slate-200',
  DONE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  NEW: 'bg-sky-50 text-sky-800 border-sky-200',
  CONTACTED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  QUALIFIED: 'bg-violet-50 text-violet-800 border-violet-200',
  DEMO_BOOKED: 'bg-amber-50 text-amber-800 border-amber-200',
  CLOSED_WON: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CLOSED_LOST: 'bg-red-50 text-red-800 border-red-200',
  PARTIAL: 'bg-amber-50 text-amber-800 border-amber-200',
  PAID: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  WRITTEN_OFF: 'bg-slate-100 text-slate-700 border-slate-200',
  CLAIMED: 'bg-sky-50 text-sky-800 border-sky-200',
  SETTLED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  ACTIVE: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  SENT: 'bg-sky-50 text-sky-800 border-sky-200',
  EXPIRED: 'bg-amber-50 text-amber-800 border-amber-200',
};

export const DEAL_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export const DEAL_PRIORITY_LABELS: Record<string, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

export const DEAL_PRIORITY_BADGES: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-600 border-slate-200',
  MEDIUM: 'bg-sky-50 text-sky-700 border-sky-200',
  HIGH: 'bg-amber-50 text-amber-800 border-amber-200',
  URGENT: 'bg-red-50 text-red-700 border-red-200',
};

export function dealStatusLabel(status?: string | null): string {
  const key = String(status || '').toUpperCase();
  return DEAL_STATUS_LABELS[key] || key.replace(/_/g, ' ') || '—';
}

export function dealStatusBadgeClass(status?: string | null): string {
  return DEAL_STATUS_BADGES[String(status || '').toUpperCase()] || 'bg-slate-100 text-slate-700 border-slate-200';
}

export function priorityLabel(priority?: string | null): string {
  return DEAL_PRIORITY_LABELS[String(priority || '').toUpperCase()] || '';
}

export function priorityBadgeClass(priority?: string | null): string {
  return DEAL_PRIORITY_BADGES[String(priority || '').toUpperCase()] || 'bg-slate-100 text-slate-600 border-slate-200';
}

export function statusOptionsFor(type: DealType): Array<{ value: string; label: string }> {
  return (DEAL_STATUSES[type] || []).map((value) => ({ value, label: dealStatusLabel(value) }));
}

export function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Convert an ISO timestamp to the yyyy-mm-dd value used by <input type="date">. */
export function toDateInput(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isExpiredDate(value?: string | null): boolean {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  return d.getTime() < Date.now();
}

/** Days from now (negative = in the past). Returns null for invalid input. */
export function daysUntil(value?: string | null): number | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / 86_400_000);
}

export function outstandingBalance(amount?: number | null, paidAmount?: number | null): number {
  return Math.max(0, Math.round(((Number(amount) || 0) - (Number(paidAmount) || 0)) * 100) / 100);
}

// ---------------------------------------------------------------------------
// API response types (mirrors the API serializers)
// ---------------------------------------------------------------------------

export interface OutletSummary {
  orders: number;
  openComplaints: number;
  openTasks: number;
  openExpiry: number;
  outstandingAmount: number;
  highlightPoints: number;
  highlights: Array<{ id: string; text: string; createdAt: string | null }>;
}

export interface OutletRow {
  id: string;
  outletCode: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  area: string;
  route: string;
  city: string;
  state: string;
  pincode: string;
  category: string;
  gstin: string;
  latitude: number | null;
  longitude: number | null;
  creditLimit: number | null;
  notes: string;
  color?: string;
  isActive: boolean;
  source: string;
  salesmanId: string | null;
  salesman: { id: string; name: string } | null;
  distanceKm?: number;
  summary?: OutletSummary;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OutletListResponse {
  outlets: OutletRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  geo: { lat: number; lng: number; radiusKm: number } | null;
  meta: {
    totalOutlets: number;
    withLocation: number;
    areas: string[];
    routes: string[];
    cities: string[];
    staff: Array<{ id: string; name: string; isActive: boolean }>;
  };
}

export interface OutletOption {
  id: string;
  name: string;
  outletCode: string;
  area: string;
  route: string;
  city: string;
  phone: string;
  color?: string;
  salesman: { id: string; name: string } | null;
}

export type StaffPermissionLevel = 'HIDDEN' | 'PRINT' | 'VIEW' | 'NEW' | 'DELETE';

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
  stockCount: 'Stock Count',
};

export const STAFF_PERMISSION_LEVELS: StaffPermissionLevel[] = ['HIDDEN', 'PRINT', 'VIEW', 'NEW', 'DELETE'];
export const STAFF_PERMISSION_LABELS: Record<StaffPermissionLevel, string> = {
  HIDDEN: 'Not Seen',
  PRINT: 'Only Print',
  VIEW: 'View',
  NEW: 'New (Add / Edit)',
  DELETE: 'Delete',
};
export type StaffPermissions = Record<StaffMenuKey, StaffPermissionLevel>;

export function emptyStaffPermissions(): StaffPermissions {
  const out = {} as StaffPermissions;
  for (const key of STAFF_MENU_KEYS) out[key] = 'HIDDEN';
  return out;
}

export function normalizeStaffPermissions(input: any): StaffPermissions {
  const out = emptyStaffPermissions();
  if (input && typeof input === 'object') {
    for (const key of STAFF_MENU_KEYS) {
      const v = String(input[key] || '').toUpperCase();
      if ((STAFF_PERMISSION_LEVELS as string[]).includes(v)) out[key] = v as StaffPermissionLevel;
    }
  }
  return out;
}

export interface StaffRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  designation: string;
  employeeCode: string;
  area: string;
  route: string;
  isActive: boolean;
  outletCount: number;
  loginId?: string;
  hasPassword?: boolean;
  portalEnabled?: boolean;
  permissions?: StaffPermissions;
  lastLoginAt?: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface TaskMasterRow {
  id: string;
  title: string;
  category: string;
  defaultPriority: string;
  description: string;
  defaultStaffId?: string | null;
  defaultStaff?: { id: string; name: string } | null;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ComplaintMasterRow {
  id: string;
  name: string;
  defaultPriority: string;
  description: string;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface DealOrderItem {
  id: string;
  productIndex?: number;
  name: string;
  company: string;
  category?: string;
  itemCode?: string;
  hsn?: string;
  quantity: number;
  freeQty?: number;
  discountPercent?: number | null;
  gstRate?: number | null;
  unitPrice: number | null;
  taxableValue?: number | null;
  gstAmount?: number | null;
  batchNo?: string;
  expiryDate?: string | null;
  lineTotal: number | null;
}

export interface QuotationTotals {
  subtotal: number;
  discountTotal: number;
  taxableTotal: number;
  gstTotal: number;
  grandTotal: number;
}

export interface DealRow {
  id: string;
  type: DealType;
  typeLabel: string;
  title: string;
  description: string;
  status: string;
  statusLabel: string;
  priority: string | null;
  amount: number | null;
  paidAmount: number | null;
  outstandingAmount: number | null;
  quantity: number | null;
  productName: string;
  batchNo: string;
  dueDate: string | null;
  expiryDate: string | null;
  orderId: string | null;
  outletId: string;
  billNo?: string;
  billDate?: string | null;
  remark?: string;
  billValue?: number | null;
  recd?: number | null;
  due?: number | null;
  deletedAt?: string | null;
  quoteNo?: string;
  validUntil?: string | null;
  items?: DealOrderItem[];
  totals?: QuotationTotals | null;
  highlightedBy?: string;
  highlightedAt?: string | null;
  outlet: {
    id: string;
    name: string;
    outletCode: string;
    area: string;
    route: string;
    city: string;
    phone: string;
    color?: string;
  } | null;
  assignedToId: string | null;
  assignedTo: { id: string; name: string } | null;
  order: {
    id: string;
    orderNo: string;
    status: string;
    statusLabel: string;
    subtotal: number | null;
    orderDate: string | null;
    items: DealOrderItem[];
    allowedNextStatuses: string[];
  } | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface DealSummary {
  total: number;
  byType: Record<string, number>;
  byStatus: Record<string, number>;
  outstandingAmount: number;
}

export interface DealListResponse {
  deals: DealRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: DealSummary;
}

export interface OutletImportField {
  key: string;
  label: string;
  required: boolean;
  hint: string;
}

export interface OutletImportPreview {
  fileName: string;
  format: 'xlsx' | 'csv';
  columns: string[];
  totalRows: number;
  previewRows: Array<{ rowNumber: number; values: Record<string, string> }>;
  mapping: Record<string, string | null>;
  fields: OutletImportField[];
}

export interface OutletImportResult {
  created: number;
  skipped: number;
  totalRows: number;
  errors: Array<{ row: number; reason: string }>;
  warnings: Array<{ row: number; reason: string }>;
  fileName: string;
  importedAt: string;
}

/** Friendly messages for browser Geolocation API failures. */
export function geoErrorMessage(err: any): string {
  const code = Number(err?.code);
  if (code === 1) {
    return 'Location permission was denied. Allow location access in your browser and try again, or enter the coordinates manually.';
  }
  if (code === 2) {
    return 'Your current location is unavailable right now. Move to an open area or enter the coordinates manually.';
  }
  if (code === 3) {
    return 'Getting your location took too long. Please try again or enter the coordinates manually.';
  }
  return err?.message || 'Could not read your current location. Please enter the coordinates manually.';
}

/** Human label for a deal type, with the "EXPIRE" spelling folded into "Expiry". */
export function dealTypeLabel(type: string): string {
  const key = String(type || '').toUpperCase();
  return (DEAL_TYPE_LABELS as Record<string, string>)[key] || key;
}
