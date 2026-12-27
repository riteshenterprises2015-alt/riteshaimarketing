import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { isKnownVideoPageUrl } from '../../lib/video-url';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody, validateQuery, validateParams } from '../../middleware/validation';
import {
  ContentTopicSchema,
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
      page: z.string().optional(),
    })
  ),
  async (req: AuthenticatedRequest, res) => {
    const { status, topicId, segment, format, limit, page } = req.query as any;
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
      window: {
        from: fromDate ? fromDate.toISOString() : null,
        to: toDate ? toDate.toISOString() : null,
      },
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
