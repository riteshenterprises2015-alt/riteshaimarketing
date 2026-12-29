// ============================================================================
// Social Publishing — Publishing Control (Retry, Cancel, Status)
// ============================================================================

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { SocialPlatform } from '../../shared';
import { socialPublishingService } from '../../services/social-publishing';
import { logger } from '../../lib/logger';

const router = Router();

// Helper to extract the authenticated user
function getUser(req: Request): AuthenticatedRequest['user'] {
  const authReq = req as AuthenticatedRequest;
  return authReq.user;
}

// ============================================================================
// Retry failed publishing
// ============================================================================
router.post(
  '/social/publish/:id/retry',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(z.object({})),
  async (req: AuthenticatedRequest, res: Response) => {
    const published = await db.publishedContent.findUnique({
      where: { id: req.params.id },
      include: {
        socialAccount: { select: { userId: true } },
        contentItem: {
          include: {
            versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
          },
        },
      },
    });
    if (!published) return res.status(404).json({ error: 'Published content not found' });
    if (published.socialAccount.userId !== req.user!.id) {
      return res.status(403).json({ error: 'This publish record belongs to another user' });
    }
    if (published.status !== 'FAILED') {
      return res.status(400).json({ error: 'Only failed publishing can be retried' });
    }
    if (published.contentItem && published.contentItem.createdBy !== req.user!.id) {
      return res.status(403).json({ error: 'This content belongs to another user' });
    }

    const user = getUser(req);
    // Retry the exact version that failed. Scheduled/direct publishing needs no
    // approval; the FAILED row is updated in place (retryOfId) so no duplicate
    // PublishedContent history row is created.
    const versionId = published.contentVersionId || published.contentItem?.versions[0]?.id;
    if (!versionId) return res.status(400).json({ error: 'No version found' });

    // Retry publishing
    try {
      const result = await socialPublishingService.publish({
        contentItemId: published.contentItemId,
        contentVersionId: versionId,
        platform: published.platform as SocialPlatform,
        socialAccountId: published.socialAccountId,
        retryOfId: published.id,
        skipApproval: true,
      });

      await db.auditLog.create({
        data: {
          userId: user!.id,
          action: 'social_publish_retry',
          resourceType: 'published_content',
          resourceId: published.id,
          details: {
            platform: published.platform,
            success: result.success,
            error: result.error,
            externalPostId: result.externalPostId,
            alreadyPublished: result.alreadyPublished === true,
          },
        },
      });

      res.json({
        success: result.success,
        externalPostId: result.externalPostId,
        externalUrl: result.externalUrl,
        error: result.error,
        alreadyPublished: result.alreadyPublished === true,
      });
    } catch (err: any) {
      await db.publishedContent.update({
        where: { id: published.id },
        data: { errorMessage: err.message, retryCount: published.retryCount + 1 },
      });
      res.status(400).json({ success: false, error: err.message });
    }
  }
);

// ============================================================================
// Cancel scheduled publishing
// ============================================================================
router.post(
  '/social/publish/:id/cancel',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(z.object({})),
  async (req: AuthenticatedRequest, res: Response) => {
    const published = await db.publishedContent.findUnique({
      where: { id: req.params.id },
      include: { socialAccount: { select: { userId: true } } },
    });
    if (!published) return res.status(404).json({ error: 'Published content not found' });
    if (published.socialAccount.userId !== req.user!.id) {
      return res.status(403).json({ error: 'This publish record belongs to another user' });
    }
    if (published.status !== 'SCHEDULED') {
      return res.status(400).json({ error: 'Only scheduled publishing can be cancelled' });
    }

    await db.publishedContent.update({
      where: { id: published.id },
      data: { status: 'CANCELLED', errorMessage: 'Cancelled by owner' },
    });

    await db.auditLog.create({
      data: {
        userId: (req as AuthenticatedRequest).user!.id,
        action: 'social_publish_cancel',
        resourceType: 'published_content',
        resourceId: published.id,
        details: { platform: published.platform },
      },
    });

    res.json({ success: true, message: 'Publishing cancelled' });
  }
);

// ============================================================================
// Get publishing status for a content item
// ============================================================================
router.get(
  '/content/:contentItemId/publish-status',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const { contentItemId } = req.params;
    const published = await db.publishedContent.findMany({
      where: { contentItemId, socialAccount: { userId: req.user!.id } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ published });
  }
);

// ============================================================================
// Get publishing status for a specific published content
// ============================================================================
router.get(
  '/social/publish/:id/status',
  authenticate,
  async (req: Request, res: Response) => {
    const published = await db.publishedContent.findUnique({
      where: { id: req.params.id },
      include: {
        socialAccount: { select: { userId: true } },
        contentItem: { select: { id: true, title: true, status: true } },
      },
    });
    if (!published) return res.status(404).json({ error: 'Published content not found' });
    if (published.socialAccount.userId !== (req as AuthenticatedRequest).user!.id) {
      return res.status(403).json({ error: 'This publish record belongs to another user' });
    }
    const { socialAccount: _sa, ...rest } = published;
    res.json({ published: rest });
  }
);

export default router;
