/**
 * Business Profile, Product Master + Business Assets API.
 *
 * GET    /api/settings/business-profile             any signed-in user (AI Generator + Settings read it)
 * PUT    /api/settings/business-profile             owner-only (single-row upsert)
 * GET    /api/settings/business-profile/products    any signed-in user (Product Master list)
 * PUT    /api/settings/business-profile/products    owner-only (Product Master bulk save)
 * GET    /api/public/business-profile[/:slug]       public single-page business website data
 * POST   /api/settings/business-profile/assets      owner-only multipart upload (logo/photo/item/gallery)
 * GET    /api/settings/business-profile/assets/:id  public byte stream for <img src> (random UUID)
 * DELETE /api/settings/business-profile/assets/:id  owner-only cleanup
 */
import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { db } from '../../lib/db';
import { env } from '../../config';
import {
  getBusinessProfile,
  normalizeBusinessLayout,
  parsePublicProfile,
  resolvePublicSlug,
  serializeBusinessProfile,
  slugifyBusinessName,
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

const PublicProfileSchema = z
  .object({
    slug: trimmed(80),
    theme: trimmed(80),
    layout: trimmed(40),
    tagline: trimmed(300),
    whatsapp: trimmed(60),
    whatsappLink: trimmed(500),
    hours: trimmed(200),
    mapUrl: trimmed(1000),
    social: PublicSocialSchema,
    payment: PublicPaymentSchema,
    licenses: PublicLicensesSchema,
  })
  .optional();

const ProductItemSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required.').max(200),
  category: trimmed(120),
  details: trimmed(2000),
  price: trimmed(200),
  mrp: trimmed(200),
  photoUrl: trimmed(1000),
  photos: z.array(z.string().trim().min(1).max(1000)).max(12).optional().default([]),
  productUrl: trimmed(1000),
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
    ...(item.category ? { category: item.category } : {}),
    ...(item.details ? { details: item.details } : {}),
    ...(item.price ? { price: item.price } : {}),
    ...(item.mrp ? { mrp: item.mrp } : {}),
    ...(photoUrl ? { photoUrl } : {}),
    ...(keepPhotos ? { photos: providedPhotos } : {}),
    ...(item.productUrl ? { productUrl: item.productUrl } : {}),
  };
}

const ProductItemsSchema = z.array(ProductItemSchema).max(200);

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
  return parsed;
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

// ============================================================================
// GET /api/settings/business-profile — any authenticated user
// ============================================================================
router.get(
  '/settings/business-profile',
  authenticate,
  async (_req: Request, res: Response) => {
    const loaded = await getBusinessProfile();
    res.json({
      profile: loaded.profile,
      saved: loaded.saved,
      updatedAt: loaded.updatedAt,
      publicSlug: resolvePublicSlug(loaded.profile),
    });
  }
);

// ============================================================================
// PUT /api/settings/business-profile — owner-only single-row save
// ============================================================================
router.put(
  '/settings/business-profile',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = BusinessProfileSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid business profile details',
        details: parsed.error.issues,
      });
    }
    const input = parsed.data;

    const existing = await db.businessProfile.findFirst({ orderBy: { updatedAt: 'desc' } });
    const publicProfile = normalizePublicProfileInput(input.publicProfile);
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
      : await db.businessProfile.create({ data });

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
  async (_req: Request, res: Response) => {
    const loaded = await getBusinessProfile();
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
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ items: ProductItemsSchema }).safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid product details',
        details: parsed.error.issues,
      });
    }
    const items = parsed.data.items.map((item) => normalizeProductItem(item));

    const existing = await db.businessProfile.findFirst({ orderBy: { updatedAt: 'desc' } });
    const saved = existing
      ? await db.businessProfile.update({ where: { id: existing.id }, data: { items } })
      : await db.businessProfile.create({
          data: {
            businessName: 'My Business',
            businessType: 'Business',
            location: 'India',
            items,
          },
        });

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'product_master_updated',
        resourceType: 'business_profile',
        resourceId: saved.id,
        details: { items: items.length },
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
router.get(
  ['/public/business-profile', '/public/business-profile/:slug'],
  async (req: Request, res: Response) => {
    const loaded = await getBusinessProfile();
    if (!loaded.saved) {
      return res.status(404).json({ error: 'Business profile is not published yet.' });
    }
    const slug = resolvePublicSlug(loaded.profile);
    const requested = String(req.params.slug || '').trim().toLowerCase();
    if (requested && requested !== slug) {
      return res.status(404).json({ error: 'Business profile not found.' });
    }
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({
      business: toPublicBusinessPayload(loaded.profile, slug),
      slug,
      updatedAt: loaded.updatedAt,
    });
  }
);

// ============================================================================
// POST /api/settings/business-profile/assets — owner-only image upload
// ============================================================================
router.post(
  '/settings/business-profile/assets',
  authenticate,
  authorize('owner'),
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
  res.setHeader('Cache-Control', 'public, max-age=3600, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.end(data);
});

// ============================================================================
// DELETE /api/settings/business-profile/assets/:id — owner-only cleanup
// ============================================================================
router.delete(
  '/settings/business-profile/assets/:id',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '');
    if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Asset not found' });
    const existing = await db.businessAsset.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Asset not found' });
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
