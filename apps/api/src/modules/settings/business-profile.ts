/**
 * Business Profile + Business Assets API.
 *
 * GET    /api/settings/business-profile             any signed-in user (AI Generator + Settings read it)
 * PUT    /api/settings/business-profile             owner-only (single-row upsert)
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
  serializeBusinessProfile,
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
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        details: trimmed(2000),
        price: trimmed(200),
        photoUrl: trimmed(1000),
      })
    )
    .max(200)
    .optional()
    .default([]),
  photos: z.array(z.string().trim().min(1).max(1000)).max(100).optional().default([]),
});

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
      items: input.items,
      photos: input.photos,
    };

    const saved = existing
      ? await db.businessProfile.update({ where: { id: existing.id }, data })
      : await db.businessProfile.create({ data });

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
          items: input.items.length,
          photos: input.photos.length,
        },
      },
    });

    res.json({
      message:
        'Business profile saved. AI Generator now uses these details, items, segments, topics and FAQs automatically.',
      profile: serializeBusinessProfile(saved),
      saved: true,
      updatedAt: saved.updatedAt ? new Date(saved.updatedAt).toISOString() : new Date().toISOString(),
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
