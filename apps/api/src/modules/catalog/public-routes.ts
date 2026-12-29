/**
 * Public catalog (ecommerce storefront) API — unauthenticated, read-only
 * catalog/product data plus order placement into the catalog owner's panel.
 *
 * GET  /api/public/catalog/:slug                     catalog + products (+ q/category/company/minRate/maxRate/sort)
 * GET  /api/public/catalog/:slug/products/:productId one product page data + related products
 * POST /api/public/catalog/:slug/orders              place an order (name + mobile + cart items)
 */
import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  buildPublicCatalog,
  filterCatalogProducts,
  placeCatalogOrder,
  resolvePublicCatalogProfile,
} from '../../services/catalog';
import { runDueIfNeeded } from '../../services/scheduled-publishing';

const router = Router();

// Storefront traffic is another cheap trigger for due scheduled posts: at most
// one lightweight due-check per warm instance every 30 seconds, and the runner
// itself only starts when a scheduled post is actually due.
let lastDueCheckAt = 0;
async function triggerDuePublishingFromStorefront(): Promise<void> {
  const now = Date.now();
  if (now - lastDueCheckAt < 30_000) return;
  lastDueCheckAt = now;
  try {
    await runDueIfNeeded('storefront');
  } catch {
    /* opportunistic helper; the cron and in-app triggers remain primary */
  }
}

const catalogOrderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many order attempts. Please wait a few minutes and try again.' },
});

const PublicOrderSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, 'Please enter your full name.')
    .max(120, 'Name is too long.'),
  customerPhone: z
    .string()
    .trim()
    .max(30, 'Mobile number is too long.')
    .refine((value) => {
      const digits = value.replace(/\D/g, '');
      return digits.length >= 7 && digits.length <= 15;
    }, 'Please enter a valid mobile number with 7 to 15 digits.'),
  customerEmail: z
    .string()
    .trim()
    .max(160)
    .optional()
    .default('')
    .refine((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Please enter a valid email address.'),
  customerAddress: z.string().trim().max(500).optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).refine((v) => v.length > 0, 'Invalid product.'),
        quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1.').max(999, 'Quantity is too large.'),
      })
    )
    .min(1, 'Your cart is empty.')
    .max(50, 'Too many different products in one order.'),
});

function parseOptionalNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

// ============================================================================
// GET /api/public/catalog/:slug — catalog listing with optional filters
// ============================================================================
router.get('/public/catalog/:slug', async (req: Request, res: Response) => {
  const resolved = await resolvePublicCatalogProfile(req.params.slug);
  if (!resolved) {
    return res.status(404).json({ error: 'Catalog not found.' });
  }
  const { row, profile, slug } = resolved;
  const payload = buildPublicCatalog(profile, slug, row.updatedAt || null);

  // Fire only when something is actually due (cheap throttled check). It runs
  // in the background so catalog response time is never held up by publishing.
  void triggerDuePublishingFromStorefront();

  const query = req.query as Record<string, unknown>;
  const hasFilters =
    ['q', 'category', 'company', 'minRate', 'maxRate', 'sort'].some((k) => {
      const v = query[k];
      return typeof v === 'string' && v.trim().length > 0;
    }) || parseOptionalNumber(query.minRate) !== null || parseOptionalNumber(query.maxRate) !== null;

  const products = hasFilters
    ? filterCatalogProducts(payload.products, {
        q: typeof query.q === 'string' ? query.q : '',
        category: typeof query.category === 'string' ? query.category : '',
        company: typeof query.company === 'string' ? query.company : '',
        minRate: parseOptionalNumber(query.minRate),
        maxRate: parseOptionalNumber(query.maxRate),
        sort: typeof query.sort === 'string' ? query.sort : '',
      })
    : payload.products;

  // Product ids in the catalog are positional (index in Product Master), so the
  // storefront payload must never be served stale after a catalog edit.
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ...payload,
    products,
    meta: { ...payload.meta, matched: products.length },
  });
});

// ============================================================================
// GET /api/public/catalog/:slug/products/:productId — product detail page data
// ============================================================================
router.get('/public/catalog/:slug/products/:productId', async (req: Request, res: Response) => {
  const resolved = await resolvePublicCatalogProfile(req.params.slug);
  if (!resolved) {
    return res.status(404).json({ error: 'Catalog not found.' });
  }
  const { row, profile, slug } = resolved;
  const payload = buildPublicCatalog(profile, slug, row.updatedAt || null);
  const productId = String(req.params.productId || '').trim();
  const product = /^\d+$/.test(productId)
    ? payload.products.find((p) => p.id === productId)
    : undefined;
  if (!product) {
    return res.status(404).json({ error: 'Product not found in this catalog.' });
  }

  const related = payload.products
    .filter((p) => p.id !== product.id)
    .map((p) => {
      let score = 0;
      if (product.category && p.category.toLowerCase() === product.category.toLowerCase()) score += 2;
      if (product.company && p.company.toLowerCase() === product.company.toLowerCase()) score += 1;
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name))
    .slice(0, 4)
    .map((x) => x.p);

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    slug,
    business: payload.business,
    catalog: payload.catalog,
    product,
    related,
    payment: payload.payment,
    meta: {
      total: payload.meta.total,
      categories: payload.meta.categories,
      companies: payload.meta.companies,
      rateRange: payload.meta.rateRange,
      // The requested product's index in the full Product Master (for cart add).
      productIndex: product.index,
    },
    updatedAt: payload.updatedAt,
  });
});

// ============================================================================
// POST /api/public/catalog/:slug/orders — place an order (name + mobile)
// ============================================================================
router.post('/public/catalog/:slug/orders', catalogOrderLimiter, async (req: Request, res: Response) => {
  const parsed = PublicOrderSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Please check the order details and try again.',
      details: parsed.error.issues,
    });
  }
  const result = await placeCatalogOrder(req.params.slug, {
    customerName: parsed.data.customerName,
    customerPhone: parsed.data.customerPhone,
    customerEmail: parsed.data.customerEmail || '',
    customerAddress: parsed.data.customerAddress || '',
    note: parsed.data.note || '',
    items: parsed.data.items,
  });
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  res.status(201).json({
    message: 'Order placed successfully. The seller will contact you on your mobile number.',
    order: result.order,
    orderNo: result.order.orderNo,
  });
});

export default router;
