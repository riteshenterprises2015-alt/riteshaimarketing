/**
 * Public catalog (storefront) client helpers: shared types, search/filter
 * logic (name, rate, category, company), price formatting and the cart store
 * persisted in localStorage per business slug.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

export interface CatalogProduct {
  id: string;
  index: number;
  name: string;
  company: string;
  category: string;
  details: string;
  price: string;
  mrp: string;
  rate: number | null;
  mrpValue: number | null;
  photos: string[];
  photoUrl: string;
  productUrl: string;
}

export interface CatalogFacet {
  value: string;
  count: number;
}

export interface CatalogBusinessInfo {
  name: string;
  type: string;
  category: string;
  about: string;
  logoUrl: string;
  profilePhotoUrl: string;
  mobile: string;
  email: string;
  website: string;
  address: string;
  location: string;
  whatsapp: string;
}

export interface CatalogSettings {
  theme: string;
  heading: string;
  showTypeLinks: boolean;
  showPaymentLink: boolean;
  showProfileLink: boolean;
  acceptOrders: boolean;
}

export interface CatalogPayment {
  upiId?: string;
  upiName?: string;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  ifsc?: string;
  branch?: string;
  googlePay?: string;
  phonePe?: string;
  paytm?: string;
  note?: string;
}

export interface PublicCatalogPayload {
  slug: string;
  business: CatalogBusinessInfo;
  catalog: CatalogSettings;
  products: CatalogProduct[];
  meta: {
    total: number;
    matched?: number;
    categories: CatalogFacet[];
    companies: CatalogFacet[];
    rateRange: { min: number | null; max: number | null };
  };
  payment: CatalogPayment | null;
  updatedAt: string | null;
}

export interface CatalogProductPagePayload {
  slug: string;
  business: CatalogBusinessInfo;
  catalog: CatalogSettings;
  product: CatalogProduct;
  related: CatalogProduct[];
  payment: CatalogPayment | null;
  meta: {
    total: number;
    categories: CatalogFacet[];
    companies: CatalogFacet[];
    rateRange: { min: number | null; max: number | null };
    productIndex: number;
  };
  updatedAt: string | null;
}

export type CatalogSort = 'relevance' | 'name' | 'rate-asc' | 'rate-desc' | 'company';

export interface CatalogFilter {
  q: string;
  category: string;
  company: string;
  minRate: string;
  maxRate: string;
  sort: CatalogSort;
}

export const EMPTY_CATALOG_FILTER: CatalogFilter = {
  q: '',
  category: '',
  company: '',
  minRate: '',
  maxRate: '',
  sort: 'relevance',
};

/** Extract the first number from a free-text rate (mirrors the API parser). */
export function parseRate(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;
  const text = String(raw ?? '').replace(/,/g, '').trim();
  if (!text) return null;
  const match = text.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number.parseFloat(match[0]);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function formatRate(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  const hasPaise = Math.abs(value % 1) > 0.0001;
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  })}`;
}

function parseBound(raw: string): number | null {
  const value = Number.parseFloat(String(raw ?? '').trim());
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** Instant client-side catalog search/filter: name, company, category, details and rate. */
export function filterCatalogProducts(products: CatalogProduct[], filter: CatalogFilter): CatalogProduct[] {
  const q = filter.q.trim().toLowerCase();
  const category = filter.category.trim().toLowerCase();
  const company = filter.company.trim().toLowerCase();
  const minRate = parseBound(filter.minRate);
  const maxRate = parseBound(filter.maxRate);

  const filtered = products.filter((p) => {
    if (category && p.category.trim().toLowerCase() !== category) return false;
    if (company && p.company.trim().toLowerCase() !== company) return false;
    if (minRate !== null && (p.rate === null || p.rate < minRate)) return false;
    if (maxRate !== null && (p.rate === null || p.rate > maxRate)) return false;
    if (q) {
      const haystack = [
        p.name,
        p.company,
        p.category,
        p.details,
        p.price,
        p.mrp,
        p.rate !== null ? String(p.rate) : '',
        p.rate !== null ? formatRate(p.rate).toLowerCase() : '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  switch (filter.sort) {
    case 'name':
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'rate-asc':
      sorted.sort((a, b) => (a.rate ?? Number.POSITIVE_INFINITY) - (b.rate ?? Number.POSITIVE_INFINITY));
      break;
    case 'rate-desc':
      sorted.sort((a, b) => (b.rate ?? Number.NEGATIVE_INFINITY) - (a.rate ?? Number.NEGATIVE_INFINITY));
      break;
    case 'company':
      sorted.sort((a, b) => a.company.localeCompare(b.company) || a.name.localeCompare(b.name));
      break;
    default:
      break;
  }
  return sorted;
}

// ---------------------------------------------------------------------------
// Cart (persisted per catalog slug)
// ---------------------------------------------------------------------------

export interface CartLine {
  productId: string;
  quantity: number;
}

export const CART_EVENT = 'riteshe-catalog-cart-updated';

export function cartStorageKey(slug: string): string {
  return `riteshe-catalog-cart:${slug}`;
}

function sanitizeLines(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, number>();
  for (const entry of raw) {
    const productId = String((entry as any)?.productId ?? '').trim();
    const qty = Math.floor(Number((entry as any)?.quantity));
    if (!/^\d+$/.test(productId) || !Number.isFinite(qty) || qty < 1) continue;
    merged.set(productId, Math.min(999, (merged.get(productId) || 0) + qty));
  }
  return Array.from(merged.entries()).map(([productId, quantity]) => ({ productId, quantity }));
}

export function readCart(slug: string): CartLine[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(cartStorageKey(slug));
    return raw ? sanitizeLines(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function writeCart(slug: string, lines: CartLine[]): CartLine[] {
  const clean = sanitizeLines(lines);
  if (typeof window === 'undefined') return clean;
  try {
    window.localStorage.setItem(cartStorageKey(slug), JSON.stringify(clean));
  } catch {
    /* storage can be unavailable in private mode — cart still works in memory */
  }
  window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { slug } }));
  return clean;
}

export function addToCart(slug: string, productId: string, quantity = 1): CartLine[] {
  const lines = readCart(slug);
  const qty = Math.max(1, Math.min(999, Math.floor(quantity) || 1));
  const existing = lines.find((l) => l.productId === productId);
  if (existing) {
    existing.quantity = Math.min(999, existing.quantity + qty);
  } else {
    lines.push({ productId, quantity: qty });
  }
  return writeCart(slug, lines);
}

export function setCartQuantity(slug: string, productId: string, quantity: number): CartLine[] {
  const lines = readCart(slug);
  const qty = Math.floor(quantity);
  const next = lines
    .map((l) => (l.productId === productId ? { ...l, quantity: Math.min(999, qty) } : l))
    .filter((l) => l.quantity >= 1);
  return writeCart(slug, next);
}

export function removeFromCart(slug: string, productId: string): CartLine[] {
  return writeCart(
    slug,
    readCart(slug).filter((l) => l.productId !== productId)
  );
}

export function clearCart(slug: string): CartLine[] {
  return writeCart(slug, []);
}

/** Total quantity in the cart for a catalog. */
export function cartQuantity(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity, 0);
}

/** Join cart lines with catalog products (drops lines whose product no longer exists). */
export function resolveCart(
  lines: CartLine[],
  products: CatalogProduct[]
): Array<{ product: CatalogProduct; quantity: number; lineTotal: number | null }> {
  const byId = new Map(products.map((p) => [p.id, p] as const));
  const out: Array<{ product: CatalogProduct; quantity: number; lineTotal: number | null }> = [];
  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) continue;
    out.push({
      product,
      quantity: line.quantity,
      lineTotal: product.rate !== null ? Math.round(product.rate * line.quantity * 100) / 100 : null,
    });
  }
  return out;
}

/** React hook: live cart lines for a catalog slug (syncs across tabs and components). */
export function useCatalogCart(slug: string) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setLines(readCart(slug));
      setReady(true);
    };
    sync();
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<{ slug?: string }>).detail;
      if (!detail?.slug || detail.slug === slug) sync();
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === cartStorageKey(slug)) sync();
    };
    window.addEventListener(CART_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CART_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [slug]);

  const add = useCallback((productId: string, quantity = 1) => setLines(addToCart(slug, productId, quantity)), [slug]);
  const setQuantity = useCallback(
    (productId: string, quantity: number) => setLines(setCartQuantity(slug, productId, quantity)),
    [slug]
  );
  const remove = useCallback((productId: string) => setLines(removeFromCart(slug, productId)), [slug]);
  const clear = useCallback(() => setLines(clearCart(slug)), [slug]);

  return { lines, ready, add, setQuantity, remove, clear, quantity: cartQuantity(lines) };
}
