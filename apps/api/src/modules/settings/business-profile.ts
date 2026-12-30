/**
 * Business Profile, Product Master + Business Assets API.
 *
 * Every signed-in user reads and edits ONLY their own business profile,
 * products and assets (per-user isolation). The business OWNER additionally
 * keeps access to the legacy unowned profile row.
 *
 * GET    /api/settings/business-profile             signed-in user (own profile)
 * PUT    /api/settings/business-profile             signed-in user (own profile upsert)
 * GET    /api/settings/business-profile/products    signed-in user (own Product Master list)
 * PUT    /api/settings/business-profile/products    signed-in user (own Product Master bulk save)
 * GET    /api/public/business-profile[/:slug]       public single-page business website data
 * POST   /api/settings/business-profile/assets      signed-in user multipart upload (logo/photo/item/gallery)
 * GET    /api/settings/business-profile/assets/:id  public byte stream for <img src> (random UUID)
 * DELETE /api/settings/business-profile/assets/:id  owner of the asset (or OWNER for legacy rows)
 */
import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { db } from '../../lib/db';
import { env } from '../../config';
import { buildXlsx, type XlsxCell } from '../../lib/xlsx';
import { parseSheetBuffer, SheetReadError } from '../../lib/sheet-reader';
import {
  PRODUCT_IMPORT_FIELDS,
  parseImportNumber,
  suggestProductMapping,
} from '../../services/deals';
import {
  findPublicBusinessProfileRow,
  getBusinessProfile,
  normalizeBusinessLayout,
  parsePublicProfile,
  resolvePublicSlug,
  serializeBusinessProfile,
  slugifyBusinessName,
  type BusinessItem,
  type BusinessProfileData,
} from '../../services/business-profile';

const router = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ASSET_KINDS = ['logo', 'profile_photo', 'item', 'photo'] as const;

const ALLOWED_ASSET_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(1, env.UPLOAD_MAX_MB) * 1024 * 1024, files: 1 },
});

const trimmed = (max: number) => z.string().trim().max(max).optional().default('');

const PublicSocialSchema = z
  .object({
    facebook: trimmed(500),
    instagram: trimmed(500),
    youtube: trimmed(500),
    linkedin: trimmed(500),
    twitter: trimmed(500),
    website: trimmed(500),
  })
  .optional()
  .default({
    facebook: '',
    instagram: '',
    youtube: '',
    linkedin: '',
    twitter: '',
    website: '',
  });

const PublicPaymentSchema = z
  .object({
    upiId: trimmed(120),
    upiName: trimmed(120),
    bankName: trimmed(160),
    accountHolder: trimmed(160),
    accountNumber: trimmed(60),
    ifsc: trimmed(30),
    branch: trimmed(160),
    googlePay: trimmed(120),
    phonePe: trimmed(120),
    paytm: trimmed(120),
    note: trimmed(500),
  })
  .optional()
  .default({
    upiId: '',
    upiName: '',
    bankName: '',
    accountHolder: '',
    accountNumber: '',
    ifsc: '',
    branch: '',
    googlePay: '',
    phonePe: '',
    paytm: '',
    note: '',
  });

const PublicLicensesSchema = z
  .object({
    gstin: trimmed(40),
    pan: trimmed(20),
    fssai: trimmed(60),
    foodLicense: trimmed(120),
    drugLicense: trimmed(120),
    tradeLicense: trimmed(120),
    msme: trimmed(120),
    shopEstablishment: trimmed(120),
    otherLicenses: z
      .array(
        z.object({
          name: trimmed(120),
          number: trimmed(120),
        })
      )
      .max(20)
      .optional()
      .default([]),
  })
  .optional()
  .default({
    gstin: '',
    pan: '',
    fssai: '',
    foodLicense: '',
    drugLicense: '',
    tradeLicense: '',
    msme: '',
    shopEstablishment: '',
    otherLicenses: [],
  });

const PublicTestimonialSchema = z.object({
  name: trimmed(120),
  role: trimmed(160),
  text: trimmed(1500),
  rating: z.number().min(0).max(5).optional().default(0),
  photoUrl: trimmed(1000),
});

const PublicCatalogSchema = z
  .object({
    theme: trimmed(80),
    heading: trimmed(120),
    showTypeLinks: z.boolean().optional().default(true),
    showPaymentLink: z.boolean().optional().default(true),
    showProfileLink: z.boolean().optional().default(true),
    acceptOrders: z.boolean().optional().default(true),
  })
  .optional();

const PublicProfileSchema = z
  .object({
    slug: trimmed(80),
    theme: trimmed(80),
    layout: trimmed(40),
    catalog: PublicCatalogSchema,
    tagline: trimmed(300),
    whatsapp: trimmed(60),
    whatsappLink: trimmed(500),
    hours: trimmed(200),
    mapUrl: trimmed(1000),
    social: PublicSocialSchema,
    payment: PublicPaymentSchema,
    licenses: PublicLicensesSchema,
    testimonials: z.array(PublicTestimonialSchema).max(30).optional().default([]),
  })
  .optional();

const EXTRA_PRODUCT_KEYS = [
  'itemCode',
  'barcode',
  'partNo',
  'group',
  'rackNo',
  'wholeRate',
  'purchaseRate',
  'hsn',
  'gst',
  'unit1',
  'unit2',
  'stock',
  'remark',
] as const;

const ProductItemSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required.').max(200),
  company: trimmed(160),
  category: trimmed(120),
  details: trimmed(2000),
  price: trimmed(200),
  mrp: trimmed(200),
  photoUrl: trimmed(1000),
  photos: z.array(z.string().trim().min(1).max(1000)).max(12).optional().default([]),
  productUrl: trimmed(1000),
  itemCode: trimmed(120),
  barcode: trimmed(120),
  partNo: trimmed(120),
  group: trimmed(120),
  rackNo: trimmed(80),
  wholeRate: trimmed(120),
  purchaseRate: trimmed(120),
  hsn: trimmed(40),
  gst: trimmed(40),
  unit1: trimmed(60),
  unit2: trimmed(60),
  stock: trimmed(60),
  remark: trimmed(1000),
});

/** Normalize a product's photos so photoUrl always mirrors the primary (first) photo. */
function normalizeProductItem(item: z.infer<typeof ProductItemSchema>) {
  const providedPhotos = Array.from(
    new Set(item.photos.map((p) => p.trim()).filter(Boolean))
  ).slice(0, 12);
  const photoUrl = item.photoUrl || providedPhotos[0] || '';
  // Legacy single-photo payloads (photoUrl only) keep their exact stored shape;
  // the `photos` array is only persisted when it adds extra/gallery photos.
  const keepPhotos =
    providedPhotos.length > 1 || (providedPhotos.length === 1 && providedPhotos[0] !== photoUrl);
  return {
    name: item.name,
    ...(item.company ? { company: item.company } : {}),
    ...(item.category ? { category: item.category } : {}),
    ...(item.details ? { details: item.details } : {}),
    ...(item.price ? { price: item.price } : {}),
    ...(item.mrp ? { mrp: item.mrp } : {}),
    ...(photoUrl ? { photoUrl } : {}),
    ...(keepPhotos ? { photos: providedPhotos } : {}),
    ...(item.productUrl ? { productUrl: item.productUrl } : {}),
    ...Object.fromEntries(
      EXTRA_PRODUCT_KEYS.map((key) => [key, String((item as any)[key] ?? '').trim()]).filter(([, v]) => !!v)
    ),
  };
}

const ProductItemsSchema = z.array(ProductItemSchema).max(5000);

const BusinessProfileSchema = z.object({
  businessName: z.string().trim().min(1, 'Business name is required.').max(200),
  businessType: trimmed(200),
  businessCategory: trimmed(200),
  address: trimmed(500),
  mobile: trimmed(60),
  email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .default('')
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.'),
  website: trimmed(500),
  brandVoice: trimmed(500),
  ctaText: trimmed(300),
  ctaPhone: trimmed(60),
  ctaWebsite: trimmed(500),
  logoUrl: trimmed(1000),
  profilePhotoUrl: trimmed(1000),
  about: trimmed(5000),
  businessSegments: z.array(z.string().trim().min(1).max(80)).max(50).optional().default([]),
  topics: z.array(z.string().trim().min(1).max(200)).max(150).optional().default([]),
  faqs: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(500),
        answer: z.string().trim().min(1).max(5000),
      })
    )
    .max(150)
    .optional()
    .default([]),
  // Items are managed from the dedicated Product Master tab. Kept optional here
  // so older clients that still send `items` keep working, while a save that
  // omits `items` (Business Profile form) never wipes the Product Master.
  items: ProductItemsSchema.optional(),
  photos: z.array(z.string().trim().min(1).max(1000)).max(100).optional().default([]),
  publicProfile: PublicProfileSchema,
});

function normalizePublicProfileInput(input: z.infer<typeof PublicProfileSchema>) {
  if (!input) return undefined;
  const parsed = parsePublicProfile(input);
  // Keep the owner-defined slug URL-safe; empty means auto-derive from business name.
  parsed.slug = slugifyBusinessName(parsed.slug);
  if (parsed.theme) parsed.theme = parsed.theme.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 80) || 'royal-indigo';
  parsed.layout = normalizeBusinessLayout(parsed.layout);
  parsed.catalog = {
    ...parsed.catalog,
    theme: (parsed.catalog.theme || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 80) || 'classic-bazaar',
  };
  return parsed;
}

/** Summarize what changed in the Product Master so the activity log is meaningful. */
function diffProductItems(previous: BusinessItem[], next: BusinessItem[]) {
  const key = (item: BusinessItem) => item.name.trim().toLowerCase();
  const prevMap = new Map(previous.map((item) => [key(item), item]));
  const nextMap = new Map(next.map((item) => [key(item), item]));
  const added: string[] = [];
  const updated: string[] = [];
  const removed: string[] = [];
  for (const [k, item] of nextMap) {
    const before = prevMap.get(k);
    if (!before) added.push(item.name);
    else if (JSON.stringify(before) !== JSON.stringify(item)) updated.push(item.name);
  }
  for (const [k, item] of prevMap) {
    if (!nextMap.has(k)) removed.push(item.name);
  }
  return { added, updated, removed };
}

/** Public-safe projection of the business profile (never exposes internal notes or secrets). */
function toPublicBusinessPayload(profile: BusinessProfileData, slug: string) {
  return {
    slug,
    businessName: profile.businessName,
    businessType: profile.businessType,
    businessCategory: profile.businessCategory,
    about: profile.about,
    address: profile.address,
    location: profile.location,
    mobile: profile.mobile,
    email: profile.email,
    website: profile.website,
    ctaText: profile.ctaText,
    ctaPhone: profile.ctaPhone,
    ctaWebsite: profile.ctaWebsite,
    logoUrl: profile.logoUrl,
    profilePhotoUrl: profile.profilePhotoUrl,
    photos: profile.photos,
    items: profile.items,
    faqs: profile.faqs,
    businessSegments: profile.businessSegments,
    topics: profile.topics,
    publicProfile: profile.publicProfile,
  };
}

/**
 * Find the profile row a signed-in user is allowed to edit: always their own
 * row; the business OWNER may also edit the legacy (unowned) row.
 */
async function findOwnedProfile(user: { id: string; role: string }) {
  const own = await db.businessProfile.findFirst({
    where: { userId: user.id },
    orderBy: { updatedAt: 'desc' },
  });
  if (own) return own;
  if (String(user.role || '').toUpperCase() === 'OWNER') {
    return db.businessProfile.findFirst({
      where: { userId: null },
      orderBy: { updatedAt: 'desc' },
    });
  }
  return null;
}

// ============================================================================
// GET /api/settings/business-profile — any authenticated user (own profile)
// ============================================================================
router.get(
  '/settings/business-profile',
  authenticate,
  async (req: Request, res: Response) => {
    const user = (req as AuthenticatedRequest).user!;
    const loaded = await getBusinessProfile(user.id, user.role);
    res.json({
      profile: loaded.profile,
      saved: loaded.saved,
      updatedAt: loaded.updatedAt,
      publicSlug: resolvePublicSlug(loaded.profile),
    });
  }
);

// ============================================================================
// PUT /api/settings/business-profile — save the signed-in user's own profile
// ============================================================================
router.put(
  '/settings/business-profile',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const parsed = BusinessProfileSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid business profile details',
        details: parsed.error.issues,
      });
    }
    const input = parsed.data;

    const existing = await findOwnedProfile(user);
    let publicProfile = normalizePublicProfileInput(input.publicProfile);

    // Public slugs must stay unique across users so nobody can overwrite another
    // user's public business page. On collision, suffix -2, -3, ... automatically.
    try {
      const otherRows = await db.businessProfile.findMany({
        where: existing ? { id: { not: existing.id } } : {},
        select: { id: true, businessName: true, publicProfile: true, userId: true },
      });
      const candidateProfile = publicProfile ?? parsePublicProfile(existing?.publicProfile);
      const baseSlug = resolvePublicSlug({
        businessName: input.businessName,
        publicProfile: candidateProfile,
      });
      const otherSlugs = new Set(
        otherRows.map((r) => resolvePublicSlug(serializeBusinessProfile(r)))
      );
      if (otherSlugs.has(baseSlug)) {
        let uniqueSlug = baseSlug;
        let n = 2;
        while (otherSlugs.has(uniqueSlug)) uniqueSlug = `${baseSlug}-${n++}`;
        publicProfile = { ...candidateProfile, slug: uniqueSlug };
      }
    } catch {
      // Slug uniqueness check is best-effort (DB/mocks without findMany).
    }

    const items =
      input.items !== undefined
        ? input.items.map((item) => normalizeProductItem(item))
        : existing && Array.isArray(existing.items)
          ? existing.items
          : [];

    const data: any = {
      businessName: input.businessName,
      businessType: input.businessType || input.businessCategory || 'Business',
      businessCategory: input.businessCategory || null,
      location: input.address || existing?.location || 'India',
      address: input.address || null,
      mobile: input.mobile || null,
      email: input.email || null,
      website: input.website || null,
      brandVoice: input.brandVoice || null,
      ctaText: input.ctaText || null,
      ctaPhone: input.ctaPhone || null,
      ctaWebsite: input.ctaWebsite || null,
      logoUrl: input.logoUrl || null,
      profilePhotoUrl: input.profilePhotoUrl || null,
      about: input.about || null,
      businessSegments: input.businessSegments,
      topics: input.topics,
      faqs: input.faqs,
      items,
      photos: input.photos,
    };
    if (publicProfile !== undefined) data.publicProfile = publicProfile;

    const saved = existing
      ? await db.businessProfile.update({ where: { id: existing.id }, data })
      : await db.businessProfile.create({ data: { ...data, userId: user.id } });

    const normalizedSaved = serializeBusinessProfile(saved);

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'business_profile_updated',
        resourceType: 'business_profile',
        resourceId: saved.id,
        details: {
          businessName: input.businessName,
          hasLogo: !!input.logoUrl,
          hasProfilePhoto: !!input.profilePhotoUrl,
          segments: input.businessSegments.length,
          topics: input.topics.length,
          faqs: input.faqs.length,
          items: items.length,
          photos: input.photos.length,
          publicProfileUpdated: publicProfile !== undefined,
        },
      },
    });

    res.json({
      message:
        'Business profile saved. The AI Generator now uses these details, segments, topics and FAQs automatically.',
      profile: normalizedSaved,
      saved: true,
      updatedAt: saved.updatedAt ? new Date(saved.updatedAt).toISOString() : new Date().toISOString(),
      publicSlug: resolvePublicSlug(normalizedSaved),
    });
  }
);

// ============================================================================
// Product Master — dedicated list/save endpoints for BusinessProfile.items
// ============================================================================
router.get(
  '/settings/business-profile/products',
  authenticate,
  async (req: Request, res: Response) => {
    const user = (req as AuthenticatedRequest).user!;
    const loaded = await getBusinessProfile(user.id, user.role);
    res.json({
      items: loaded.profile.items,
      saved: loaded.saved,
      updatedAt: loaded.updatedAt,
    });
  }
);

router.put(
  '/settings/business-profile/products',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const parsed = z.object({ items: ProductItemsSchema }).safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid product details',
        details: parsed.error.issues,
      });
    }
    const items = parsed.data.items.map((item) => normalizeProductItem(item));

    const existing = await findOwnedProfile(user);
    const previousItems: BusinessItem[] =
      existing && Array.isArray(existing.items) ? (existing.items as unknown as BusinessItem[]) : [];
    const saved = existing
      ? await db.businessProfile.update({ where: { id: existing.id }, data: { items } })
      : await db.businessProfile.create({
          data: {
            businessName: 'My Business',
            businessType: 'Business',
            location: 'India',
            items,
            userId: user.id,
          },
        });

    const changes = diffProductItems(previousItems, items);
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'product_master_updated',
        resourceType: 'business_profile',
        resourceId: saved.id,
        details: { items: items.length, ...changes },
      },
    });

    res.json({
      message: 'Product Master saved.',
      items: serializeBusinessProfile(saved).items,
      saved: true,
      updatedAt: saved.updatedAt ? new Date(saved.updatedAt).toISOString() : new Date().toISOString(),
    });
  }
);

// ============================================================================
// Public business page data — unauthenticated, read-only safe projection
// ============================================================================
// ============================================================================
// Product Master — bulk import (Excel/CSV + column mapping), bulk correction
// and bulk delete. All endpoints stay strictly per-user.
// ============================================================================

const PRODUCT_IMPORT_MAX_MB = 8;
const productUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PRODUCT_IMPORT_MAX_MB * 1024 * 1024, files: 1 },
});

function productImportHeaders(): string[] {
  return PRODUCT_IMPORT_FIELDS.map((f) => f.label);
}

function sheetToProductRows(rows: string[][]): { headerIndex: number; columns: string[]; dataRows: string[][] } {
  let headerIndex = 0;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const cells = (rows[i] || []).map((c) => String(c ?? '').trim());
    const mapping = suggestProductMapping(cells);
    const hits = Object.values(mapping).filter(Boolean).length;
    if (hits >= 2 && mapping.name) {
      headerIndex = i;
      return { headerIndex, columns: cells, dataRows: rows.slice(i + 1) };
    }
  }
  return {
    headerIndex,
    columns: (rows[headerIndex] || []).map((c) => String(c ?? '').trim()),
    dataRows: rows.slice(headerIndex + 1),
  };
}

function productFieldValue(key: string, raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (['mrp', 'rate', 'price', 'wholeRate', 'purchaseRate'].includes(key)) {
    const n = parseImportNumber(text);
    return n === null ? text.slice(0, 120) : String(n);
  }
  if (key === 'gst') {
    const n = parseImportNumber(text);
    return n === null ? text.slice(0, 40) : String(n);
  }
  if (key === 'stock') {
    const n = parseImportNumber(text);
    return n === null ? text.slice(0, 60) : String(n);
  }
  const max = key === 'remark' ? 1000 : key === 'name' ? 200 : 160;
  return text.slice(0, max);
}

function itemFromImportMapping(row: string[], columns: string[], mapping: Record<string, string | null>): Partial<Record<string, string>> {
  const colIndex = new Map<string, number>();
  columns.forEach((c, i) => colIndex.set(String(c), i));
  const out: Record<string, string> = {};
  for (const field of PRODUCT_IMPORT_FIELDS) {
    const col = mapping[field.key];
    if (!col) continue;
    const idx = colIndex.get(col);
    if (idx === undefined) continue;
    let value = productFieldValue(field.key, row[idx]);
    if (field.key === 'company' && value && !mapping.gst) {
      // "BULK ITEM" style sheets keep SGST in a separate column: fall back to
      // IGST / SGST when no direct GST column is mapped.
      const gstCol = columns.findIndex((c) => /^(gst|igst|sgst)$/i.test(String(c).trim()));
      if (gstCol >= 0) {
        const gstN = parseImportNumber(row[gstCol]);
        if (gstN !== null) value = value;
      }
    }
    if (field.key === 'price' || field.key === 'rate') out.price = value;
    else if (field.key === 'gst') out.gst = value;
    else out[field.key] = value;
  }
  // Fallback GST from IGST/SGST columns when no GST column mapped.
  if (mapping.gst === null || mapping.gst === undefined) {
    const gstCol = columns.findIndex((c) => /^(igst|gst|sgst|tax)$/i.test(String(c).trim()));
    if (gstCol >= 0 && !out.gst) {
      const gstN = parseImportNumber(row[gstCol]);
      if (gstN !== null && gstN > 0) out.gst = String(gstN);
    }
  }
  return out;
}

async function loadOwnProductItems(user: { id: string; role: string }): Promise<{ existing: any; items: BusinessItem[] }> {
  const existing = await findOwnedProfile(user);
  const raw = existing && Array.isArray((existing as any).items) ? ((existing as any).items as any[]) : [];
  const items = raw.filter((x) => x && typeof x === 'object' && String(x.name || '').trim());
  return { existing, items };
}

async function persistProductItems(user: { id: string }, existing: any, items: BusinessItem[]) {
  if (existing) {
    return db.businessProfile.update({ where: { id: existing.id }, data: { items: items as any } });
  }
  return db.businessProfile.create({
    data: {
      businessName: 'My Business',
      businessType: 'Business',
      location: 'India',
      items: items as any,
      userId: user.id,
    },
  });
}

// GET /api/settings/business-profile/products/import/template
router.get('/settings/business-profile/products/import/template', authenticate, async (_req, res) => {
  const headers = productImportHeaders();
  const sample = [
    '20W LED PANEL LIGHT',
    'AGARO',
    'AG-1021',
    '8901234567890',
    'PNL-20',
    'Lighting',
    'R-04',
    'LED Panel',
    '450',
    '320',
    '300',
    '245',
    '85393110',
    '18',
    'PCS',
    'BOX',
    '25',
    'Demo row — replace with your items',
  ];
  const rows: XlsxCell[][] = [headers as XlsxCell[], sample as XlsxCell[]];
  const buffer = buildXlsx(rows, { name: 'Bulk Items' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="product-master-bulk-items.xlsx"');
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

// POST /api/settings/business-profile/products/import/preview
router.post(
  '/settings/business-profile/products/import/preview',
  authenticate,
  (req, res) => {
    productUpload.single('file')(req as any, res as any, async (err: any) => {
      if (err) {
        return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message || 'Upload failed.' });
      }
      const file = (req as any).file as Express.Multer.File | undefined;
      if (!file) return res.status(400).json({ error: 'Attach an .xlsx or .csv file in the "file" field.' });
      try {
        const parsed = await parseSheetBuffer(file.buffer, file.originalname || 'products.xlsx');
        const table = sheetToProductRows(parsed.rows || []);
        if (!table.columns.length) return res.status(400).json({ error: 'The sheet has no readable header row.' });
        const mapping = suggestProductMapping(table.columns);
        const rows = table.dataRows
          .filter((r) => (r || []).some((c) => String(c ?? '').trim() !== ''))
          .map((r) => table.columns.reduce((acc, col, i) => ({ ...acc, [col || `Column ${i + 1}`]: String(r[i] ?? '').trim() }), {} as Record<string, string>));
        res.json({
          columns: table.columns.map((c, i) => c || `Column ${i + 1}`),
          mapping,
          fields: PRODUCT_IMPORT_FIELDS,
          sampleRows: rows.slice(0, 10),
          totalRows: rows.length,
          headerRow: table.headerIndex + 1,
        });
      } catch (e: any) {
        if (e instanceof SheetReadError) return res.status(400).json({ error: e.message });
        res.status(400).json({ error: e?.message || 'Could not read the uploaded file.' });
      }
    });
  }
);

// POST /api/settings/business-profile/products/import
router.post(
  '/settings/business-profile/products/import',
  authenticate,
  (req, res) => {
    productUpload.single('file')(req as any, res as any, async (err: any) => {
      if (err) {
        return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message || 'Upload failed.' });
      }
      const user = (req as any).user as { id: string; role: string };
      const file = (req as any).file as Express.Multer.File | undefined;
      if (!file) return res.status(400).json({ error: 'Attach an .xlsx or .csv file in the "file" field.' });
      let mappingInput: Record<string, string | null> | null = null;
      try {
        const raw = (req.body as any)?.mapping;
        if (raw) mappingInput = typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        return res.status(400).json({ error: 'Column mapping is not valid JSON.' });
      }
      try {
        const parsed = await parseSheetBuffer(file.buffer, file.originalname || 'products.xlsx');
        const table = sheetToProductRows(parsed.rows || []);
        const columns = table.columns.map((c, i) => c || `Column ${i + 1}`);
        const mapping = mappingInput
          ? Object.fromEntries(
              PRODUCT_IMPORT_FIELDS.map((f) => [f.key, mappingInput![f.key] && columns.includes(String(mappingInput![f.key])) ? String(mappingInput![f.key]) : null])
            )
          : suggestProductMapping(columns);
        if (!mapping.name) return res.status(400).json({ error: 'Map the "Item Name" column before importing.' });
        const { existing, items } = await loadOwnProductItems(user);
        const next = items.map((it) => ({ ...it })) as BusinessItem[];
        let created = 0;
        let updated = 0;
        let skipped = 0;
        const errors: string[] = [];
        const findMatch = (incoming: Record<string, string>): number => {
          const code = String(incoming.itemCode || '').trim().toLowerCase();
          const barcode = String(incoming.barcode || '').trim().toLowerCase();
          const name = String(incoming.name || '').trim().toLowerCase();
          const company = String(incoming.company || '').trim().toLowerCase();
          for (let i = 0; i < next.length; i++) {
            const it: any = next[i];
            if (code && String(it.itemCode || '').trim().toLowerCase() === code) return i;
          }
          for (let i = 0; i < next.length; i++) {
            const it: any = next[i];
            if (barcode && String(it.barcode || '').trim().toLowerCase() === barcode) return i;
          }
          if (name) {
            for (let i = 0; i < next.length; i++) {
              const it: any = next[i];
              if (String(it.name || '').trim().toLowerCase() === name && (!company || String(it.company || '').trim().toLowerCase() === company)) return i;
            }
          }
          return -1;
        };
        table.dataRows.forEach((row, idx) => {
          if (!(row || []).some((c) => String(c ?? '').trim() !== '')) return;
          const incoming = itemFromImportMapping(row, columns, mapping as any) as Record<string, string>;
          const name = String(incoming.name || '').trim().slice(0, 200);
          if (!name) {
            skipped++;
            if (errors.length < 20) errors.push(`Row ${table.headerIndex + 2 + idx}: Item Name is missing.`);
            return;
          }
          const matchIdx = findMatch(incoming);
          if (matchIdx >= 0) {
            const merged: any = { ...next[matchIdx] };
            for (const [k, v] of Object.entries(incoming)) {
              if (k === 'name') continue;
              if (v !== '' && v !== undefined && v !== null) {
                if (k === 'price' && merged.price && String(merged.price) !== String(v) && !incoming.price) continue;
                merged[k] = v;
              }
            }
            if (incoming.price) merged.price = incoming.price;
            if (incoming.mrp) merged.mrp = incoming.mrp;
            next[matchIdx] = merged;
            updated++;
          } else {
            const fresh: any = { name };
            for (const [k, v] of Object.entries(incoming)) {
              if (k === 'name' || v === '') continue;
              fresh[k] = v;
            }
            next.push(fresh);
            created++;
          }
        });
        if (next.length > 5000) {
          return res.status(400).json({ error: `Product Master can hold at most 5,000 items; this import would create ${next.length}.` });
        }
        const saved = await persistProductItems(user, existing, next);
        await db.auditLog.create({
          data: {
            userId: user.id,
            action: 'product_master_bulk_imported',
            resourceType: 'business_profile',
            resourceId: (saved as any).id,
            details: { fileName: file.originalname || null, created, updated, skipped, total: next.length },
          },
        }).catch(() => undefined);
        res.json({
          message: `Import complete: ${created} new item(s), ${updated} updated, ${skipped} skipped.`,
          created,
          updated,
          skipped,
          errors,
          items: next,
          total: next.length,
        });
      } catch (e: any) {
        if (e instanceof SheetReadError) return res.status(400).json({ error: e.message });
        res.status(400).json({ error: e?.message || 'Could not import the uploaded file.' });
      }
    });
  }
);

// POST /api/settings/business-profile/products/bulk-update — bulk correction
router.post(
  '/settings/business-profile/products/bulk-update',
  authenticate,
  async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as any;
    const indices: number[] = Array.isArray(body.indices)
      ? Array.from(new Set(body.indices.map((n: any) => Number(n)).filter((n: any) => Number.isInteger(n) && n >= 0)))
      : [];
    const patch = body.patch && typeof body.patch === 'object' ? body.patch : {};
    if (indices.length === 0) return res.status(400).json({ error: 'Select at least one item to update.' });
    const allowed = new Set<string>(['name', 'company', 'category', 'details', 'price', 'mrp', 'productUrl', 'itemCode', 'barcode', 'partNo', 'group', 'rackNo', 'wholeRate', 'purchaseRate', 'hsn', 'gst', 'unit1', 'unit2', 'stock', 'remark']);
    const cleanPatch: Record<string, string> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (!allowed.has(k)) continue;
      const value = String(v ?? '').trim();
      if (k === 'name' && !value) return res.status(400).json({ error: 'Item name cannot be empty.' });
      cleanPatch[k] = value.slice(0, k === 'details' || k === 'remark' ? 1000 : 200);
    }
    if (Object.keys(cleanPatch).length === 0) return res.status(400).json({ error: 'No fields to update were provided.' });
    const { existing, items } = await loadOwnProductItems(user);
    const next = items.map((it) => ({ ...it })) as any[];
    let updated = 0;
    for (const idx of indices) {
      if (idx < 0 || idx >= next.length) continue;
      for (const [k, v] of Object.entries(cleanPatch)) {
        if (v === '' && k !== 'name') delete next[idx][k];
        else next[idx][k] = v;
      }
      updated++;
    }
    if (updated === 0) return res.status(400).json({ error: 'None of the selected items exist in Product Master.' });
    const saved = await persistProductItems(user, existing, next);
    await db.auditLog.create({
      data: {
        userId: user.id,
        action: 'product_master_bulk_updated',
        resourceType: 'business_profile',
        resourceId: (saved as any).id,
        details: { updated, fields: Object.keys(cleanPatch) },
      },
    }).catch(() => undefined);
    res.json({ message: `${updated} item(s) updated.`, updated, items: serializeBusinessProfile(saved).items });
  }
);

// POST /api/settings/business-profile/products/bulk-delete
router.post(
  '/settings/business-profile/products/bulk-delete',
  authenticate,
  async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as any;
    const indices: number[] = Array.isArray(body.indices)
      ? Array.from(new Set(body.indices.map((n: any) => Number(n)).filter((n: any) => Number.isInteger(n) && n >= 0)))
      : [];
    if (indices.length === 0) return res.status(400).json({ error: 'Select at least one item to delete.' });
    const { existing, items } = await loadOwnProductItems(user);
    const drop = new Set(indices);
    const next = items.filter((_, i) => !drop.has(i));
    if (next.length === items.length) return res.status(400).json({ error: 'None of the selected items exist in Product Master.' });
    const saved = await persistProductItems(user, existing, next);
    await db.auditLog.create({
      data: {
        userId: user.id,
        action: 'product_master_bulk_deleted',
        resourceType: 'business_profile',
        resourceId: (saved as any).id,
        details: { deleted: items.length - next.length, remaining: next.length },
      },
    }).catch(() => undefined);
    res.json({ message: `${items.length - next.length} item(s) deleted.`, deleted: items.length - next.length, items: serializeBusinessProfile(saved).items });
  }
);

router.get(
  ['/public/business-profile', '/public/business-profile/:slug'],
  async (req: Request, res: Response) => {
    const requested = String(req.params.slug || '').trim().toLowerCase();
    const row = await findPublicBusinessProfileRow(requested);
    if (!row) {
      return res.status(404).json({
        error: requested ? 'Business profile not found.' : 'Business profile is not published yet.',
      });
    }
    const profile = serializeBusinessProfile(row);
    const slug = resolvePublicSlug(profile);
    // Orders are accepted through the catalog; tell the page whether the profile
    // has an owner that can receive them (legacy rows belong to the business OWNER).
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({
      business: toPublicBusinessPayload(profile, slug),
      slug,
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    });
  }
);

// ============================================================================
// POST /api/settings/business-profile/assets — signed-in user image upload
// ============================================================================
router.post(
  '/settings/business-profile/assets',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const uploadState: { error: string | null } = { error: null };
    await new Promise<void>((resolve) => {
      upload.single('file')(req as any, res as any, (err: any) => {
        if (err) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            uploadState.error = `Image is too large. Maximum upload size is ${env.UPLOAD_MAX_MB} MB.`;
          } else {
            uploadState.error = err.message || 'Upload failed';
          }
        }
        resolve();
      });
    });
    if (uploadState.error) {
      const status = uploadState.error.startsWith('Image is too large') ? 413 : 400;
      return res.status(status).json({ error: uploadState.error, maxMb: env.UPLOAD_MAX_MB });
    }

    const file = (req as any).file as Express.Multer.File | undefined;
    if (!file) {
      return res.status(400).json({ error: 'No file uploaded. Send multipart/form-data with field "file".' });
    }
    const mimeType = String(file.mimetype || '').toLowerCase();
    if (!ALLOWED_ASSET_TYPES[mimeType]) {
      return res.status(415).json({
        error: `Unsupported file type (${file.mimetype || 'unknown'}). Allowed: JPG, PNG, WebP, GIF.`,
      });
    }
    const rawKind = String((req.body as any)?.kind || 'photo').trim().toLowerCase();
    const kind = (ASSET_KINDS as readonly string[]).includes(rawKind) ? rawKind : 'photo';

    const id = randomUUID();
    await db.businessAsset.create({
      data: {
        id,
        kind,
        fileName: file.originalname || null,
        mimeType,
        size: file.size,
        data: file.buffer,
        createdBy: req.user!.id,
      },
    });

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'business_profile_asset_uploaded',
        resourceType: 'business_asset',
        resourceId: id,
        details: { kind, mimeType, size: file.size, originalName: file.originalname || null },
      },
    });

    const apiBase = (env.API_URL || '').replace(/\/$/, '');
    const url = `${apiBase}/api/settings/business-profile/assets/${id}`;
    res.status(201).json({
      asset: {
        id,
        kind,
        url,
        fileName: file.originalname || null,
        mimeType,
        size: file.size,
      },
      url,
    });
  }
);

// ============================================================================
// GET /api/settings/business-profile/assets/:id — public image bytes
// ============================================================================
router.get('/settings/business-profile/assets/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Asset not found' });
  const asset = await db.businessAsset.findUnique({ where: { id } });
  if (!asset) return res.status(404).json({ error: 'Asset not found' });

  const data = Buffer.from(asset.data);
  const mime = asset.mimeType || 'application/octet-stream';
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', data.length);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.end(data);
});

// ============================================================================
// DELETE /api/settings/business-profile/assets/:id — own asset cleanup
// ============================================================================
router.delete(
  '/settings/business-profile/assets/:id',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const id = String(req.params.id || '');
    if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Asset not found' });
    const existing = await db.businessAsset.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Asset not found' });
    const isOwner = String(user.role || '').toUpperCase() === 'OWNER';
    const canDelete =
      existing.createdBy === user.id || (!existing.createdBy && isOwner);
    if (!canDelete) {
      return res.status(403).json({ error: 'This image belongs to another user and cannot be deleted.' });
    }
    await db.businessAsset.delete({ where: { id } });
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'business_profile_asset_deleted',
        resourceType: 'business_asset',
        resourceId: id,
        details: { kind: existing.kind },
      },
    });
    res.json({ message: 'Asset removed from storage. Remove its URL from the profile and save to finish cleanup.' });
  }
);

export default router;
