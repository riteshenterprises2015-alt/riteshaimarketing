import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../../lib/db';
import { env } from '../../config';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { mediaService, MediaGenerationInput } from '../../services/media';
import { mediaKey } from '../../services/storage';
import {
  ensureDraftRevisionForEdit,
  invalidateContentApproval,
} from '../../services/content-approval';
import aiMediaRouter from './ai-routes';

const router = Router();

// fal.ai multi-model Image & Video Studio endpoints (/api/media/ai/*).
router.use('/ai', aiMediaRouter);

// Allowed uploads: real image/video files only. Served back with the same
// Content-Type + X-Content-Type-Options: nosniff, never as HTML/SVG.
const ALLOWED_UPLOAD_TYPES: Record<string, { kind: 'IMAGE' | 'VIDEO'; ext: string }> = {
  'image/jpeg': { kind: 'IMAGE', ext: 'jpg' },
  'image/jpg': { kind: 'IMAGE', ext: 'jpg' },
  'image/png': { kind: 'IMAGE', ext: 'png' },
  'image/webp': { kind: 'IMAGE', ext: 'webp' },
  'image/gif': { kind: 'IMAGE', ext: 'gif' },
  'video/mp4': { kind: 'VIDEO', ext: 'mp4' },
  'video/quicktime': { kind: 'VIDEO', ext: 'mov' },
  'video/webm': { kind: 'VIDEO', ext: 'webm' },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(1, env.UPLOAD_MAX_MB) * 1024 * 1024, files: 1 },
});

const optionalFormUuid = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().uuid().optional()
);

const UploadFieldsSchema = z.object({
  // Optional: without a content item the file is stored in the Media Library
  // and can be attached to any content item later via POST /api/media/:id/attach.
  content_item_id: optionalFormUuid,
  content_version_id: optionalFormUuid,
});

/**
 * GET /api/media/public/:id
 * Public (no auth) byte stream for uploaded image/video files. Meta servers
 * fetch this URL when publishing to Facebook/Instagram. Random UUID = unguessable.
 */
router.get('/public/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return res.status(404).json({ error: 'Media not found' });
  }

  const media = await db.generatedMedia.findUnique({
    where: { id },
    include: { blob: true },
  });
  if (!media || !media.blob) {
    return res.status(404).json({ error: 'Media not found' });
  }

  const data = Buffer.from(media.blob.data);
  const total = data.length;
  const mime = media.mimeType || 'application/octet-stream';
  const filename = (media.originalName || `${media.mediaType.toLowerCase()}.${mime.split('/')[1] || 'bin'}`)
    .replace(/[\r\n"\\]/g, '_');

  res.setHeader('Content-Type', mime);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Helmet sets Cross-Origin-Resource-Policy: same-origin globally, which makes
  // browsers block uploaded images/videos shown on the separate web origin.
  // This endpoint is intentionally embeddable (random UUID URL = unguessable),
  // so allow the web dashboard and Meta's servers to load the bytes.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader));
    if (match) {
      let start = match[1] ? Number(match[1]) : NaN;
      let end = match[2] ? Number(match[2]) : NaN;
      if (Number.isNaN(start) && !Number.isNaN(end)) {
        start = Math.max(0, total - end);
        end = total - 1;
      } else if (Number.isNaN(end)) {
        end = total - 1;
      }
      if (
        Number.isInteger(start) &&
        Number.isInteger(end) &&
        start >= 0 &&
        start <= end &&
        start < total
      ) {
        end = Math.min(end, total - 1);
        const chunk = data.subarray(start, end + 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', chunk.length);
        return res.end(chunk);
      }
      res.status(416);
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.end();
    }
  }

  res.setHeader('Content-Length', total);
  return res.end(data);
});

/**
 * POST /api/media/upload
 * Upload an image/video (multipart/form-data, field "file") and attach it to a
 * content item. Stored in Postgres (MediaBlob) and served via /api/media/public/:id.
 */
router.post(
  '/upload',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  async (req: AuthenticatedRequest, res: Response) => {
    const uploadState: { error: string | null } = { error: null };
    await new Promise<void>((resolve) => {
      upload.single('file')(req as any, res as any, (err: any) => {
        if (err) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            uploadState.error = `File is too large. Maximum upload size is ${env.UPLOAD_MAX_MB} MB.`;
          } else {
            uploadState.error = err.message || 'Upload failed';
          }
        }
        resolve();
      });
    });

    if (uploadState.error) {
      const message = uploadState.error;
      const status = message.startsWith('File is too large') ? 413 : 400;
      return res.status(status).json({ error: message, maxMb: env.UPLOAD_MAX_MB });
    }

    const fields = UploadFieldsSchema.safeParse(req.body || {});
    if (!fields.success) {
      return res.status(400).json({
        error: 'content_item_id must be a valid UUID when provided',
        details: fields.error.flatten().fieldErrors,
      });
    }

    const file = (req as any).file as Express.Multer.File | undefined;
    if (!file) {
      return res.status(400).json({ error: 'No file uploaded. Send multipart/form-data with field "file".' });
    }

    const typeInfo = ALLOWED_UPLOAD_TYPES[file.mimetype];
    if (!typeInfo) {
      return res.status(415).json({
        error: `Unsupported file type (${file.mimetype}). Allowed: JPG, PNG, WebP, GIF, MP4, MOV, WebM.`,
      });
    }

    const requestedItemId = fields.data.content_item_id;
    const requestedVersionId = fields.data.content_version_id;
    if (requestedVersionId && !requestedItemId) {
      return res.status(400).json({ error: 'content_item_id is required when content_version_id is provided' });
    }

    const item = requestedItemId
      ? await db.contentItem.findFirst({
          where: { id: requestedItemId, createdBy: req.user!.id },
        })
      : null;
    if (requestedItemId && !item) return res.status(404).json({ error: 'Content item not found' });

    let versionId: string | undefined;
    if (item) {
      versionId = requestedVersionId;
      // Uploading new media to already-published content creates a DRAFT revision
      // so the live post is never changed silently.
      const revision = await ensureDraftRevisionForEdit(item.id, req.user!.id, 'media uploaded');
      if (revision.createdRevision) {
        // The item was live — always attach the new media to the fresh revision.
        versionId = revision.versionId ?? undefined;
      } else if (versionId) {
        const version = await db.contentVersion.findFirst({
          where: { id: versionId, contentItemId: item.id },
          select: { id: true },
        });
        if (!version) return res.status(400).json({ error: 'Content version does not belong to this content item' });
      } else {
        versionId = revision.versionId ?? undefined;
      }
    }

    const mediaId = randomUUID();
    const apiBase = (env.API_URL || '').replace(/\/$/, '');
    const media = await db.generatedMedia.create({
      data: {
        id: mediaId,
        contentItemId: item?.id ?? null,
        contentVersionId: versionId ?? null,
        mediaType: typeInfo.kind,
        provider: 'upload',
        fileUrl: `${apiBase}/api/media/public/${mediaId}`,
        filePath: `db:${mediaId}`,
        fileSize: file.size,
        mimeType: file.mimetype,
        status: 'READY',
        isUploaded: true,
        originalName: file.originalname || `upload.${typeInfo.ext}`,
        createdBy: req.user!.id,
        readyAt: new Date(),
        blob: { create: { data: file.buffer } },
      },
    });

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'media_upload',
        resourceType: 'generated_media',
        resourceId: media.id,
        details: {
          contentItemId: item?.id ?? null,
          mediaType: typeInfo.kind,
          mimeType: file.mimetype,
          size: file.size,
          originalName: file.originalname,
        },
      },
    });

    if (item) {
      // New media changes what would be published → any earlier approval is stale.
      await invalidateContentApproval(item.id, 'media uploaded', req.user!.id);
    }

    res.status(201).json({
      media,
      url: media.fileUrl,
      message: item
        ? `${typeInfo.kind === 'IMAGE' ? 'Image' : 'Video'} uploaded and attached. Publish or schedule the content when ready.`
        : `${typeInfo.kind === 'IMAGE' ? 'Image' : 'Video'} uploaded to Media Library. Attach it to a content item whenever you are ready.`,
    });
  }
);

const MediaGenerateSchema = z.object({
  content_item_id: z.string().uuid(),
  content_version_id: z.string().uuid().optional(),
  kind: z.enum(['image', 'video', 'thumbnail', 'voiceover', 'subtitle']),
  provider: z.string().optional(),
  prompt: z.string().optional(),
  script: z.string().optional(),
  voice_id: z.string().optional(),
  subtitle_format: z.enum(['srt', 'vtt']).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  duration_seconds: z.number().int().positive().optional(),
});

/**
 * POST /api/media/generate
 * Generate media (image/video/thumbnail/voiceover/subtitle) for a content item.
 * Returns real file URL or failed status — never fake success.
 */
router.post(
  '/generate',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(MediaGenerateSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const {
      content_item_id,
      content_version_id,
      kind,
      provider,
      prompt,
      script,
      voice_id,
      subtitle_format,
      width,
      height,
      duration_seconds,
    } = req.body;

    // Verify content item exists and belongs to the signed-in user
    const item = await db.contentItem.findFirst({
      where: { id: content_item_id, createdBy: req.user!.id },
    });
    if (!item) return res.status(404).json({ error: 'Content item not found' });

    const input: MediaGenerationInput = {
      contentItemId: content_item_id,
      contentVersionId: content_version_id,
      kind,
      provider,
      prompt,
      script,
      voiceId: voice_id,
      subtitleFormat: subtitle_format,
      width,
      height,
      durationSeconds: duration_seconds,
    };

    const result = await mediaService.generate(input);

    // Persist to generated_media table
    const mediaRecord = await db.generatedMedia.create({
      data: {
        contentItemId: content_item_id,
        contentVersionId: content_version_id,
        mediaType: kind.toUpperCase(),
        provider: result.provider,
        providerJobId: undefined,
        fileUrl: result.fileUrl,
        filePath: result.filePath,
        fileSize: result.size,
        mimeType: result.mimeType,
        durationSeconds: result.durationSeconds,
        width: result.width,
        height: result.height,
        status: result.status.toUpperCase() as any,
        errorMessage: result.errorMessage,
        createdBy: req.user!.id,
        readyAt: result.status === 'ready' ? new Date() : undefined,
      },
    });

    // Audit log
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'media_generate',
        resourceType: 'generated_media',
        resourceId: mediaRecord.id,
        details: {
          kind,
          provider: result.provider,
          status: result.status,
          mock: result.mock,
          errorMessage: result.errorMessage,
        },
      },
    });

    if (result.status === 'ready') {
      await invalidateContentApproval(content_item_id, 'new media generated', req.user!.id);
    }

    const statusCode = result.status === 'failed' ? 422 : 200;
    res.status(statusCode).json({
      ...result,
      id: mediaRecord.id,
      message: result.status === 'failed'
        ? `Media generation failed: ${result.errorMessage}`
        : `Media generated successfully (${result.mock ? 'MOCK' : 'real'})`,
    });
  }
);

/**
 * GET /api/media/library
 * List all generated media.
 */
router.get(
  '/library',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const media = await db.generatedMedia.findMany({
      where: {
        OR: [{ createdBy: userId }, { contentItem: { createdBy: userId } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        contentItem: { select: { id: true, title: true, status: true } },
        contentVersion: { select: { id: true, versionNumber: true } },
      },
    });
    res.json({ media });
  }
);

const AttachMediaSchema = z.object({
  content_item_id: z.string().uuid(),
  content_version_id: z.string().uuid().optional(),
});

/**
 * POST /api/media/:id/attach
 * Attach a ready generated/uploaded media row to a content item (and latest or
 * specified version). New media invalidates any earlier approval.
 */
router.post(
  '/:id/attach',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = AttachMediaSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'content_item_id (uuid) is required',
        details: parsed.error.flatten().fieldErrors,
      });
    }
    const media = await db.generatedMedia.findUnique({
      where: { id: req.params.id },
      include: { contentItem: { select: { createdBy: true } } },
    });
    if (!media) return res.status(404).json({ error: 'Media not found' });
    const mediaOwnedByUser =
      media.createdBy === req.user!.id ||
      (media.createdBy === null && media.contentItem?.createdBy === req.user!.id);
    if (!mediaOwnedByUser) return res.status(404).json({ error: 'Media not found' });
    if (!['IMAGE', 'VIDEO'].includes(media.mediaType)) {
      return res.status(400).json({ error: 'Only image or video media can be attached to a content item.' });
    }
    if (media.status !== 'READY' || !media.fileUrl) {
      return res.status(400).json({ error: 'Only ready media with a valid file can be attached.' });
    }

    const item = await db.contentItem.findFirst({
      where: { id: parsed.data.content_item_id, createdBy: req.user!.id },
    });
    if (!item) return res.status(404).json({ error: 'Content item not found' });

    // Changing media on already-published content creates a DRAFT revision.
    const revision = await ensureDraftRevisionForEdit(item.id, req.user!.id, 'generated media attached');
    let versionId: string | undefined;
    if (revision.createdRevision) {
      // Live content was reset to a new draft revision — always attach there.
      versionId = revision.versionId ?? undefined;
    } else {
      versionId = parsed.data.content_version_id;
      if (versionId) {
        const version = await db.contentVersion.findFirst({
          where: { id: versionId, contentItemId: item.id },
          select: { id: true },
        });
        if (!version) {
          return res.status(400).json({ error: 'Content version does not belong to this content item.' });
        }
      } else {
        versionId = revision.versionId ?? undefined;
      }
    }

    const previousItemId = media.contentItemId;
    const updated = await db.generatedMedia.update({
      where: { id: media.id },
      data: {
        contentItemId: item.id,
        contentVersionId: versionId || null,
        ...(media.createdBy ? {} : { createdBy: req.user!.id }),
      },
      include: { contentItem: { select: { id: true, title: true, status: true } } },
    });

    if (previousItemId && previousItemId !== item.id) {
      await invalidateContentApproval(previousItemId, 'media moved to another content item', req.user!.id);
    }
    await invalidateContentApproval(item.id, 'new media attached', req.user!.id);

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'media_attach',
        resourceType: 'generated_media',
        resourceId: media.id,
        details: {
          contentItemId: item.id,
          contentVersionId: versionId || null,
          previousContentItemId: previousItemId || null,
          provider: media.provider,
        },
      },
    });

    res.json({
      media: updated,
      message: 'Media attached to the content item. Publish or schedule the content when ready.',
    });
  }
);

/**
 * GET /api/media/:id
 * Get media details by ID.
 */
router.get(
  '/:id',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const media = await db.generatedMedia.findUnique({
      where: { id: req.params.id },
      include: {
        contentItem: true,
        contentVersion: true,
      },
    });
    const userId = req.user!.id;
    const owned =
      !!media &&
      (media.createdBy === userId ||
        (media.createdBy === null && media.contentItem?.createdBy === userId));
    if (!owned) return res.status(404).json({ error: 'Media not found' });
    res.json({ media });
  }
);

/**
 * POST /api/media/:id/regenerate
 * Retry a failed media generation.
 */
router.post(
  '/:id/regenerate',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  async (req: AuthenticatedRequest, res: Response) => {
    const media = await db.generatedMedia.findUnique({
      where: { id: req.params.id },
      include: { contentItem: true },
    });
    const userId = req.user!.id;
    const owned =
      !!media &&
      (media.createdBy === userId ||
        (media.createdBy === null && media.contentItem?.createdBy === userId));
    if (!owned) return res.status(404).json({ error: 'Media not found' });
    if (!media.contentItemId) {
      return res.status(400).json({ error: 'This media is not attached to a content item, so it cannot be regenerated.' });
    }

    const input: MediaGenerationInput = {
      contentItemId: media.contentItemId as string,
      contentVersionId: (media.contentVersionId ?? undefined) as string | undefined,
      kind: media.mediaType.toLowerCase() as any,
      provider: (media.provider ?? undefined) as string | undefined,
      prompt: undefined,
      script: undefined,
    };

    const result = await mediaService.generate(input);

    const updated = await db.generatedMedia.update({
      where: { id: req.params.id },
      data: {
        fileUrl: result.fileUrl,
        filePath: result.filePath,
        fileSize: result.size,
        mimeType: result.mimeType,
        durationSeconds: result.durationSeconds,
        status: result.status.toUpperCase() as any,
        errorMessage: result.errorMessage,
        createdBy: req.user!.id,
        readyAt: result.status === 'ready' ? new Date() : undefined,
      },
    });

    const statusCode = result.status === 'failed' ? 422 : 200;
    res.status(statusCode).json({
      ...result,
      id: updated.id,
      message: result.status === 'failed'
        ? `Media regeneration failed: ${result.errorMessage}`
        : 'Media regenerated successfully',
    });
  }
);

/**
 * DELETE /api/media/:id
 * Delete media file and record.
 */
router.delete(
  '/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  async (req: AuthenticatedRequest, res: Response) => {
    const media = await db.generatedMedia.findUnique({
      where: { id: req.params.id },
      include: { contentItem: { select: { createdBy: true } } },
    });
    const userId = req.user!.id;
    const owned =
      !!media &&
      (media.createdBy === userId ||
        (media.createdBy === null && media.contentItem?.createdBy === userId));
    if (!owned) return res.status(404).json({ error: 'Media not found' });

    // Delete from storage
    try {
      if (media.filePath) {
        await import('../../services/storage').then((mod) => mod.deleteFile(media.filePath as string));
      }
    } catch (err) {
      // Storage delete failure shouldn't block DB delete
    }

    await db.generatedMedia.delete({ where: { id: req.params.id } });

    if (media.contentItemId) {
      await invalidateContentApproval(
        media.contentItemId,
        'media deleted',
        (req as AuthenticatedRequest).user!.id
      );
    }

    await db.auditLog.create({
      data: {
        userId: (req as AuthenticatedRequest).user!.id,
        action: 'media_delete',
        resourceType: 'generated_media',
        resourceId: media.id,
        details: { kind: media.mediaType, fileUrl: media.fileUrl },
      },
    });

    res.json({ message: 'Media deleted' });
  }
);

export default router;
