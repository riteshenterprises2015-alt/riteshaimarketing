import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody, validateQuery, validateParams } from '../../middleware/validation';
import {
  ContentTopicSchema,
  ContentItemCreateSchema,
  ContentItemUpdateSchema,
  ContentItemScheduleSchema,
  ContentScheduleSchema,
  ContentVersionCreateSchema,
} from '../../shared';
import {
  ApprovalFlowError,
  invalidateContentApproval,
  normalizePlatforms,
  requestContentApproval,
  validateApprovalForPublish,
} from '../../services/content-approval';

const router = Router();

const ITEM_INCLUDE = {
  topic: true,
  creator: { select: { id: true, fullName: true, email: true, role: true } },
  versions: { orderBy: { versionNumber: 'asc' as const } },
  approvals: { orderBy: { createdAt: 'desc' as const } },
  media: { orderBy: { createdAt: 'desc' as const } },
};

const PATCHABLE_STATUSES = new Set(['draft', 'archived']);

function inferMediaType(url: string, explicit?: 'image' | 'video'): 'image' | 'video' {
  if (explicit) return explicit;
  return /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(url) ? 'video' : 'image';
}

async function attachExternalMedia(
  contentItemId: string,
  contentVersionId: string | null | undefined,
  mediaUrl: string,
  mediaType: 'image' | 'video',
  userId: string
) {
  const media = await db.generatedMedia.create({
    data: {
      contentItemId,
      contentVersionId: contentVersionId || null,
      mediaType: mediaType === 'video' ? 'VIDEO' : 'IMAGE',
      provider: 'external',
      fileUrl: mediaUrl,
      filePath: null,
      mimeType: mediaType === 'video' ? 'video/mp4' : 'image/jpeg',
      status: 'READY',
      isUploaded: false,
      readyAt: new Date(),
    },
  });
  await db.auditLog.create({
    data: {
      userId,
      action: 'media_attach_url',
      resourceType: 'generated_media',
      resourceId: media.id,
      details: { contentItemId, mediaType, mediaUrl },
    },
  });
  return media;
}

// ---------- Content Topics ----------
router.get(
  '/topics',
  authenticate,
  async (_req: AuthenticatedRequest, res) => {
    const topics = await db.contentTopic.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      include: { createdByUser: { select: { id: true, fullName: true, email: true } } },
    });
    res.json({ topics });
  }
);

router.post(
  '/topics',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(ContentTopicSchema),
  async (req: AuthenticatedRequest, res) => {
    const body = req.body as z.infer<typeof ContentTopicSchema>;
    const topic = await db.contentTopic.create({
      data: {
        title: body.title,
        category: body.category,
        description: body.description,
        businessSegment: body.business_segment,
        keywords: body.keywords ?? [],
        isActive: body.is_active ?? true,
        createdBy: req.user!.id,
      },
    });
    res.status(201).json({ topic });
  }
);

// ---------- Content Items ----------
router.get(
  '/items',
  authenticate,
  validateQuery(
    z.object({
      status: z.string().optional(),
      topicId: z.string().uuid().optional(),
      segment: z.string().optional(),
      format: z.string().optional(),
      limit: z.string().optional(),
    })
  ),
  async (req: AuthenticatedRequest, res) => {
    const { status, topicId, segment, format, limit } = req.query as any;
    const where: any = {};
    if (status) {
      const upper = String(status).toUpperCase();
      if (['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'MODIFICATION_REQUESTED', 'PUBLISHED', 'FAILED', 'ARCHIVED'].includes(upper)) {
        where.status = upper;
      }
    }
    if (topicId) where.topicId = topicId;
    if (segment) where.businessSegment = segment;
    if (format) where.format = format;

    const items = await db.contentItem.findMany({
      where,
      take: Math.min(Number(limit) || 200, 500),
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      include: {
        topic: true,
        creator: { select: { id: true, fullName: true, email: true, role: true } },
        versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        approvals: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    res.json({ items });
  }
);

/**
 * POST /api/content/items
 * Compose a post in one call: message text (first version), target URL,
 * optional external media URL, platforms and optional schedule. To attach an
 * uploaded image/video, call POST /api/media/upload with the returned item id.
 */
router.post(
  '/items',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(ContentItemCreateSchema),
  async (req: AuthenticatedRequest, res) => {
    const body = req.body as z.infer<typeof ContentItemCreateSchema>;
    const item = await db.contentItem.create({
      data: {
        topicId: body.topic_id || null,
        title: body.title,
        format: body.format,
        targetPlatforms: body.target_platforms,
        businessSegment: body.business_segment,
        scheduledFor: body.scheduled_for ? new Date(body.scheduled_for) : null,
        priority: body.priority ?? 0,
        targetUrl: body.target_url || null,
        status: 'DRAFT',
        createdBy: req.user!.id,
      },
    });

    const hasText = Boolean(
      (body.caption && body.caption.trim()) ||
        (body.hook && body.hook.trim()) ||
        (body.script && body.script.trim())
    );
    let versionId: string | undefined;
    if (hasText) {
      const version = await db.contentVersion.create({
        data: {
          contentItemId: item.id,
          versionNumber: 1,
          caption: body.caption?.trim() || undefined,
          hook: body.hook?.trim() || undefined,
          script: body.script || undefined,
          cta: body.cta?.trim() || undefined,
          hashtags: body.hashtags ?? [],
          createdBy: req.user!.id,
        },
      });
      versionId = version.id;
    }

    if (body.media_url) {
      const mediaType = inferMediaType(body.media_url, body.media_type);
      await attachExternalMedia(item.id, versionId, body.media_url, mediaType, req.user!.id);
    }

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'content_create',
        resourceType: 'content_item',
        resourceId: item.id,
        details: {
          title: item.title,
          targetPlatforms: body.target_platforms,
          targetUrl: body.target_url || null,
          hasVersion: !!versionId,
          scheduledFor: body.scheduled_for || null,
          mediaUrl: body.media_url || null,
        },
      },
    });

    const full = await db.contentItem.findUnique({ where: { id: item.id }, include: ITEM_INCLUDE });
    res.status(201).json({ item: full || item });
  }
);

router.get(
  '/items/:id',
  authenticate,
  validateParams(z.object({ id: z.string().uuid() })),
  async (req: AuthenticatedRequest, res) => {
    const item = await db.contentItem.findUnique({
      where: { id: req.params.id },
      include: {
        topic: true,
        creator: { select: { id: true, fullName: true, email: true, role: true } },
        versions: { orderBy: { versionNumber: 'asc' } },
        approvals: { orderBy: { createdAt: 'desc' } },
        media: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!item) return res.status(404).json({ error: 'Content item not found' });
    res.json({ item });
  }
);

router.patch(
  '/items/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(ContentItemUpdateSchema),
  async (req: AuthenticatedRequest, res) => {
    const body = req.body as z.infer<typeof ContentItemUpdateSchema>;
    const existing = await db.contentItem.findUnique({
      where: { id: req.params.id },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!existing) return res.status(404).json({ error: 'Content item not found' });

    if (body.status !== undefined && !PATCHABLE_STATUSES.has(String(body.status).toLowerCase())) {
      return res.status(400).json({
        error:
          'Status can only be changed through the approval flow (WhatsApp/dashboard approval), schedule/publish or archive. Send the content for approval instead.',
      });
    }

    const data: any = {};
    let approvalAffecting = false;

    if (body.title !== undefined && body.title !== existing.title) {
      data.title = body.title;
      approvalAffecting = true;
    }
    if (body.format !== undefined && body.format !== existing.format) {
      data.format = body.format;
      approvalAffecting = true;
    }
    if (body.target_platforms !== undefined) {
      const next = normalizePlatforms(body.target_platforms);
      const prev = normalizePlatforms(existing.targetPlatforms);
      if (next.join(',') !== prev.join(',')) {
        data.targetPlatforms = body.target_platforms;
        approvalAffecting = true;
      }
    }
    if (body.business_segment !== undefined) {
      data.businessSegment = body.business_segment;
    }
    if (body.scheduled_for !== undefined) {
      const next = body.scheduled_for ? new Date(body.scheduled_for) : null;
      const prev = existing.scheduledFor ? new Date(existing.scheduledFor) : null;
      if ((next?.getTime() ?? null) !== (prev?.getTime() ?? null)) {
        data.scheduledFor = next;
        approvalAffecting = true;
      }
    }
    if (body.priority !== undefined) data.priority = body.priority;
    if (body.target_url !== undefined) {
      const next = body.target_url || null;
      if ((existing.targetUrl || null) !== next) {
        data.targetUrl = next;
        approvalAffecting = true;
      }
    }
    if (body.status !== undefined && String(body.status).toLowerCase() === 'archived') {
      data.status = 'ARCHIVED';
    }

    if (Object.keys(data).length > 0) {
      await db.contentItem.update({ where: { id: existing.id }, data });
    }

    let mediaAttached = false;
    if (body.media_url !== undefined) {
      if (body.media_url) {
        const mediaType = inferMediaType(body.media_url, body.media_type);
        await attachExternalMedia(
          existing.id,
          existing.versions[0]?.id,
          body.media_url,
          mediaType,
          req.user!.id
        );
        mediaAttached = true;
      }
      approvalAffecting = true;
    }

    if (approvalAffecting || String(body.status || '').toLowerCase() === 'draft') {
      await invalidateContentApproval(
        existing.id,
        String(body.status || '').toLowerCase() === 'draft'
          ? 'status reset to draft'
          : mediaAttached
            ? 'media attached by URL'
            : 'content/url/schedule/platform changed',
        req.user!.id
      );
    }

    const item = await db.contentItem.findUnique({ where: { id: existing.id }, include: ITEM_INCLUDE });
    res.json({ item });
  }
);

// ---------- Content Versions ----------
router.post(
  '/items/:id/versions',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(ContentVersionCreateSchema),
  async (req: AuthenticatedRequest, res) => {
    const contentItemId = req.params.id;
    const body = req.body as z.infer<typeof ContentVersionCreateSchema>;

    const item = await db.contentItem.findUnique({ where: { id: contentItemId } });
    if (!item) return res.status(404).json({ error: 'Content item not found' });

    // Get next version number
    const last = await db.contentVersion.findFirst({
      where: { contentItemId },
      orderBy: { versionNumber: 'desc' },
    });
    const versionNumber = (last?.versionNumber || 0) + 1;

    const version = await db.contentVersion.create({
      data: {
        contentItemId,
        versionNumber,
        hook: body.hook,
        script: body.script,
        imagePrompt: body.image_prompt,
        caption: body.caption,
        hashtags: body.hashtags ?? [],
        youtubeTitle: body.youtube_title,
        youtubeDescription: body.youtube_description,
        facebookCaption: body.facebook_caption,
        instagramCaption: body.instagram_caption,
        linkedinPost: body.linkedin_post,
        cta: body.cta,
        platformMetadata: body.platform_metadata ?? undefined,
        createdBy: req.user!.id,
      },
    });

    if (body.target_url !== undefined) {
      await db.contentItem.update({
        where: { id: contentItemId },
        data: { targetUrl: body.target_url || null },
      });
    }

    // Any edit/new version invalidates earlier approval; a fresh WhatsApp
    // approval must be requested before this can be published.
    await invalidateContentApproval(contentItemId, 'new content version added', req.user!.id);
    await db.contentItem.update({
      where: { id: contentItemId },
      data: { status: 'DRAFT' },
    });

    res.status(201).json({
      version,
      message: 'New version saved. Send it for WhatsApp approval before publishing.',
    });
  }
);

// ---------- Schedule + request approval ----------
async function scheduleContent(
  req: AuthenticatedRequest,
  res: any,
  contentItemId: string,
  body: {
    scheduled_for?: string | null;
    send_for_approval?: boolean;
    whatsapp_to?: string;
  }
) {
  const existing = await db.contentItem.findUnique({
    where: { id: contentItemId },
    include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
  });
  if (!existing) return res.status(404).json({ error: 'Content item not found' });

  const hasScheduleField = Object.prototype.hasOwnProperty.call(body, 'scheduled_for');
  const nextScheduled = hasScheduleField
    ? body.scheduled_for
      ? new Date(body.scheduled_for)
      : null
    : existing.scheduledFor;
  const scheduleChanged =
    hasScheduleField &&
    (nextScheduled?.getTime() ?? null) !== (existing.scheduledFor?.getTime() ?? null);

  if (scheduleChanged) {
    await db.contentItem.update({
      where: { id: contentItemId },
      data: { scheduledFor: nextScheduled },
    });
    await invalidateContentApproval(
      contentItemId,
      nextScheduled ? 'schedule changed' : 'schedule cleared',
      req.user!.id
    );
  }

  let item = await db.contentItem.findUnique({
    where: { id: contentItemId },
    include: {
      versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
      approvals: { where: { decision: 'PENDING' }, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!item) return res.status(404).json({ error: 'Content item not found' });
  const latestVersion = item.versions[0];

  // Is there already a valid approval for the exact current content?
  let alreadyApproved = false;
  if (item.status === 'APPROVED' && latestVersion) {
    const check = await validateApprovalForPublish({ item, version: latestVersion });
    alreadyApproved = check.valid;
  }
  const now = new Date();
  const pending = item.approvals.find(
    (a) => latestVersion && a.contentVersionId === latestVersion.id && a.expiresAt > now
  );

  const shouldRequest =
    body.send_for_approval === true ||
    (body.send_for_approval === undefined && !!item.scheduledFor);

  let approvalResult: Awaited<ReturnType<typeof requestContentApproval>> | null = null;
  let approvalError: string | null = null;

  if (shouldRequest && !alreadyApproved && !pending) {
    if (!latestVersion) {
      if (body.send_for_approval === true) {
        return res.status(400).json({
          error: 'Add the post message first, then send it for WhatsApp approval.',
        });
      }
    } else {
      try {
        approvalResult = await requestContentApproval({
          contentItemId,
          whatsappTo: body.whatsapp_to,
          actorUserId: req.user!.id,
        });
      } catch (err: any) {
        if (err instanceof ApprovalFlowError) {
          if (err.statusCode === 409) {
            // Existing pending request — return it instead of failing the save.
            approvalError = err.message;
          } else {
            return res.status(err.statusCode).json({ error: err.message, ...(err.extra || {}) });
          }
        } else {
          return res.status(500).json({ error: err?.message || 'Failed to request approval' });
        }
      }
    }
  }

  item = await db.contentItem.findUnique({ where: { id: contentItemId }, include: ITEM_INCLUDE });
  const latestPending = (item?.approvals || []).find(
    (a) =>
      a.decision === 'PENDING' &&
      new Date(a.expiresAt) > new Date() &&
      (!latestVersion || a.contentVersionId === latestVersion.id)
  );

  const approvalRequested = !!approvalResult;
  const sent = approvalResult?.sendResult.success === true;
  let message: string;
  if (approvalRequested) {
    message = sent
      ? approvalResult!.mock
        ? 'Approval request created in MOCK WhatsApp mode (simulated, not delivered to a real phone). Approve it on the Approvals page.'
        : 'WhatsApp approval request sent to the owner. The post publishes only after approval.'
      : `Failed to send WhatsApp approval request: ${approvalResult!.sendResult.error || 'unknown error'}`;
  } else if (alreadyApproved) {
    message = 'Schedule saved. Existing owner approval is still valid for this exact content.';
  } else if (latestPending) {
    message = 'Schedule saved. A WhatsApp approval request is already pending for this content.';
  } else if (scheduleChanged) {
    message = 'Schedule saved. Previous approval was cleared. Send it for WhatsApp approval before publishing.';
  } else if (!item?.scheduledFor) {
    message = 'Schedule cleared.';
  } else {
    message = 'Schedule saved.';
  }

  res.json({
    item,
    approvalRequested,
    approval: approvalResult
      ? {
          approvalId: approvalResult.approvalId,
          expiresAt: approvalResult.expiresAt,
          sent,
          mock: approvalResult.mock,
          provider: approvalResult.provider,
          error: approvalResult.sendResult.error,
        }
      : null,
    pendingApprovalId: latestPending?.id || null,
    alreadyApproved,
    scheduleChanged,
    approvalError,
    message,
  });
}

router.post(
  '/items/:id/schedule',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(ContentItemScheduleSchema),
  async (req: AuthenticatedRequest, res) => {
    return scheduleContent(req, res, req.params.id, req.body);
  }
);

router.post(
  '/schedule',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(ContentScheduleSchema),
  async (req: AuthenticatedRequest, res) => {
    return scheduleContent(req, res, req.body.content_item_id, req.body);
  }
);

// ---------- Dashboard stats ----------
router.get(
  '/dashboard-stats',
  authenticate,
  async (_req, res) => {
    const [pending, published, drafts, total] = await Promise.all([
      db.contentItem.count({ where: { status: 'PENDING_APPROVAL' } }),
      db.contentItem.count({ where: { status: 'PUBLISHED' } }),
      db.contentItem.count({ where: { status: 'DRAFT' } }),
      db.contentItem.count(),
    ]);
    res.json([
      { title: 'Pending Approvals', value: pending },
      { title: 'Published', value: published },
      { title: 'Drafts', value: drafts },
      { title: 'Total Content', value: total },
    ]);
  }
);

// ---------- Recent content ----------
router.get(
  '/recent',
  authenticate,
  validateQuery(z.object({ limit: z.string().optional() })),
  async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 5, 50);
    const items = await db.contentItem.findMany({
      take: limit,
      orderBy: { updatedAt: 'desc' },
      include: {
        topic: { select: { id: true, title: true } },
        versions: { take: 1, orderBy: { versionNumber: 'desc' } },
      },
    });
    res.json(items);
  }
);

export default router;
