import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { mediaService, MediaGenerationInput } from '../../services/media';
import { mediaKey } from '../../services/storage';

const router = Router();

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

    // Verify content item exists
    const item = await db.contentItem.findUnique({ where: { id: content_item_id } });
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
  async (_req: Request, res: Response) => {
    const media = await db.generatedMedia.findMany({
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

/**
 * GET /api/media/:id
 * Get media details by ID.
 */
router.get(
  '/:id',
  authenticate,
  async (req: Request, res: Response) => {
    const media = await db.generatedMedia.findUnique({
      where: { id: req.params.id },
      include: {
        contentItem: true,
        contentVersion: true,
      },
    });
    if (!media) return res.status(404).json({ error: 'Media not found' });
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
  async (req: Request, res: Response) => {
    const media = await db.generatedMedia.findUnique({
      where: { id: req.params.id },
      include: { contentItem: true },
    });
    if (!media) return res.status(404).json({ error: 'Media not found' });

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
  authorize('owner', 'admin'),
  async (req: Request, res: Response) => {
    const media = await db.generatedMedia.findUnique({ where: { id: req.params.id } });
    if (!media) return res.status(404).json({ error: 'Media not found' });

    // Delete from storage
    try {
      if (media.filePath) {
        await import('../../services/storage').then((mod) => mod.deleteFile(media.filePath as string));
      }
    } catch (err) {
      // Storage delete failure shouldn't block DB delete
    }

    await db.generatedMedia.delete({ where: { id: req.params.id } });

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
