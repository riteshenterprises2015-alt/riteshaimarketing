import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody, validateQuery, validateParams } from '../../middleware/validation';
import {
  ContentTopicSchema,
  ContentItemCreateSchema,
  ContentItemUpdateSchema,
  ContentVersionCreateSchema,
} from '../../shared';

const router = Router();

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
        status: 'DRAFT',
        createdBy: req.user!.id,
      },
      include: { topic: true },
    });
    res.status(201).json({ item });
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
        media: true,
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
    const data: any = {};
    if (body.title !== undefined) data.title = body.title;
    if (body.format !== undefined) data.format = body.format;
    if (body.target_platforms !== undefined) data.targetPlatforms = body.target_platforms;
    if (body.status !== undefined) data.status = String(body.status).toUpperCase();
    if (body.scheduled_for !== undefined) {
      data.scheduledFor = body.scheduled_for ? new Date(body.scheduled_for) : null;
    }
    if (body.priority !== undefined) data.priority = body.priority;

    const item = await db.contentItem.update({
      where: { id: req.params.id },
      data,
    });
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

    // A new version goes to pending_approval through the WhatsApp approval flow
    await db.contentItem.update({
      where: { id: contentItemId },
      data: { status: 'PENDING_APPROVAL' },
    });

    res.status(201).json({ version });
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
