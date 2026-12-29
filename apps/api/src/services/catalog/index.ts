/**
 * Public catalog (storefront) domain logic.
 *
 * Every product gets a stable index-based id inside the owning profile's
 * Product Master (`items` JSON), which powers the public catalog listing,
 * per-product pages and order placement. Orders are written to the profile
 * owner's account only — never to another user's panel.
 */
import { db } from '../../lib/db';
import {
  findPublicBusinessProfileRow,
  resolveProfileOwnerId,
  resolvePublicSlug,
  serializeBusinessProfile,
  type BusinessItem,
  type BusinessProfileData,
} from '../business-profile';
import {
  generateOrderNo,
  parsePriceValue,
  roundMoney,
  snapshotLineTotal,
  type OrderStatus,
} from '../orders';

export interface CatalogProduct {
  id: string;
  index: number;
  name: string;
  company: string;
  category: string;
  details: string;
  price: string;
  mrp: string;
  /** Numeric selling rate parsed from `price` (null when not numeric). */
  rate: number | null;
  /** Numeric MRP parsed from `mrp` (null when not numeric). */
  mrpValue: number | null;
  photos: string[];
  photoUrl: string;
  productUrl: string;
}

export interface CatalogFacet {
  value: string;
  count: number;
}

export interface PublicCatalogPayload {
  slug: string;
  business: {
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
  };
  catalog: {
    theme: string;
    heading: string;
    showTypeLinks: boolean;
    showPaymentLink: boolean;
    showProfileLink: boolean;
    acceptOrders: boolean;
  };
  products: CatalogProduct[];
  meta: {
    total: number;
    categories: CatalogFacet[];
    companies: CatalogFacet[];
    rateRange: { min: number | null; max: number | null };
  };
  payment: Record<string, string> | null;
  updatedAt: string | null;
}

export function toCatalogProduct(item: BusinessItem, index: number): CatalogProduct {
  const photos: string[] = [];
  if (Array.isArray(item.photos)) {
    for (const p of item.photos) {
      const s = String(p || '').trim();
      if (s && !photos.includes(s)) photos.push(s);
    }
  }
  const primary = String(item.photoUrl || '').trim();
  if (primary && !photos.includes(primary)) photos.unshift(primary);
  const rate = parsePriceValue(item.price);
  const mrpValue = parsePriceValue(item.mrp);
  return {
    id: String(index),
    index,
    name: String(item.name || '').trim(),
    company: String(item.company || '').trim(),
    category: String(item.category || '').trim(),
    details: String(item.details || '').trim(),
    price: String(item.price || '').trim(),
    mrp: String(item.mrp || '').trim(),
    rate,
    mrpValue,
    photos,
    photoUrl: photos[0] || '',
    productUrl: String(item.productUrl || '').trim(),
  };
}

export function catalogProductsFromProfile(profile: BusinessProfileData): CatalogProduct[] {
  return (profile.items || []).map((item, index) => toCatalogProduct(item, index));
}

function facetCounts(values: string[]): CatalogFacet[] {
  const map = new Map<string, number>();
  for (const raw of values) {
    const value = raw.trim();
    if (!value) continue;
    map.set(value, (map.get(value) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function buildPublicCatalog(
  profile: BusinessProfileData,
  slug: string,
  updatedAt: Date | string | null
): PublicCatalogPayload {
  const products = catalogProductsFromProfile(profile);
  const rates = products.map((p) => p.rate).filter((v): v is number => v !== null);
  const payment = profile.publicProfile.payment || {};
  const hasPayment = Object.values(payment).some((v) => String(v || '').trim().length > 0);
  const catalogSettings = profile.publicProfile.catalog;
  return {
    slug,
    business: {
      name: profile.businessName,
      type: profile.businessType,
      category: profile.businessCategory || '',
      about: profile.about || '',
      logoUrl: profile.logoUrl || '',
      profilePhotoUrl: profile.profilePhotoUrl || '',
      mobile: profile.mobile || '',
      email: profile.email || '',
      website: profile.website || '',
      address: profile.address || '',
      location: profile.location || '',
      whatsapp: [profile.ctaPhone, profile.mobile].find((v) => String(v || '').trim()) || '',
    },
    catalog: {
      theme: catalogSettings.theme,
      heading: catalogSettings.heading || '',
      showTypeLinks: catalogSettings.showTypeLinks,
      showPaymentLink: catalogSettings.showPaymentLink,
      showProfileLink: catalogSettings.showProfileLink,
      acceptOrders: catalogSettings.acceptOrders,
    },
    products,
    meta: {
      total: products.length,
      categories: facetCounts(products.map((p) => p.category)),
      companies: facetCounts(products.map((p) => p.company)),
      rateRange: {
        min: rates.length ? Math.min(...rates) : null,
        max: rates.length ? Math.max(...rates) : null,
      },
    },
    payment: catalogSettings.showPaymentLink && hasPayment ? { ...payment } : null,
    updatedAt: updatedAt ? new Date(updatedAt).toISOString() : null,
  };
}

export interface CatalogQuery {
  q?: string;
  category?: string;
  company?: string;
  minRate?: number | null;
  maxRate?: number | null;
  sort?: string;
}

/** Filter + sort catalog products (matches name, company, category and details). */
export function filterCatalogProducts(products: CatalogProduct[], query: CatalogQuery): CatalogProduct[] {
  const q = String(query.q || '').trim().toLowerCase();
  const category = String(query.category || '').trim().toLowerCase();
  const company = String(query.company || '').trim().toLowerCase();
  const minRate = typeof query.minRate === 'number' && Number.isFinite(query.minRate) ? query.minRate : null;
  const maxRate = typeof query.maxRate === 'number' && Number.isFinite(query.maxRate) ? query.maxRate : null;

  const filtered = products.filter((p) => {
    if (category && p.category.toLowerCase() !== category) return false;
    if (company && p.company.toLowerCase() !== company) return false;
    if (minRate !== null && (p.rate === null || p.rate < minRate)) return false;
    if (maxRate !== null && (p.rate === null || p.rate > maxRate)) return false;
    if (q) {
      const haystack = `${p.name} ${p.company} ${p.category} ${p.details}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const sort = String(query.sort || '').trim().toLowerCase();
  const sorted = [...filtered];
  if (sort === 'name' || sort === 'name-desc') {
    sorted.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'name-desc') sorted.reverse();
  } else if (sort === 'rate-asc') {
    sorted.sort((a, b) => (a.rate ?? Number.POSITIVE_INFINITY) - (b.rate ?? Number.POSITIVE_INFINITY));
  } else if (sort === 'rate-desc') {
    sorted.sort((a, b) => (b.rate ?? Number.NEGATIVE_INFINITY) - (a.rate ?? Number.NEGATIVE_INFINITY));
  } else if (sort === 'company') {
    sorted.sort((a, b) => a.company.localeCompare(b.company) || a.name.localeCompare(b.name));
  }
  return sorted;
}

/** Resolve a public slug to `{ row, profile, slug }` or null. */
export async function resolvePublicCatalogProfile(requestedSlug: unknown) {
  const slugKey = String(requestedSlug || '').trim().toLowerCase();
  if (!slugKey) return null;
  const row = await findPublicBusinessProfileRow(slugKey);
  if (!row) return null;
  const profile = serializeBusinessProfile(row);
  const slug = resolvePublicSlug(profile);
  return { row, profile, slug };
}

export interface CatalogOrderLineInput {
  productId: string;
  quantity: number;
}

export interface CatalogOrderInput {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  note?: string;
  items: CatalogOrderLineInput[];
}

export type PlaceOrderResult =
  | {
      ok: true;
      order: {
        id: string;
        orderNo: string;
        orderDate: string;
        status: OrderStatus;
        customerName: string;
        subtotal: number | null;
        totalItems: number;
        totalQuantity: number;
        items: Array<{
          productIndex: number;
          name: string;
          company: string;
          category: string;
          quantity: number;
          unitPrice: number | null;
          lineTotal: number | null;
        }>;
      };
    }
  | { ok: false; status: number; error: string };

function clean(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export async function placeCatalogOrder(
  requestedSlug: unknown,
  input: CatalogOrderInput
): Promise<PlaceOrderResult> {
  const resolved = await resolvePublicCatalogProfile(requestedSlug);
  if (!resolved) return { ok: false, status: 404, error: 'Catalog not found.' };
  const { row, profile, slug } = resolved;

  if (!profile.publicProfile.catalog.acceptOrders) {
    return { ok: false, status: 403, error: 'This catalog is not accepting orders right now.' };
  }
  if (!Array.isArray(profile.items) || profile.items.length === 0) {
    return { ok: false, status: 400, error: 'This catalog has no products to order yet.' };
  }

  const ownerId = await resolveProfileOwnerId(row);
  if (!ownerId) {
    return { ok: false, status: 503, error: 'Orders are not available for this catalog right now.' };
  }

  const products = catalogProductsFromProfile(profile);
  // Merge duplicate cart lines by product id while preserving cart order.
  const merged = new Map<string, number>();
  for (const line of input.items) {
    const id = String(line.productId ?? '').trim();
    const qty = Math.floor(Number(line.quantity));
    if (!id || !Number.isFinite(qty) || qty < 1 || qty > 999) {
      return { ok: false, status: 400, error: 'Each cart item needs a valid quantity between 1 and 999.' };
    }
    merged.set(id, Math.min(999, (merged.get(id) || 0) + qty));
  }
  if (merged.size === 0) {
    return { ok: false, status: 400, error: 'Add at least one product to your cart before placing the order.' };
  }
  if (merged.size > 50) {
    return { ok: false, status: 400, error: 'An order can contain at most 50 different products.' };
  }

  const snapshots: Array<{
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
  }> = [];

  for (const [id, quantity] of merged) {
    if (!/^\d+$/.test(id)) {
      return {
        ok: false,
        status: 400,
        error: 'One or more cart items are no longer available. Please refresh the catalog and try again.',
      };
    }
    const index = Number.parseInt(id, 10);
    const product = products[index];
    if (!product || !product.name) {
      return {
        ok: false,
        status: 400,
        error: 'One or more cart items are no longer available. Please refresh the catalog and try again.',
      };
    }
    const unitPrice = product.rate;
    snapshots.push({
      productIndex: index,
      name: product.name,
      company: product.company || null,
      category: product.category || null,
      details: product.details ? product.details.slice(0, 2000) : null,
      priceLabel: product.price || null,
      mrpLabel: product.mrp || null,
      unitPrice,
      quantity,
      lineTotal: snapshotLineTotal(unitPrice, quantity),
      photoUrl: product.photoUrl || null,
    });
  }

  const pricedLines = snapshots.filter((s) => s.lineTotal !== null);
  const subtotal = pricedLines.length
    ? roundMoney(pricedLines.reduce((sum, s) => sum + (s.lineTotal as number), 0))
    : null;
  const totalItems = snapshots.length;
  const totalQuantity = snapshots.reduce((sum, s) => sum + s.quantity, 0);
  const now = new Date();
  const orderNo = generateOrderNo(now);
  const customerName = clean(input.customerName, 120);
  const customerPhone = clean(input.customerPhone, 30);

  const orderDelegate: any = (db as any).order;
  if (!orderDelegate || typeof orderDelegate.create !== 'function') {
    return { ok: false, status: 503, error: 'Orders are temporarily unavailable. Please try again shortly.' };
  }

  const created = await orderDelegate.create({
    data: {
      orderNo,
      ownerId,
      profileId: row.id || null,
      profileSlug: slug,
      customerName,
      customerPhone,
      customerEmail: clean(input.customerEmail, 160) || null,
      customerAddress: clean(input.customerAddress, 500) || null,
      note: clean(input.note, 500) || null,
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
          remark: 'Order placed from catalog',
          by: 'customer',
        },
      ],
      items: { create: snapshots },
    },
    include: { items: { orderBy: { productIndex: 'asc' } } },
  });

  try {
    await db.auditLog.create({
      data: {
        userId: ownerId,
        action: 'order_placed',
        resourceType: 'order',
        resourceId: created.id,
        details: {
          orderNo,
          customerName,
          totalItems,
          totalQuantity,
          subtotal,
          profileSlug: slug,
        },
      },
    });
  } catch {
    // Audit logging must never fail a customer's order.
  }

  return {
    ok: true,
    order: {
      id: created.id,
      orderNo: created.orderNo || orderNo,
      orderDate: (created.orderDate ? new Date(created.orderDate) : now).toISOString(),
      status: 'PENDING',
      customerName,
      subtotal,
      totalItems,
      totalQuantity,
      items: snapshots.map((s) => ({
        productIndex: s.productIndex,
        name: s.name,
        company: s.company || '',
        category: s.category || '',
        quantity: s.quantity,
        unitPrice: s.unitPrice,
        lineTotal: s.lineTotal,
      })),
    },
  };
}
