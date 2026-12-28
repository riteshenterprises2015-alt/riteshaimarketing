import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { isKnownVideoPageUrl } from '../../lib/video-url';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody, validateQuery, validateParams } from '../../middleware/validation';
import {
  ContentTopicSchema,
  ContentTopicUpdateSchema,
  ContentItemCreateSchema,
  ContentItemUpdateSchema,
  ContentItemEditSchema,
  ContentItemScheduleSchema,
  ContentScheduleSchema,
  ContentScheduleQuerySchema,
  ContentVersionCreateSchema,
} from '../../shared';
import {
  ApprovalFlowError,
  ensureDraftRevisionForEdit,
  invalidateContentApproval,
  normalizePlatforms,
  requestContentApproval,
  validateApprovalForPublish,
} from '../../services/content-approval';
import { runScheduledPublishing } from '../../services/scheduled-publishing';
import { readWhatsAppApprovalMode } from '../../services/integrations';

const router = Router();

/** Social account fields that are safe to show in dashboard previews (never tokens). */
const SAFE_ACCOUNT_SELECT = {
  id: true,
  platform: true,
  accountName: true,
  accountId: true,
  pageId: true,
  profilePictureUrl: true,
  instagramAccountUsername: true,
  isVerified: true,
  isActive: true,
  userId: true,
} as const;

const ITEM_INCLUDE = {
  topic: true,
  creator: { select: { id: true, fullName: true, email: true, role: true } },
  versions: { orderBy: { versionNumber: 'asc' as const } },
  approvals: { orderBy: { createdAt: 'desc' as const } },
  media: { orderBy: { createdAt: 'desc' as const } },
  publishedContent: {
    orderBy: { createdAt: 'desc' as const },
    include: { socialAccount: { select: SAFE_ACCOUNT_SELECT } },
  },
};

/**
 * Which connected account will publish each social platform, following the
 * scheduled-cron rule: creator's own active account first, then an active
 * owner account, then (manual-only) the current user's account.
 */
async function getPreviewAccounts(currentUserId: string, creatorId: string | null | undefined) {
  const accounts = await db.socialAccount.findMany({
    where: { isActive: true },
    orderBy: { updatedAt: 'desc' },
    select: { ...SAFE_ACCOUNT_SELECT, user: { select: { id: true, role: true } } },
  });

  const result: any[] = [];
  for (const platform of ['facebook', 'instagram', 'youtube', 'linkedin']) {
    const candidates = accounts.filter((a) => String(a.platform).toLowerCase() === platform);
    if (candidates.length === 0) continue;
    const creatorAccount = creatorId
      ? candidates.find((a) => a.userId === creatorId)
      : undefined;
    const ownerAccount = candidates.find((a) => String(a.user?.role || '').toUpperCase() === 'OWNER');
    const currentAccount = candidates.find((a) => a.userId === currentUserId);
    const pick = creatorAccount || ownerAccount || currentAccount;
    if (!pick) continue;
    const { user: _user, ...safe } = pick;
    result.push({
      ...safe,
      platform,
      source: pick === creatorAccount ? 'creator' : pick === ownerAccount ? 'owner' : 'current_user',
      canAutoPublish: pick === creatorAccount || pick === ownerAccount,
      canManualPublish: pick.userId === currentUserId,
    });
  }
  return result;
}

const PATCHABLE_STATUSES = new Set(['draft', 'archived']);

function inferMediaType(url: string, explicit?: 'image' | 'video'): 'image' | 'video' {
  if (explicit) return explicit;
  return /\.(mp4|mov|webm|m4v|ogv)(\?|#|$)/i.test(url) || isKnownVideoPageUrl(url)
    ? 'video'
    : 'image';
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

router.patch(
  '/topics/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(ContentTopicUpdateSchema),
  async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const body = req.body as z.infer<typeof ContentTopicUpdateSchema>;
    const existing = await db.contentTopic.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Topic not found' });

    const data: Record<string, any> = {};
    if (body.title !== undefined) data.title = body.title;
    if (body.category !== undefined) data.category = body.category;
    if (body.description !== undefined) data.description = body.description;
    if (body.business_segment !== undefined) data.businessSegment = body.business_segment;
    if (body.keywords !== undefined) data.keywords = body.keywords;
    if (body.is_active !== undefined) data.isActive = body.is_active;
    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'No topic changes provided' });
    }

    const topic = await db.contentTopic.update({ where: { id }, data });
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'content_topic_updated',
        resourceType: 'content_topic',
        resourceId: id,
        details: { fields: Object.keys(data), title: topic.title },
      },
    });
    res.json({ topic });
  }
);

router.delete(
  '/topics/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid() })),
  async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const existing = await db.contentTopic.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Topic not found' });

    // Content items linked to this topic are kept and moved to Standalone
    // content (topicId = null) so nothing is lost when a topic is deleted.
    const result = await db.$transaction(async (tx: any) => {
      const unlinked = await tx.contentItem.updateMany({
        where: { topicId: id },
        data: { topicId: null },
      });
      await tx.contentTopic.delete({ where: { id } });
      return unlinked;
    });
    const unlinkedCount = Number(result?.count || 0);

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'content_topic_deleted',
        resourceType: 'content_topic',
        resourceId: id,
        details: { title: existing.title, unlinkedContent: unlinkedCount },
      },
    });
    res.json({
      deleted: true,
      id,
      unlinkedContent: unlinkedCount,
      message: 'Topic deleted. Its content was moved to Standalone content.',
    });
  }
);

// ---------- Topic-wise overview (content hub) ----------
router.get(
  '/topics/overview',
  authenticate,
  async (_req: AuthenticatedRequest, res) => {
    const itemSelect = {
      id: true,
      title: true,
      format: true,
      status: true,
      targetPlatforms: true,
      scheduledFor: true,
      publishedAt: true,
      updatedAt: true,
    } as const;
    const [topics, standaloneCount, standaloneRecent] = await Promise.all([
      db.contentTopic.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { contentItems: true } },
          contentItems: {
            orderBy: { updatedAt: 'desc' },
            take: 4,
            select: itemSelect,
          },
        },
      }),
      db.contentItem.count({ where: { topicId: null, status: { not: 'ARCHIVED' } } }),
      db.contentItem.findMany({
        where: { topicId: null, status: { not: 'ARCHIVED' } },
        orderBy: { updatedAt: 'desc' },
        take: 4,
        select: itemSelect,
      }),
    ]);
    res.json({
      topics: topics.map((t) => ({
        id: t.id,
        title: t.title,
        category: t.category,
        description: t.description,
        contentCount: t._count?.contentItems ?? 0,
        recentItems: t.contentItems || [],
      })),
      standalone: {
        contentCount: standaloneCount,
        recentItems: standaloneRecent,
      },
    });
  }
);

// ---------- Content Items ----------
router.get(
  '/items',
  authenticate,
  validateQuery(
    z.object({
      status: z.string().optional(),
      topicId: z.union([z.string().uuid(), z.literal('none')]).optional(),
      segment: z.string().optional(),
      format: z.string().optional(),
      search: z.string().optional(),
      q: z.string().optional(),
      limit: z.string().optional(),
      page: z.string().optional(),
    })
  ),
  async (req: AuthenticatedRequest, res) => {
    const { status, topicId, segment, format, search, q, limit, page } = req.query as any;
    const where: any = {};
    if (status) {
      const upper = String(status).toUpperCase();
      if (['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'MODIFICATION_REQUESTED', 'PUBLISHED', 'FAILED', 'ARCHIVED'].includes(upper)) {
        where.status = upper;
      }
    }
    // Archived content is hidden from the default library/schedule views; it
    // is only returned when ARCHIVED status is explicitly requested.
    if (!where.status) where.status = { not: 'ARCHIVED' };
    if (topicId) where.topicId = topicId === 'none' ? null : topicId;
    if (segment) where.businessSegment = segment;
    if (format) where.format = format;
    const searchTerm = String(search ?? q ?? '').trim();
    if (searchTerm) {
      // Case-insensitive search across the item title, its topic and its text.
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        {
          OR: [
            { title: { contains: searchTerm, mode: 'insensitive' } },
            { topic: { title: { contains: searchTerm, mode: 'insensitive' } } },
            { versions: { some: { caption: { contains: searchTerm, mode: 'insensitive' } } } },
            { versions: { some: { hook: { contains: searchTerm, mode: 'insensitive' } } } },
            { versions: { some: { facebookCaption: { contains: searchTerm, mode: 'insensitive' } } } },
            { versions: { some: { instagramCaption: { contains: searchTerm, mode: 'insensitive' } } } },
          ],
        },
      ];
    }

    // Backwards compatible: callers that do not send `page` still get the old
    // single-shot list (default 200, old max 500). Paginated callers get a
    // smaller default page (20) plus total/totalPages metadata.
    const pageNum = Math.max(1, Math.floor(Number(page) || 1));
    const requestedLimit = Number(limit);
    const limitNum = Math.min(
      Math.max(1, Math.floor(requestedLimit || (page ? 20 : 200))),
      500
    );

    const [items, total] = await Promise.all([
      db.contentItem.findMany({
        where,
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
        include: {
          topic: true,
          creator: { select: { id: true, fullName: true, email: true, role: true } },
          versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
          approvals: { orderBy: { createdAt: 'desc' }, take: 1 },
          media: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      }),
      db.contentItem.count({ where }),
    ]);
    res.json({
      items,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
      hasMore: pageNum * limitNum < total,
    });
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
    const previewAccounts = full
      ? await getPreviewAccounts(req.user!.id, full.createdBy)
      : [];
    res.status(201).json({
      item: full ? { ...full, previewAccounts } : full || item,
    });
  }
);

router.get(
  '/items/:id',
  authenticate,
  validateParams(z.object({ id: z.string().uuid() })),
  async (req: AuthenticatedRequest, res) => {
    const item = await db.contentItem.findUnique({
      where: { id: req.params.id },
      include: ITEM_INCLUDE,
    });
    if (!item) return res.status(404).json({ error: 'Content item not found' });
    const previewAccounts = await getPreviewAccounts(req.user!.id, item.createdBy);
    res.json({ item: { ...item, previewAccounts } });
  }
);

/**
 * DELETE /api/content/items/:id
 * Drafts / never-published items are deleted permanently together with their
 * own versions, media and approvals. Content that is already live or has any
 * publish history is NEVER hard-deleted: its history, metrics and leads stay
 * intact and it is archived (hidden from active content) instead.
 */
router.delete(
  '/items/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid() })),
  async (req: AuthenticatedRequest, res) => {
    const existing = await db.contentItem.findUnique({
      where: { id: req.params.id },
      include: {
        publishedContent: {
          select: { id: true, status: true, externalPostId: true },
        },
      },
    });
    if (!existing) return res.status(404).json({ error: 'Content item not found' });

    const hasPublishHistory =
      existing.status === 'PUBLISHED' ||
      existing.publishedContent.some(
        (p) => String(p.status || '').toUpperCase() === 'PUBLISHED' || Boolean(p.externalPostId)
      ) ||
      existing.publishedContent.length > 0;

    if (hasPublishHistory) {
      const archived = await db.contentItem.update({
        where: { id: existing.id },
        data: {
          status: 'ARCHIVED',
          approvedVersionId: null,
          approvedAt: null,
          approvedBy: null,
          approvalExpiresAt: null,
        },
      });
      // Expire any pending approval so archived content can never be published.
      await db.approval
        .updateMany({
          where: { contentItemId: existing.id, decision: 'PENDING' },
          data: { decision: 'EXPIRED' },
        })
        .catch(() => undefined);
      await db.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'content_archive',
          resourceType: 'content_item',
          resourceId: existing.id,
          details: {
            title: existing.title,
            previousStatus: existing.status,
            publishHistoryRows: existing.publishedContent.length,
          },
        },
      });
      return res.json({
        deleted: false,
        archived: true,
        item: { id: archived.id, status: archived.status },
        message:
          'Ye content publish ho chuka hai, isliye delete nahi kiya — archive kar diya gaya. Live post, uske metrics aur publish history safe hain.',
      });
    }

    await db.$transaction(async (tx) => {
      await tx.approval.deleteMany({ where: { contentItemId: existing.id } });
      await tx.generatedMedia.deleteMany({ where: { contentItemId: existing.id } });
      await tx.contentVersion.deleteMany({ where: { contentItemId: existing.id } });
      await tx.contentItem.delete({ where: { id: existing.id } });
    });
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'content_delete',
        resourceType: 'content_item',
        resourceId: existing.id,
        details: { title: existing.title, format: existing.format, topicId: existing.topicId },
      },
    });
    res.json({
      deleted: true,
      archived: false,
      item: { id: existing.id, status: 'DELETED' },
      message: 'Content delete ho gaya.',
    });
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
    if (body.media_url !== undefined) approvalAffecting = true;

    const resetToDraft = String(body.status || '').toLowerCase() === 'draft';
    const isLiveLike = existing.status === 'PUBLISHED' || existing.status === 'ARCHIVED';

    // For already-live content, any publish-affecting setting change creates a
    // fresh DRAFT revision first so the live post history stays intact.
    let revision: Awaited<ReturnType<typeof ensureDraftRevisionForEdit>> | null = null;
    if ((approvalAffecting || resetToDraft) && isLiveLike) {
      revision = await ensureDraftRevisionForEdit(
        existing.id,
        req.user!.id,
        body.media_url ? 'external media attached by URL' : 'content settings changed'
      );
    }

    if (Object.keys(data).length > 0) {
      await db.contentItem.update({ where: { id: existing.id }, data });
    }

    let mediaAttached = false;
    if (body.media_url !== undefined && body.media_url) {
      const mediaType = inferMediaType(body.media_url, body.media_type);
      if (!revision) {
        revision = await ensureDraftRevisionForEdit(
          existing.id,
          req.user!.id,
          'external media attached by URL'
        );
      }
      await attachExternalMedia(
        existing.id,
        revision.versionId,
        body.media_url,
        mediaType,
        req.user!.id
      );
      mediaAttached = true;
    }

    if (approvalAffecting || resetToDraft) {
      await invalidateContentApproval(
        existing.id,
        resetToDraft
          ? 'status reset to draft'
          : mediaAttached
            ? 'media attached by URL'
            : 'content/url/schedule/platform changed',
        req.user!.id
      );
    }

    const item = await db.contentItem.findUnique({ where: { id: existing.id }, include: ITEM_INCLUDE });
    const previewAccounts = item
      ? await getPreviewAccounts(req.user!.id, item.createdBy)
      : [];
    res.json({
      item: item ? { ...item, previewAccounts } : item,
      createdRevision: !!revision?.createdRevision,
      revisionVersionNumber:
        item?.versions?.length ? Math.max(...item.versions.map((v) => v.versionNumber)) : null,
    });
  }
);

// ---------- Full Content Edit (post + latest version + per-platform captions) ----------
const VERSION_TEXT_FIELDS: Array<{
  bodyKey: keyof z.infer<typeof ContentItemEditSchema>;
  column: string;
  label: string;
}> = [
  { bodyKey: 'hook', column: 'hook', label: 'Hook' },
  { bodyKey: 'script', column: 'script', label: 'Script' },
  { bodyKey: 'image_prompt', column: 'imagePrompt', label: 'Image prompt' },
  { bodyKey: 'caption', column: 'caption', label: 'Caption' },
  { bodyKey: 'cta', column: 'cta', label: 'CTA' },
  { bodyKey: 'youtube_title', column: 'youtubeTitle', label: 'YouTube title' },
  { bodyKey: 'youtube_description', column: 'youtubeDescription', label: 'YouTube description' },
  { bodyKey: 'facebook_caption', column: 'facebookCaption', label: 'Facebook caption' },
  { bodyKey: 'instagram_caption', column: 'instagramCaption', label: 'Instagram caption' },
  { bodyKey: 'linkedin_post', column: 'linkedinPost', label: 'LinkedIn post' },
];

function normalizeOptionalText(value: any): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value);
  return text.trim() === '' ? null : text;
}

function normalizeTagList(value: any): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((tag) => String(tag || '').trim()).filter(Boolean)));
}

function sameTagSet(a: any, b: string[]): boolean {
  const left = normalizeTagList(a).slice().sort();
  const right = b.slice().sort();
  return left.length === right.length && left.every((tag, i) => tag === right[i]);
}

/**
 * PATCH /api/content/items/:id/edit
 * Edit a post's text, per-platform captions, URL, platforms and schedule in one
 * call. Any change that affects what would be published clears earlier approval.
 * For already PUBLISHED/ARCHIVED items, publishable changes create a new DRAFT
 * revision (vN+1) so the live post is never altered silently.
 */
router.patch(
  '/items/:id/edit',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(ContentItemEditSchema),
  async (req: AuthenticatedRequest, res) => {
    const body = req.body as z.infer<typeof ContentItemEditSchema>;
    const existing = await db.contentItem.findUnique({
      where: { id: req.params.id },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!existing) return res.status(404).json({ error: 'Content item not found' });

    const latest = existing.versions[0] || null;
    const isLiveLike = existing.status === 'PUBLISHED' || existing.status === 'ARCHIVED';

    const itemData: Record<string, any> = {};
    const itemChanges: string[] = [];
    let approvalRelevantItemChange = false;
    let titleChanged = false;
    let formatChanged = false;

    if (body.title !== undefined && body.title !== existing.title) {
      itemData.title = body.title;
      itemChanges.push('title');
      titleChanged = true;
    }
    if (body.format !== undefined && body.format !== existing.format) {
      itemData.format = body.format;
      itemChanges.push('format');
      formatChanged = true;
    }
    if (body.business_segment !== undefined && body.business_segment !== existing.businessSegment) {
      itemData.businessSegment = body.business_segment;
      itemChanges.push('segment');
    }
    if (body.priority !== undefined && body.priority !== existing.priority) {
      itemData.priority = body.priority;
      itemChanges.push('priority');
    }
    if (body.target_platforms !== undefined) {
      const nextPlatforms = normalizePlatforms(body.target_platforms);
      const prevPlatforms = normalizePlatforms(existing.targetPlatforms);
      if (nextPlatforms.join(',') !== prevPlatforms.join(',')) {
        itemData.targetPlatforms = body.target_platforms;
        itemChanges.push('platforms');
        approvalRelevantItemChange = true;
      }
    }
    if (body.target_url !== undefined) {
      const nextUrl = body.target_url || null;
      if ((existing.targetUrl || null) !== nextUrl) {
        itemData.targetUrl = nextUrl;
        itemChanges.push(nextUrl ? 'target URL' : 'target URL removed');
        approvalRelevantItemChange = true;
      }
    }
    let scheduleChanged = false;
    if (body.scheduled_for !== undefined) {
      const nextDate = body.scheduled_for ? new Date(body.scheduled_for) : null;
      if ((nextDate?.getTime() ?? null) !== (existing.scheduledFor?.getTime() ?? null)) {
        itemData.scheduledFor = nextDate;
        itemChanges.push(nextDate ? 'schedule' : 'schedule cleared');
        approvalRelevantItemChange = true;
        scheduleChanged = true;
      }
    }

    // Version-level changes compared against the latest version.
    const versionPatch: Record<string, any> = {};
    const versionChanges: string[] = [];
    for (const field of VERSION_TEXT_FIELDS) {
      const raw = (body as any)[field.bodyKey];
      if (raw === undefined) continue;
      const nextValue = normalizeOptionalText(raw);
      const prevValue = latest ? normalizeOptionalText((latest as any)[field.column]) : null;
      if (nextValue !== prevValue) {
        versionPatch[field.column] = nextValue;
        versionChanges.push(field.label);
      }
    }
    let hashtagsPatch: string[] | undefined;
    if (body.hashtags !== undefined) {
      const nextTags = normalizeTagList(body.hashtags);
      if (!sameTagSet(latest?.hashtags, nextTags)) {
        hashtagsPatch = nextTags;
        versionChanges.push('hashtags');
      }
    }
    const versionChanged = versionChanges.length > 0;

    if (itemChanges.length === 0 && !versionChanged) {
      const unchanged = await db.contentItem.findUnique({
        where: { id: existing.id },
        include: ITEM_INCLUDE,
      });
      const previewAccounts = unchanged
        ? await getPreviewAccounts(req.user!.id, unchanged.createdBy)
        : [];
      return res.json({
        item: unchanged ? { ...unchanged, previewAccounts } : unchanged,
        mode: 'unchanged',
        changedFields: [],
        approvalCleared: false,
        message: 'No changes to save.',
      });
    }

    let mode: 'updated_version' | 'updated_item' | 'updated_metadata' | 'new_version' = 'updated_item';
    let approvalCleared = false;
    let revisionVersionNumber: number | null = latest?.versionNumber ?? null;
    let finalVersionId: string | null = latest?.id ?? null;

    if (isLiveLike) {
      if (versionChanged || approvalRelevantItemChange || titleChanged || formatChanged) {
        // Apply metadata first; the schedule is applied explicitly after the
        // revision helper so a newly chosen future schedule is preserved.
        const { scheduledFor: pendingSchedule, ...metadataOnly } = itemData;
        if (Object.keys(metadataOnly).length > 0) {
          await db.contentItem.update({ where: { id: existing.id }, data: metadataOnly });
        }
        const reason = [...itemChanges, ...versionChanges].join(', ') || 'content edited';
        const revision = await ensureDraftRevisionForEdit(existing.id, req.user!.id, `content edited: ${reason}`);
        finalVersionId = revision.versionId;
        revisionVersionNumber = revision.versionNumber;

        if (versionChanged) {
          const data: Record<string, any> = { ...versionPatch };
          if (hashtagsPatch !== undefined) data.hashtags = hashtagsPatch;
          if (revision.versionId) {
            await db.contentVersion.update({ where: { id: revision.versionId }, data });
          } else {
            const created = await db.contentVersion.create({
              data: {
                contentItemId: existing.id,
                versionNumber: 1,
                createdBy: req.user!.id,
                ...data,
              },
            });
            finalVersionId = created.id;
            revisionVersionNumber = 1;
            await db.contentItem.update({
              where: { id: existing.id },
              data: {
                status: 'DRAFT',
                approvedVersionId: null,
                approvedAt: null,
                approvedBy: null,
                approvalExpiresAt: null,
                rejectionReason: null,
              },
            });
          }
        }
        if (scheduleChanged) {
          await db.contentItem.update({
            where: { id: existing.id },
            data: { scheduledFor: pendingSchedule ?? null },
          });
        }
        mode = 'new_version';
        approvalCleared = true;
      } else if (Object.keys(itemData).length > 0) {
        await db.contentItem.update({ where: { id: existing.id }, data: itemData });
        mode = 'updated_metadata';
      }
    } else {
      if (Object.keys(itemData).length > 0) {
        await db.contentItem.update({ where: { id: existing.id }, data: itemData });
      }
      if (versionChanged) {
        const data: Record<string, any> = { ...versionPatch };
        if (hashtagsPatch !== undefined) data.hashtags = hashtagsPatch;
        if (latest) {
          await db.contentVersion.update({ where: { id: latest.id }, data });
          finalVersionId = latest.id;
        } else {
          const created = await db.contentVersion.create({
            data: {
              contentItemId: existing.id,
              versionNumber: 1,
              createdBy: req.user!.id,
              ...data,
            },
          });
          finalVersionId = created.id;
          revisionVersionNumber = 1;
        }
      }
      const approvalAffecting =
        approvalRelevantItemChange || versionChanged || titleChanged || formatChanged;
      if (approvalAffecting) {
        const reason = [...itemChanges, ...versionChanges].join(', ') || 'content edited';
        const invalidation = await invalidateContentApproval(
          existing.id,
          `content edited: ${reason}`,
          req.user!.id
        );
        approvalCleared = invalidation.invalidated;
        mode = versionChanged ? 'updated_version' : 'updated_item';
      } else {
        mode = 'updated_metadata';
      }
    }

    const changedFields = [...itemChanges, ...versionChanges];
    let message: string;
    if (mode === 'new_version') {
      message = `Changes saved as new version v${revisionVersionNumber ?? '?'} (DRAFT). The earlier live post stays unchanged. Old approval was cleared — send the new version for WhatsApp approval, then schedule or publish it.`;
    } else if (mode === 'updated_version' || mode === 'updated_item') {
      message = approvalCleared
        ? `Changes saved (${changedFields.join(', ')}). Earlier approval was cleared — send the updated content for a fresh WhatsApp approval before publishing.`
        : `Changes saved (${changedFields.join(', ')}).`;
    } else {
      message = `Details saved (${changedFields.join(', ')}).`;
    }

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'content_edit',
        resourceType: 'content_item',
        resourceId: existing.id,
        details: {
          mode,
          itemChanges,
          versionChanges,
          approvalCleared,
          versionId: finalVersionId,
          versionNumber: revisionVersionNumber,
        },
      },
    });

    const item = await db.contentItem.findUnique({ where: { id: existing.id }, include: ITEM_INCLUDE });
    const previewAccounts = item
      ? await getPreviewAccounts(req.user!.id, item.createdBy)
      : [];
    res.json({
      item: item ? { ...item, previewAccounts } : item,
      mode,
      changedFields,
      approvalCleared,
      versionId: finalVersionId,
      versionNumber: revisionVersionNumber,
      message,
    });
  }
);

/**
 * DELETE /api/content/items/:id/media/:mediaId
 * Detach/remove one image or video from a content item. Clears earlier approval
 * because the media that would be published has changed.
 */
router.delete(
  '/items/:id/media/:mediaId',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid(), mediaId: z.string().uuid() })),
  async (req: AuthenticatedRequest, res) => {
    const media = await db.generatedMedia.findFirst({
      where: { id: req.params.mediaId, contentItemId: req.params.id },
    });
    if (!media) return res.status(404).json({ error: 'Media not found on this content item' });

    // On already-live content, removing media creates a fresh DRAFT revision so
    // the live post stays untouched and the next publish needs a new approval.
    const revision = await ensureDraftRevisionForEdit(
      req.params.id,
      req.user!.id,
      'media removed'
    );
    await db.generatedMedia.delete({ where: { id: media.id } });
    const invalidation = await invalidateContentApproval(
      req.params.id,
      'media removed',
      req.user!.id
    );
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'media_remove',
        resourceType: 'generated_media',
        resourceId: media.id,
        details: {
          contentItemId: req.params.id,
          mediaType: media.mediaType,
          provider: media.provider,
          approvalCleared: invalidation.invalidated || revision.createdRevision,
        },
      },
    });

    const item = await db.contentItem.findUnique({
      where: { id: req.params.id },
      include: ITEM_INCLUDE,
    });
    const previewAccounts = item
      ? await getPreviewAccounts(req.user!.id, item.createdBy)
      : [];
    res.json({
      item: item ? { ...item, previewAccounts } : item,
      approvalCleared: invalidation.invalidated || revision.createdRevision,
      createdRevision: revision.createdRevision,
      message: revision.createdRevision
        ? `Media removed. New DRAFT version v${revision.versionNumber ?? ''} created — the earlier live post stays unchanged. Send the new version for fresh WhatsApp approval before publishing.`
        : 'Media removed. Earlier approval was cleared — send for a fresh WhatsApp approval before publishing.',
    });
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

  let createdRevision = false;
  let revisionVersionNumber: number | null = null;
  if (scheduleChanged) {
    // Changing the schedule of already-live content starts a fresh DRAFT
    // revision so the live post stays untouched and needs new approval.
    if (existing.status === 'PUBLISHED' || existing.status === 'ARCHIVED') {
      const revision = await ensureDraftRevisionForEdit(
        contentItemId,
        req.user!.id,
        nextScheduled ? 'schedule changed' : 'schedule cleared'
      );
      createdRevision = revision.createdRevision;
      revisionVersionNumber = revision.versionNumber;
    }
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

  // Manual WhatsApp approval mode: scheduling never auto-creates/sends a
  // request. Only an explicit "send for approval" click creates the pending
  // manual request (via requestContentApproval's manual path, no API call).
  let manualApprovalSkipped = false;
  if (shouldRequest && !alreadyApproved && !pending && body.send_for_approval !== true) {
    let mode: 'auto' | 'manual' = 'manual';
    try {
      mode = await readWhatsAppApprovalMode();
    } catch {
      mode = 'manual';
    }
    manualApprovalSkipped = mode === 'manual';
  }

  if (shouldRequest && !manualApprovalSkipped && !alreadyApproved && !pending) {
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
  if (createdRevision) {
    message = `Schedule saved as a new DRAFT version${revisionVersionNumber ? ` (v${revisionVersionNumber})` : ''} — the earlier live post stays unchanged. Send the new version for a fresh WhatsApp approval before publishing.`;
  } else if (approvalRequested) {
    message = sent
      ? approvalResult!.manual
        ? 'Manual WhatsApp approval request created. No automatic WhatsApp message was sent — open the item to copy the code/message and send it from your own WhatsApp, then Approve it on the website.'
        : approvalResult!.mock
          ? 'Approval request created in MOCK WhatsApp mode (simulated, not delivered to a real phone). Approve it on the Approvals page.'
          : 'WhatsApp approval request sent to the owner. The post publishes only after approval.'
      : `Failed to send WhatsApp approval request: ${approvalResult!.sendResult.error || 'unknown error'}`;
  } else if (manualApprovalSkipped) {
    message =
      'Schedule saved. Manual WhatsApp approval mode is active, so no automatic request was sent — open the content item and use Create manual approval request, send it from your own WhatsApp, then approve it on the website before it can publish.';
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

  const previewAccounts = item
    ? await getPreviewAccounts(req.user!.id, item.createdBy)
    : [];

  res.json({
    item: item ? { ...item, previewAccounts } : item,
    approvalRequested,
    approval: approvalResult
      ? {
          approvalId: approvalResult.approvalId,
          expiresAt: approvalResult.expiresAt,
          sent,
          mock: approvalResult.mock,
          manual: approvalResult.manual,
          approvalCode: approvalResult.approvalCode,
          manualMessage: approvalResult.manualMessage,
          whatsappUrl: approvalResult.whatsappUrl,
          provider: approvalResult.provider,
          error: approvalResult.sendResult.error,
        }
      : null,
    manualApprovalSkipped,
    pendingApprovalId: latestPending?.id || null,
    alreadyApproved,
    scheduleChanged,
    createdRevision,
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

// ---------- Schedule board (day-wise upcoming / live content) ----------
const SCHEDULE_ITEM_INCLUDE = {
  topic: { select: { id: true, title: true } },
  creator: { select: { id: true, fullName: true, email: true, role: true } },
  versions: { orderBy: { versionNumber: 'asc' as const } },
  approvals: { orderBy: { createdAt: 'desc' as const }, take: 8 },
  media: { orderBy: { createdAt: 'desc' as const }, take: 6 },
  publishedContent: {
    orderBy: { createdAt: 'desc' as const },
    take: 20,
    include: { socialAccount: { select: SAFE_ACCOUNT_SELECT } },
  },
};

/**
 * GET /api/content/schedule?from=ISO&to=ISO
 * Day-wise schedule data: items scheduled or published in the window (plus
 * published rows, latest version, media & approvals for live-style previews)
 * and drafts that still need a schedule.
 */
router.get(
  '/schedule',
  authenticate,
  validateQuery(ContentScheduleQuerySchema),
  async (req: AuthenticatedRequest, res) => {
    const { from, to } = req.query as { from?: string; to?: string };
    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;
    const rangeFilter: Record<string, Date> = {};
    if (fromDate) rangeFilter.gte = fromDate;
    if (toDate) rangeFilter.lte = toDate;
    const hasRange = Object.keys(rangeFilter).length > 0;

    const items = await db.contentItem.findMany({
      where: {
        status: { not: 'ARCHIVED' },
        OR: [
          { scheduledFor: { not: null, ...(hasRange ? rangeFilter : {}) } },
          { publishedAt: { not: null, ...(hasRange ? rangeFilter : {}) } },
        ],
      },
      include: SCHEDULE_ITEM_INCLUDE,
      orderBy: [{ scheduledFor: 'asc' as const }, { publishedAt: 'desc' as const }],
      take: 400,
    });

    const unscheduled = await db.contentItem.findMany({
      where: {
        scheduledFor: null,
        publishedAt: null,
        status: { notIn: ['PUBLISHED', 'ARCHIVED'] },
      },
      include: {
        topic: { select: { id: true, title: true } },
        versions: { orderBy: { versionNumber: 'asc' as const } },
        approvals: { orderBy: { createdAt: 'desc' as const }, take: 2 },
        media: { orderBy: { createdAt: 'desc' as const }, take: 1 },
      },
      orderBy: [{ updatedAt: 'desc' as const }],
      take: 100,
    });

    // Attach which connected account will publish each platform (same rule as
    // the scheduled cron) so the web previews show the real target account.
    const accountsCache = new Map<string, any[]>();
    const withAccounts = async <T extends { createdBy?: string | null }>(rows: T[]) => {
      const result: any[] = [];
      for (const row of rows) {
        const key = row.createdBy || '__none__';
        if (!accountsCache.has(key)) {
          accountsCache.set(key, await getPreviewAccounts(req.user!.id, row.createdBy));
        }
        result.push({ ...row, previewAccounts: accountsCache.get(key) });
      }
      return result;
    };

    const [itemsWithAccounts, unscheduledWithAccounts] = await Promise.all([
      withAccounts(items),
      withAccounts(unscheduled),
    ]);

    res.json({
      items: itemsWithAccounts,
      unscheduled: unscheduledWithAccounts,
      summary: {
        ...summarizeSchedule(items),
        unscheduled: unscheduledWithAccounts.length,
      },
      window: {
        from: fromDate ? fromDate.toISOString() : null,
        to: toDate ? toDate.toISOString() : null,
      },
      generatedAt: new Date().toISOString(),
    });
  }
);

/** IST calendar day key (YYYY-MM-DD) so the report's "din" matches Indian users. */
const IST_DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function istDayKey(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  try {
    return IST_DAY_FORMATTER.format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function itemPrimaryDate(item: any): Date | null {
  const iso =
    String(item?.status || '').toUpperCase() === 'PUBLISHED' && item?.publishedAt
      ? item.publishedAt
      : item?.scheduledFor || item?.publishedAt;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Live ho gaye / baki hain (upcoming) / due pending counts for the schedule board. */
function summarizeSchedule(items: any[], now: Date = new Date()) {
  let live = 0;
  let upcoming = 0;
  let duePending = 0;
  let livePosts = 0;
  let failedPosts = 0;
  for (const item of items) {
    const status = String(item?.status || '').toUpperCase();
    const sched = item?.scheduledFor ? new Date(item.scheduledFor) : null;
    if (status === 'PUBLISHED') live += 1;
    else if (sched && !Number.isNaN(sched.getTime()) && sched.getTime() > now.getTime()) upcoming += 1;
    else if (sched && !Number.isNaN(sched.getTime()) && sched.getTime() <= now.getTime()) duePending += 1;
    for (const pc of item?.publishedContent || []) {
      const ps = String(pc?.status || '').toUpperCase();
      if (ps === 'PUBLISHED') livePosts += 1;
      else if (ps === 'FAILED') failedPosts += 1;
    }
  }
  return { live, upcoming, duePending, livePosts, failedPosts };
}

/**
 * GET /api/content/schedule/report
 * Day-wise schedule report: kitne post hue, kitne live hue, failed hue,
 * views aaye aur kitne lead/order aaye. Views come from the latest synced
 * PlatformMetric of each live post; leads/orders are counted only when a Lead
 * is attributed to that post (sourcePostId = external post id / published id).
 */
router.get(
  '/schedule/report',
  authenticate,
  async (_req: AuthenticatedRequest, res) => {
    const now = new Date();
    const [items, unscheduledCount, leads] = await Promise.all([
      db.contentItem.findMany({
        where: {
          status: { not: 'ARCHIVED' },
          OR: [{ scheduledFor: { not: null } }, { publishedAt: { not: null } }],
        },
        include: {
          topic: { select: { id: true, title: true } },
          publishedContent: {
            include: {
              metrics: { orderBy: { metricDate: 'desc' as const }, take: 1 },
            },
          },
        },
        orderBy: [{ scheduledFor: 'asc' as const }, { publishedAt: 'desc' as const }],
        take: 400,
      }),
      db.contentItem.count({
        where: {
          scheduledFor: null,
          publishedAt: null,
          status: { notIn: ['PUBLISHED', 'ARCHIVED'] },
        },
      }),
      db.lead.findMany({
        where: { sourcePostId: { not: null } },
        select: { id: true, sourcePostId: true, createdAt: true },
        take: 2000,
      }),
    ]);

    const leadsByPost = new Map<string, string[]>();
    for (const lead of leads) {
      const key = String(lead.sourcePostId || '').trim();
      if (!key) continue;
      const list = leadsByPost.get(key) || [];
      list.push(lead.id);
      leadsByPost.set(key, list);
    }

    const dayMap = new Map<
      string,
      {
        date: string;
        scheduled: number;
        published: number;
        livePosts: number;
        failedPosts: number;
        views: number;
        reach: number;
        engagement: number;
        clicks: number;
        leads: number;
      }
    >();
    const dayBucket = (date: string) => {
      if (!dayMap.has(date)) {
        dayMap.set(date, {
          date,
          scheduled: 0,
          published: 0,
          livePosts: 0,
          failedPosts: 0,
          views: 0,
          reach: 0,
          engagement: 0,
          clicks: 0,
          leads: 0,
        });
      }
      return dayMap.get(date)!;
    };

    const entries: any[] = [];
    for (const item of items) {
      const status = String(item.status || '').toUpperCase();
      const primary = itemPrimaryDate(item);
      const dayKey = primary ? istDayKey(primary) : '';
      const bucket: 'live' | 'upcoming' | 'due' | 'other' =
        status === 'PUBLISHED'
          ? 'live'
          : item.scheduledFor && !Number.isNaN(new Date(item.scheduledFor).getTime())
            ? new Date(item.scheduledFor).getTime() > now.getTime()
              ? 'upcoming'
              : 'due'
            : 'other';

      const pubRows = item.publishedContent || [];
      let livePosts = 0;
      let failedPosts = 0;
      let views = 0;
      let reach = 0;
      let engagement = 0;
      let clicks = 0;
      const matchedLeadIds = new Set<string>();
      for (const pc of pubRows) {
        const ps = String(pc.status || '').toUpperCase();
        if (ps === 'PUBLISHED') {
          livePosts += 1;
          const latest = Array.isArray(pc.metrics) ? pc.metrics[0] : null;
          if (latest) {
            views += Number(latest.views) || 0;
            reach += Number(latest.reach) || 0;
            engagement += Number(latest.engagement) || 0;
            clicks += Number(latest.clicks) || 0;
          }
          for (const key of [pc.id, pc.externalPostId].filter(Boolean)) {
            for (const leadId of leadsByPost.get(String(key)) || []) matchedLeadIds.add(leadId);
          }
        } else if (ps === 'FAILED') {
          failedPosts += 1;
        }
      }
      const leadCount = matchedLeadIds.size;

      if (dayKey) {
        const day = dayBucket(dayKey);
        if (item.scheduledFor) day.scheduled += 1;
        if (status === 'PUBLISHED') day.published += 1;
        day.livePosts += livePosts;
        day.failedPosts += failedPosts;
        day.views += views;
        day.reach += reach;
        day.engagement += engagement;
        day.clicks += clicks;
        day.leads += leadCount;
      }

      entries.push({
        id: item.id,
        title: item.title,
        status,
        day: dayKey,
        dayKey,
        bucket,
        topicTitle: item.topic?.title ?? null,
        scheduledFor: item.scheduledFor,
        publishedAt: item.publishedAt,
        livePosts,
        failedPosts,
        totalPlatforms: pubRows.length,
        views,
        reach,
        engagement,
        clicks,
        leads: leadCount,
      });
    }

    const summary = {
      ...summarizeSchedule(items, now),
      unscheduled: unscheduledCount,
      tracked: items.length,
    };

    res.json({
      summary,
      days: Array.from(dayMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
      items: entries,
      generatedAt: new Date().toISOString(),
    });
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

/**
 * POST /api/content/run-due
 * Authenticated in-app trigger (owner/admin) for the scheduled-publishing
 * runner. Runs the exact same due-approval + due-publish logic as
 * /api/cron/scheduled-posts so approved scheduled posts go live on time even
 * when the dashboard is open on hosting plans with infrequent platform crons.
 * Only content with a valid, unexpired owner approval is ever published.
 */
router.post(
  '/run-due',
  authenticate,
  authorize('owner', 'admin'),
  async (_req: AuthenticatedRequest, res) => {
    try {
      const summary = await runScheduledPublishing();
      res.json({ ok: true, ...summary });
    } catch (err: any) {
      if (err instanceof ApprovalFlowError && err.statusCode === 409) {
        return res.json({ ok: true, skipped: err.message });
      }
      if (err instanceof ApprovalFlowError) {
        return res.status(err.statusCode).json({ ok: false, error: err.message });
      }
      res.status(500).json({ ok: false, error: err?.message || 'Run failed' });
    }
  }
);

export default router;
