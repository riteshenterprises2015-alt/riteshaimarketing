/**
 * AI Image & Video Studio API.
 *
 * Providers:
 *  - fal.ai: multi-model async queue jobs (images + videos)
 *  - Google Gemini: native image generation (synchronous generateContent call,
 *    image bytes stored in Postgres MediaBlob and served via /api/media/public/:id)
 *
 * Every job is persisted as a GeneratedMedia row:
 *  QUEUED -> PROCESSING -> READY (or FAILED)
 * When attached to a content item, it becomes available to the approval flow,
 * and reaching READY invalidates earlier approvals (new media = fresh approval).
 */
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { invalidateContentApproval } from '../../services/content-approval';
import {
  getGeminiIntegrationSummary,
  resolveFalConfig,
  resolveGeminiConfig,
} from '../../services/integrations';
import {
  GeminiApiError,
  GeminiImageResult,
  GEMINI_IMAGE_MODELS,
  generateGeminiImage,
  getGeminiImageModel,
  resolveGeminiImageOptions,
} from '../../services/gemini';
import {
  extractFalOutput,
  FalApiError,
  FAL_MODELS,
  FalModelDefinition,
  FalOutput,
  getFalJobResponse,
  getFalJobStatus,
  getFalModel,
  resolveFalOptions,
  safeFalQueueUrl,
  submitFalJob,
} from '../../services/fal';

const router = Router();

const MAX_JOB_AGE_MS = 30 * 60 * 1000; // 30 minutes
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const JOB_INCLUDE = {
  contentItem: { select: { id: true, title: true, status: true } },
} as const;

interface JobMetadata {
  model?: string;
  modelLabel?: string;
  endpointId?: string;
  kind?: 'image' | 'video';
  prompt?: string;
  aspectRatio?: string | null;
  resolution?: string | null;
  requestId?: string;
  statusUrl?: string;
  responseUrl?: string;
  cancelUrl?: string;
  providerStatus?: string;
  queuePosition?: number | null;
  falUrl?: string;
  mirrored?: boolean;
  completedAt?: string;
  failedAt?: string;
  /** Text Gemini returned alongside the image (or a note about the result). */
  providerNote?: string;
}

function readMetadata(raw: unknown): JobMetadata {
  return raw && typeof raw === 'object' ? ({ ...(raw as JobMetadata) } as JobMetadata) : {};
}

function modelForMetadata(meta: JobMetadata): FalModelDefinition | undefined {
  if (meta.model) {
    const byId = getFalModel(meta.model);
    if (byId) return byId;
  }
  if (meta.endpointId) {
    const byEndpoint = FAL_MODELS.find((m) => m.endpointId === meta.endpointId);
    if (byEndpoint) return byEndpoint;
  }
  return undefined;
}

async function markJobFailed(
  mediaId: string,
  errorMessage: string,
  metadata: JobMetadata,
  userId?: string | null
): Promise<any> {
  const nextMeta: JobMetadata = { ...metadata, providerStatus: 'FAILED', failedAt: new Date().toISOString() } as JobMetadata;
  const claimed = await db.generatedMedia.updateMany({
    where: { id: mediaId, status: { in: ['QUEUED', 'PROCESSING'] } },
    data: {
      status: 'FAILED',
      errorMessage: errorMessage.slice(0, 1000),
      metadata: nextMeta as any,
    },
  });
  const fresh = await db.generatedMedia.findUnique({ where: { id: mediaId }, include: JOB_INCLUDE });
  if (claimed.count > 0) {
    await db.auditLog
      .create({
        data: {
          userId: userId || undefined,
          action: 'media_ai_generate_failed',
          resourceType: 'generated_media',
          resourceId: mediaId,
          details: {
            model: metadata.model || null,
            requestId: metadata.requestId || null,
            error: errorMessage.slice(0, 500),
          },
        },
      })
      .catch(() => {});
  }
  return fresh;
}

interface MirroredMedia {
  buffer: Buffer;
  size: number;
  mimeType: string;
}

/**
 * Best-effort copy of small generated media into Postgres (MediaBlob) so the
 * media gets a permanent public URL on our own API. Large videos stay on the
 * fal CDN URL (we don't want to stream huge files through a serverless function).
 */
async function maybeMirrorMedia(output: FalOutput, kind: 'image' | 'video'): Promise<MirroredMedia | null> {
  const maxBytes = Math.max(1, env.UPLOAD_MAX_MB) * 1024 * 1024;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch(output.url, { signal: controller.signal });
    if (!resp.ok) return null;
    const contentLength = Number(resp.headers.get('content-length') || '');
    if (Number.isFinite(contentLength) && contentLength > maxBytes) return null;
    // Videos with unknown size are not downloaded — avoid pulling huge files.
    if (kind === 'video' && !(Number.isFinite(contentLength) && contentLength > 0)) return null;

    const reader = resp.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
    if (total === 0) return null;
    const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)), total);
    return { buffer, size: buffer.length, mimeType: output.mimeType };
  } catch (err: any) {
    logger.warn({ error: err?.message, kind }, 'Could not mirror generated media into Postgres; keeping fal CDN URL');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function finalizeReady(
  media: { id: string; contentItemId: string | null },
  output: FalOutput,
  metadata: JobMetadata,
  userId?: string | null
): Promise<any> {
  const kind = metadata.kind === 'video' ? 'video' : 'image';
  const apiBaseRaw = String(env.API_URL || '').replace(/\/$/, '');
  // Only mirror into Postgres when we have a real absolute public API URL;
  // otherwise keep the fal CDN URL so approval/publishing always has a valid http(s) link.
  const apiBase = /^https?:\/\//i.test(apiBaseRaw) ? apiBaseRaw : '';
  const mirror = apiBase ? await maybeMirrorMedia(output, kind) : null;
  const fileUrl = mirror ? `${apiBase}/api/media/public/${media.id}` : output.url;
  const readyMeta: JobMetadata = {
    ...metadata,
    providerStatus: 'COMPLETED',
    queuePosition: 0,
    falUrl: output.url,
    mirrored: !!mirror,
    completedAt: new Date().toISOString(),
  };
  const data = {
    status: 'READY' as const,
    errorMessage: null,
    readyAt: new Date(),
    fileUrl,
    filePath: mirror ? `db:${media.id}` : null,
    fileSize: mirror?.size ?? output.fileSize ?? null,
    mimeType: mirror?.mimeType || output.mimeType,
    width: output.width ?? null,
    height: output.height ?? null,
    durationSeconds: output.durationSeconds ?? null,
    metadata: readyMeta as any,
  };

  let claimedCount = 0;
  let updated: any = null;
  if (mirror) {
    await db.$transaction(async (tx) => {
      const claimed = await tx.generatedMedia.updateMany({
        where: { id: media.id, status: { in: ['QUEUED', 'PROCESSING'] } },
        data,
      });
      claimedCount = claimed.count;
      if (claimed.count > 0) {
        await tx.mediaBlob.create({ data: { mediaId: media.id, data: mirror.buffer } });
      }
    });
    updated = await db.generatedMedia.findUnique({ where: { id: media.id }, include: JOB_INCLUDE });
  } else {
    const claimed = await db.generatedMedia.updateMany({
      where: { id: media.id, status: { in: ['QUEUED', 'PROCESSING'] } },
      data,
    });
    claimedCount = claimed.count;
    updated = await db.generatedMedia.findUnique({ where: { id: media.id }, include: JOB_INCLUDE });
  }

  if (claimedCount > 0) {
    if (media.contentItemId) {
      await invalidateContentApproval(media.contentItemId, `new AI ${kind} generated`, userId || null);
    }
    await db.auditLog
      .create({
        data: {
          userId: userId || undefined,
          action: 'media_ai_generate_ready',
          resourceType: 'generated_media',
          resourceId: media.id,
          details: {
            model: metadata.model || null,
            endpointId: metadata.endpointId || null,
            kind,
            contentItemId: media.contentItemId || null,
            falUrl: output.url,
            mirrored: !!mirror,
          },
        },
      })
      .catch(() => {});
    logger.info(
      { mediaId: media.id, model: metadata.model, kind, mirrored: !!mirror, contentItemId: media.contentItemId },
      'fal.ai media generation ready'
    );
  }

  return updated;
}

/**
 * Gemini image jobs are generated synchronously, so the image bytes are already
 * in memory. Store them in MediaBlob and mark the row READY with a permanent
 * public URL on our own API.
 */
async function finalizeGeminiImage(
  media: { id: string; contentItemId: string | null },
  image: GeminiImageResult,
  metadata: JobMetadata,
  userId?: string | null
): Promise<any> {
  const apiBase = String(env.API_URL || '').replace(/\/$/, '');
  const fileUrl = `${apiBase}/api/media/public/${media.id}`;
  const readyMeta: JobMetadata = {
    ...metadata,
    providerStatus: 'COMPLETED',
    queuePosition: 0,
    mirrored: true,
    completedAt: new Date().toISOString(),
    ...(image.text ? { providerNote: image.text.slice(0, 2000) } : {}),
  };
  const data = {
    status: 'READY' as const,
    errorMessage: null,
    readyAt: new Date(),
    fileUrl,
    filePath: `db:${media.id}`,
    fileSize: image.buffer.length,
    mimeType: image.mimeType,
    metadata: readyMeta as any,
  };

  let claimedCount = 0;
  await db.$transaction(async (tx) => {
    const claimed = await tx.generatedMedia.updateMany({
      where: { id: media.id, status: { in: ['QUEUED', 'PROCESSING'] } },
      data,
    });
    claimedCount = claimed.count;
    if (claimed.count > 0) {
      await tx.mediaBlob.create({ data: { mediaId: media.id, data: image.buffer } });
    }
  });
  const updated = await db.generatedMedia.findUnique({ where: { id: media.id }, include: JOB_INCLUDE });

  if (claimedCount > 0) {
    if (media.contentItemId) {
      await invalidateContentApproval(media.contentItemId, 'new AI image generated', userId || null);
    }
    await db.auditLog
      .create({
        data: {
          userId: userId || undefined,
          action: 'media_ai_generate_ready',
          resourceType: 'generated_media',
          resourceId: media.id,
          details: {
            provider: 'gemini',
            model: metadata.model || null,
            kind: 'image',
            contentItemId: media.contentItemId || null,
            fileUrl,
            fileSize: image.buffer.length,
            mimeType: image.mimeType,
          },
        },
      })
      .catch(() => {});
    logger.info(
      { mediaId: media.id, model: metadata.model, kind: 'image', provider: 'gemini', contentItemId: media.contentItemId },
      'Gemini image generation ready'
    );
  }

  return updated;
}

// ============================================================================
// GET /api/media/ai/models — available models (fal.ai + Gemini) + honest config status
// ============================================================================
router.get('/models', authenticate, async (_req: Request, res: Response) => {
  const [fal, gemini] = await Promise.all([resolveFalConfig(), getGeminiIntegrationSummary()]);
  const falMessage = fal.configured
    ? 'Live fal.ai image & video generation is ready (Wan 2.2, LTX Video, Nano Banana models).'
    : fal.error ||
      'fal.ai API key is not configured. The owner can save it in Settings → AI Image & Video.';
  const geminiMessage = gemini.configured
    ? `Google Gemini API key is configured (${gemini.imageModel}). Gemini image generation only works if that key's Google Cloud project has image quota/billing active — run "Verify connection" in Social → Setup & Keys → Google Gemini API Connection to test text + image live.`
    : gemini.error ||
      'Google Gemini API key is not configured. The owner can paste it in Social → Setup & Keys → Google Gemini API Connection.';
  const anyConfigured = fal.configured || gemini.configured;

  res.json({
    // Top-level fields kept for older clients; see `providers` for per-provider status.
    configured: anyConfigured,
    source: fal.configured ? fal.source : gemini.configured ? gemini.source : 'none',
    updatedAt: fal.updatedAt || gemini.updatedAt || null,
    models: [...FAL_MODELS, ...GEMINI_IMAGE_MODELS],
    messages: { fal: falMessage, gemini: geminiMessage },
    message: anyConfigured
      ? [
          fal.configured ? 'fal.ai image & video generation is ready.' : '',
          gemini.configured
            ? 'Google Gemini API key is configured (live image generation depends on Google quota/billing — verify connection to test).'
            : '',
        ]
          .filter(Boolean)
          .join(' ')
      : `${falMessage} ${geminiMessage}`,
    providers: {
      fal: {
        configured: fal.configured,
        source: fal.source,
        updatedAt: fal.updatedAt || null,
        message: falMessage,
      },
      gemini: {
        configured: gemini.configured,
        source: gemini.source,
        updatedAt: gemini.updatedAt,
        textModel: gemini.textModel,
        imageModel: gemini.imageModel,
        message: geminiMessage,
      },
    },
  });
});

// ============================================================================
// GET /api/media/ai/jobs — recent AI generations (for the Studio + polling)
// ============================================================================
router.get('/jobs', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const itemId = typeof req.query.content_item_id === 'string' ? req.query.content_item_id : '';
  if (itemId && !UUID_RE.test(itemId)) {
    return res.status(400).json({ error: 'content_item_id must be a UUID' });
  }
  const userId = req.user!.id;
  const jobs = await db.generatedMedia.findMany({
    where: {
      provider: { in: ['fal', 'gemini'] },
      AND: [
        { OR: [{ createdBy: userId }, { createdBy: null, contentItem: { createdBy: userId } }] },
        ...(itemId ? [{ contentItemId: itemId }] : []),
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 30,
    include: JOB_INCLUDE,
  });
  res.json({ jobs });
});

// ============================================================================
// POST /api/media/ai/generate — Gemini native image (sync) or fal.ai job (async)
// ============================================================================
const GenerateSchema = z.object({
  content_item_id: z.string().uuid().optional(),
  content_version_id: z.string().uuid().optional(),
  model: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(3, 'Prompt must be at least 3 characters.').max(4000, 'Prompt is too long.'),
  aspect_ratio: z.string().trim().max(20).optional(),
  resolution: z.string().trim().max(20).optional(),
});

type ContentLinkResult =
  | { ok: true; versionId: string | null }
  | { ok: false; status: number; error: string };

/** Validate optional content item / version linkage shared by all image providers. */
async function resolveContentLink(
  body: {
    content_item_id?: string;
    content_version_id?: string;
  },
  userId: string
): Promise<ContentLinkResult> {
  let versionId = body.content_version_id || null;
  if (versionId && !body.content_item_id) {
    return { ok: false, status: 400, error: 'content_item_id is required when content_version_id is provided.' };
  }
  if (body.content_item_id) {
    const item = await db.contentItem.findFirst({
      where: { id: body.content_item_id, createdBy: userId },
      select: { id: true },
    });
    if (!item) return { ok: false, status: 404, error: 'Content item not found' };
    if (versionId) {
      const version = await db.contentVersion.findFirst({
        where: { id: versionId, contentItemId: item.id },
        select: { id: true },
      });
      if (!version) {
        return { ok: false, status: 400, error: 'Content version does not belong to this content item.' };
      }
    } else {
      const latest = await db.contentVersion.findFirst({
        where: { contentItemId: item.id },
        orderBy: { versionNumber: 'desc' },
        select: { id: true },
      });
      versionId = latest?.id || null;
    }
  }
  return { ok: true, versionId };
}

router.post(
  '/generate',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = GenerateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid generation request',
        details: parsed.error.issues,
      });
    }
    const body = parsed.data;
    const prompt = body.prompt.trim();

    // ---------- Google Gemini native image generation (synchronous) ----------
    const geminiModel = getGeminiImageModel(body.model);
    if (geminiModel) {
      const gopts = resolveGeminiImageOptions(geminiModel, body.aspect_ratio, body.resolution);
      if (!gopts.ok) return res.status(400).json({ error: gopts.error });

      const gemini = await resolveGeminiConfig();
      if (!gemini.configured || !gemini.apiKey) {
        return res.status(503).json({
          error:
            gemini.error ||
            'Google Gemini API key is not configured. The owner can paste the key in Social → Setup & Keys → Google Gemini API Connection.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
      }

      const link = await resolveContentLink(body, req.user!.id);
      if (!link.ok) return res.status(link.status).json({ error: link.error });

      const baseMeta: JobMetadata = {
        model: geminiModel.id,
        modelLabel: geminiModel.label,
        kind: 'image',
        prompt,
        aspectRatio: gopts.aspectRatio ?? null,
        resolution: gopts.resolution ?? null,
        providerStatus: 'GENERATING',
      };
      const media = await db.generatedMedia.create({
        data: {
          contentItemId: body.content_item_id || null,
          contentVersionId: link.versionId,
          mediaType: 'IMAGE',
          provider: 'gemini',
          fileUrl: '',
          status: 'PROCESSING',
          createdBy: req.user!.id,
          metadata: baseMeta as any,
        },
        include: JOB_INCLUDE,
      });

      let generated: GeminiImageResult & { model: string };
      try {
        generated = await generateGeminiImage({
          apiKey: gemini.apiKey,
          model: geminiModel,
          prompt,
          aspectRatio: gopts.aspectRatio,
          resolution: gopts.resolution,
          timeoutMs: 120000,
        });
      } catch (err: any) {
        if (err instanceof GeminiApiError) {
          logger.warn(
            { error: err.message, code: err.code, providerStatus: err.providerStatus, model: geminiModel.id },
            'Gemini image generation failed'
          );
          const failed = await markJobFailed(media.id, err.message, baseMeta, req.user!.id);
          return res.status(err.httpStatus).json({ error: err.message, code: err.code, media: failed });
        }
        logger.error({ err: err?.message, model: geminiModel.id }, 'Gemini image generation crashed');
        const failed = await markJobFailed(
          media.id,
          err?.message || 'Gemini image generation failed.',
          baseMeta,
          req.user!.id
        );
        return res.status(502).json({ error: err?.message || 'Gemini image generation failed.', media: failed });
      }

      try {
        const ready = await finalizeGeminiImage(
          { id: media.id, contentItemId: media.contentItemId },
          generated,
          baseMeta,
          req.user!.id
        );
        return res.status(201).json({
          media: ready,
          job: ready,
          message: `${geminiModel.label} image generated with Google Gemini.`,
        });
      } catch (err: any) {
        logger.error({ err: err?.message, mediaId: media.id }, 'Could not save Gemini image to the media library');
        const failed = await markJobFailed(
          media.id,
          `Gemini generated an image but it could not be saved: ${err?.message || 'storage error'}`,
          baseMeta,
          req.user!.id
        );
        return res.status(500).json({
          error: 'Gemini generated an image but it could not be saved. Please try again.',
          media: failed,
        });
      }
    }

    // ---------- fal.ai async image/video job ----------
    const model = getFalModel(body.model);
    if (!model) {
      return res.status(400).json({
        error: `Unknown model "${body.model}". Available models: ${[...FAL_MODELS, ...GEMINI_IMAGE_MODELS]
          .map((m) => m.id)
          .join(', ')}.`,
      });
    }
    const opts = resolveFalOptions(model, body.aspect_ratio, body.resolution);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const fal = await resolveFalConfig();
    if (!fal.configured || !fal.apiKey) {
      return res.status(503).json({
        error:
          fal.error ||
          'fal.ai API key is not configured. The owner can save it in Settings → AI Image & Video.',
        code: 'FAL_NOT_CONFIGURED',
      });
    }

    const link = await resolveContentLink(body, req.user!.id);
    if (!link.ok) return res.status(link.status).json({ error: link.error });
    const versionId = link.versionId;

    let submitted;
    try {
      submitted = await submitFalJob(fal.apiKey, {
        model,
        prompt,
        aspectRatio: opts.aspectRatio,
        resolution: opts.resolution,
      });
    } catch (err: any) {
      if (err instanceof FalApiError) {
        logger.warn(
          { error: err.message, code: err.code, providerStatus: err.providerStatus, model: model.id },
          'fal.ai job submit failed'
        );
        return res.status(err.httpStatus).json({ error: err.message, code: err.code });
      }
      logger.error({ err: err?.message, model: model.id }, 'fal.ai job submit crashed');
      return res.status(502).json({ error: err?.message || 'Could not submit generation job to fal.ai.' });
    }

    const metadata: JobMetadata = {
      model: model.id,
      modelLabel: model.label,
      endpointId: model.endpointId,
      kind: model.kind,
      prompt,
      aspectRatio: opts.aspectRatio ?? null,
      resolution: opts.resolution ?? null,
      requestId: submitted.requestId,
      statusUrl: submitted.statusUrl,
      responseUrl: submitted.responseUrl,
      cancelUrl: submitted.cancelUrl,
      providerStatus: submitted.status || 'IN_QUEUE',
      queuePosition: submitted.queuePosition,
    };

    const media = await db.generatedMedia.create({
      data: {
        contentItemId: body.content_item_id || null,
        contentVersionId: versionId,
        mediaType: model.kind === 'video' ? 'VIDEO' : 'IMAGE',
        provider: 'fal',
        providerJobId: submitted.requestId,
        fileUrl: '',
        status: 'QUEUED',
        createdBy: req.user!.id,
        metadata: metadata as any,
      },
      include: JOB_INCLUDE,
    });

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'media_ai_generate_submitted',
        resourceType: 'generated_media',
        resourceId: media.id,
        details: {
          model: model.id,
          endpointId: model.endpointId,
          kind: model.kind,
          aspectRatio: opts.aspectRatio ?? null,
          resolution: opts.resolution ?? null,
          requestId: submitted.requestId,
          contentItemId: media.contentItemId,
          promptPreview: prompt.slice(0, 300),
        },
      },
    });

    res.status(202).json({
      media,
      job: media,
      message: `${model.label} generation started. This can take a minute — keep this page open.`,
    });
  }
);

// ============================================================================
// GET /api/media/ai/jobs/:id — poll one job (fal completes async; Gemini jobs
// are normally already READY/FAILED when returned by POST /generate)
// ============================================================================
const GEMINI_ORPHAN_MS = 5 * 60 * 1000; // generation runs in-request for max ~2 min

router.get('/jobs/:id', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Generation job not found' });

  const media = await db.generatedMedia.findUnique({ where: { id }, include: JOB_INCLUDE });
  const userId = req.user!.id;
  let owned = !!media && media.createdBy === userId;
  if (media && !owned && media.createdBy === null && media.contentItemId) {
    const ownerItem = await db.contentItem.findUnique({
      where: { id: media.contentItemId },
      select: { createdBy: true },
    });
    owned = ownerItem?.createdBy === userId;
  }
  if (!media || !owned || (media.provider !== 'fal' && media.provider !== 'gemini')) {
    return res.status(404).json({ error: 'Generation job not found' });
  }
  if (media.status === 'READY' || media.status === 'FAILED') {
    return res.json({ media });
  }

  const meta = readMetadata(media.metadata);

  if (media.provider === 'gemini') {
    // Gemini rows are finalized by the request that created them. A row still
    // PROCESSING after a few minutes means that request died — report honestly.
    if (Date.now() - new Date(media.createdAt).getTime() > GEMINI_ORPHAN_MS) {
      const failed = await markJobFailed(
        media.id,
        'Gemini image generation did not finish (the request was interrupted). Please generate again.',
        meta,
        req.user!.id
      );
      return res.json({ media: failed });
    }
    return res.json({ media });
  }

  const model = modelForMetadata(meta);
  if (!model || !meta.requestId) {
    const failed = await markJobFailed(
      media.id,
      'Generation job metadata is missing or invalid. Please generate again.',
      meta,
      req.user!.id
    );
    return res.json({ media: failed });
  }

  if (Date.now() - new Date(media.createdAt).getTime() > MAX_JOB_AGE_MS) {
    const failed = await markJobFailed(
      media.id,
      'Generation timed out after 30 minutes. Please try again.',
      meta,
      req.user!.id
    );
    return res.json({ media: failed });
  }

  const fal = await resolveFalConfig();
  if (!fal.configured || !fal.apiKey) {
    const failed = await markJobFailed(
      media.id,
      'fal.ai API key was removed while this job was in progress. Save the key again and generate a new job.',
      meta,
      req.user!.id
    );
    return res.json({ media: failed });
  }

  const statusUrl = safeFalQueueUrl(meta.statusUrl, model.endpointId, meta.requestId, 'status');
  const responseUrl = safeFalQueueUrl(meta.responseUrl, model.endpointId, meta.requestId, 'response');

  let statusRes;
  try {
    statusRes = await getFalJobStatus(fal.apiKey, statusUrl);
  } catch (err: any) {
    if (err instanceof FalApiError) {
      if (err.code === 'FAL_AUTH' || err.code === 'FAL_NOT_FOUND' || err.code === 'FAL_ACCOUNT_LOCKED') {
        const failed = await markJobFailed(media.id, err.message, meta, req.user!.id);
        return res.json({ media: failed });
      }
      return res.status(err.httpStatus === 429 ? 429 : 502).json({
        error: err.message,
        code: err.code,
        media,
      });
    }
    throw err;
  }

  const providerStatus = statusRes.status.toUpperCase();
  if (providerStatus === 'COMPLETED') {
    const completedMeta: JobMetadata = {
      ...meta,
      model: model.id,
      modelLabel: model.label,
      endpointId: model.endpointId,
      kind: model.kind,
      providerStatus: 'COMPLETED',
      queuePosition: 0,
    };

    let outputData: any;
    try {
      outputData = await getFalJobResponse(fal.apiKey, responseUrl);
    } catch (err: any) {
      if (err instanceof FalApiError) {
        if (
          err.code === 'FAL_AUTH' ||
          err.code === 'FAL_ACCOUNT_LOCKED' ||
          err.code === 'FAL_NOT_FOUND' ||
          err.code === 'FAL_PROVIDER' ||
          err.code === 'FAL_BAD_RESPONSE'
        ) {
          const failed = await markJobFailed(media.id, err.message, completedMeta, req.user!.id);
          return res.json({ media: failed });
        }
        return res.status(err.httpStatus).json({ error: err.message, code: err.code, media });
      }
      throw err;
    }

    let output: FalOutput;
    try {
      output = extractFalOutput(outputData, model.kind);
    } catch (err: any) {
      const failed = await markJobFailed(
        media.id,
        err?.message || 'fal.ai completed but returned no media URL.',
        completedMeta,
        req.user!.id
      );
      return res.json({ media: failed });
    }

    const ready = await finalizeReady(
      { id: media.id, contentItemId: media.contentItemId },
      output,
      completedMeta,
      req.user!.id
    );
    return res.json({ media: ready });
  }

  if (providerStatus === 'FAILED' || providerStatus === 'ERROR' || providerStatus.includes('FAIL')) {
    const failed = await markJobFailed(
      media.id,
      statusRes.error || 'fal.ai reported that the generation failed.',
      { ...meta, providerStatus },
      req.user!.id
    );
    return res.json({ media: failed });
  }

  // Still queued or running — persist status for the UI and return.
  const nextProviderStatus = providerStatus === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'IN_QUEUE';
  const nextMeta: JobMetadata = {
    ...meta,
    model: model.id,
    modelLabel: model.label,
    endpointId: model.endpointId,
    kind: model.kind,
    providerStatus: nextProviderStatus,
    queuePosition: statusRes.queuePosition,
    ...(statusRes.responseUrl ? { responseUrl: statusRes.responseUrl } : {}),
  };
  await db.generatedMedia.updateMany({
    where: { id: media.id, status: { in: ['QUEUED', 'PROCESSING'] } },
    data: {
      status: nextProviderStatus === 'IN_PROGRESS' ? 'PROCESSING' : 'QUEUED',
      metadata: nextMeta as any,
    },
  });
  const fresh = await db.generatedMedia.findUnique({ where: { id: media.id }, include: JOB_INCLUDE });
  return res.json({ media: fresh });
});

export default router;
