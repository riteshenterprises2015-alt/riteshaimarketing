/**
 * Catalog order domain helpers: statuses/transitions, price parsing, order
 * number generation and snapshot formatting. Shared by the public catalog
 * routes (order placement) and the authenticated Orders module.
 */
import { randomBytes } from 'crypto';

export const ORDER_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'SALE'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  SALE: 'Converted to Sale',
};

const STATUS_ALIASES: Record<string, OrderStatus> = {
  PENDING: 'PENDING',
  NEW: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  ACCEPT: 'ACCEPTED',
  APPROVED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  REJECT: 'REJECTED',
  CANCELLED: 'CANCELLED',
  CANCELED: 'CANCELLED',
  CANCEL: 'CANCELLED',
  SALE: 'SALE',
  SOLD: 'SALE',
  CONVERTED: 'SALE',
  CONVERT_TO_SALE: 'SALE',
  CONVERTTOSALE: 'SALE',
};

/** Normalise a status input (accepts friendly aliases such as "convert_to_sale"). */
export function normalizeOrderStatus(value: unknown): OrderStatus | null {
  const key = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  if (STATUS_ALIASES[key]) return STATUS_ALIASES[key];
  return (ORDER_STATUSES as readonly string[]).includes(key) ? (key as OrderStatus) : null;
}

/** Statuses an order may move to from its current status. Empty = terminal. */
export function nextStatusesFor(current: string): OrderStatus[] {
  const status = normalizeOrderStatus(current);
  switch (status) {
    case 'PENDING':
      return ['ACCEPTED', 'REJECTED', 'CANCELLED', 'SALE'];
    case 'ACCEPTED':
      return ['SALE', 'REJECTED', 'CANCELLED'];
    default:
      // REJECTED, CANCELLED and SALE are final states.
      return [];
  }
}

export function canTransitionOrderStatus(from: string, to: string): boolean {
  const target = normalizeOrderStatus(to);
  if (!target) return false;
  return nextStatusesFor(from).includes(target);
}

export function orderStatusLabel(status: string): string {
  const normalized = normalizeOrderStatus(status);
  return normalized ? ORDER_STATUS_LABELS[normalized] : String(status || 'Pending');
}

/**
 * Extract a numeric amount from a free-text rate (e.g. "₹1,250.00", "1200/-",
 * "Rs. 999"). Returns null when no number is present.
 */
export function parsePriceValue(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;
  const text = String(raw ?? '')
    .replace(/,/g, '')
    .trim();
  if (!text) return null;
  const match = text.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number.parseFloat(match[0]);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** Round currency-like amounts to two decimals. */
export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Generate a readable, collision-resistant order number: ORD-YYYYMMDD-XXXXXX. */
export function generateOrderNo(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${y}${m}${d}-${suffix}`;
}

export interface OrderSnapshotInput {
  productIndex: number;
  name: string;
  company?: string | null;
  category?: string | null;
  details?: string | null;
  priceLabel?: string | null;
  mrpLabel?: string | null;
  unitPrice?: number | null;
  quantity: number;
  photoUrl?: string | null;
}

export function snapshotLineTotal(unitPrice: number | null | undefined, quantity: number): number | null {
  if (unitPrice === null || unitPrice === undefined) return null;
  if (!Number.isFinite(unitPrice)) return null;
  return roundMoney(unitPrice * quantity);
}

export function formatOrderItemsSummary(
  items: Array<{
    name: string;
    company?: string | null;
    quantity: number;
    unitPrice?: number | null;
    lineTotal?: number | null;
    priceLabel?: string | null;
  }>
): string {
  return items
    .map((item) => {
      const parts = [`${item.name}${item.company ? ` (${item.company})` : ''} x ${item.quantity}`];
      if (item.lineTotal !== null && item.lineTotal !== undefined) {
        parts.push(`= ${item.lineTotal}`);
      } else if (item.priceLabel) {
        parts.push(`@ ${item.priceLabel}`);
      }
      return parts.join(' ');
    })
    .join('; ');
}
