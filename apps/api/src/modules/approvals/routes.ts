import { Router, Request, Response } from 'express';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { ApprovalDecisionSchema } from '../../shared';
import { whatsAppService } from '../../services/whatsapp';
import { computeApprovalAuthorizationExpiry } from '../../services/content-approval';

const router = Router();

/**
 * GET /api/approvals/pending
 * Pending, unexpired approval requests with the snapshot shown to the owner.
 */
router.get(
  '/pending',
  authenticate,
  async (req: Request, res: Response) => {
    const userId = (req as AuthenticatedRequest).user!.id;
    await whatsAppService.expireStaleApprovals();

    const [approvals, grouped] = await Promise.all([
      db.approval.findMany({
        where: {
          decision: 'PENDING',
          expiresAt: { gt: new Date() },
          contentItem: { createdBy: userId },
        },
        orderBy: { createdAt: 'desc' },
        include: {
          contentItem: {
            select: { id: true, title: true, status: true, format: true, scheduledFor: true },
          },
          contentVersion: true,
        },
      }),
      // Real decision counts for this user's own content (additive field).
      db.approval.groupBy({
        by: ['decision'],
        where: { contentItem: { createdBy: userId } },
        _count: { _all: true },
      }),
    ]);

    const counts = {
      pending: approvals.length,
      approved: 0,
      rejected: 0,
      modificationRequested: 0,
      expired: 0,
    };
    for (const row of (grouped || []) as Array<{ decision?: string; _count?: any }>) {
      const key = String(row?.decision || '').toUpperCase();
      const total = Number(row?._count?._all ?? row?._count ?? 0) || 0;
      if (key === 'APPROVED') counts.approved = total;
      else if (key === 'REJECTED') counts.rejected = total;
      else if (key === 'MODIFICATION_REQUESTED') counts.modificationRequested = total;
      else if (key === 'EXPIRED') counts.expired = total;
    }

    res.json({ approvals, counts });
  }
);

/**
 * POST /api/approvals/decide
 * Owner/admin decision from the dashboard. Only a real, pending, unexpired
 * approval request for the current content version can be decided; approving
 * binds the item to that exact approval + version.
 */
router.post(
  '/decide',
  authenticate,
  authorize('owner', 'admin'),
  validateBody(ApprovalDecisionSchema),
  async (req: Request, res: Response) => {
    const user = (req as AuthenticatedRequest).user!;
    // Accept both snake_case (API schema) and camelCase for compatibility.
    const contentItemId: string = req.body.content_item_id || req.body.contentItemId;
    const approvalId: string | undefined = req.body.approval_id || req.body.approvalId;
    const decision: 'approved' | 'rejected' | 'modification_requested' = req.body.decision;
    const modificationNotes: string | undefined = (
      req.body.modification_notes ?? req.body.modificationNotes
    )?.toString().trim() || undefined;

    const item = await db.contentItem.findUnique({
      where: { id: contentItemId },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!item || item.createdBy !== user.id) {
      return res.status(404).json({ error: 'Content item not found' });
    }

    const latestVersion = item.versions[0];
    if (!latestVersion) return res.status(400).json({ error: 'No version to approve' });

    const pending = approvalId
      ? await db.approval.findUnique({ where: { id: approvalId } })
      : await db.approval.findFirst({
          where: { contentItemId, decision: 'PENDING' },
          orderBy: { createdAt: 'desc' },
        });

    if (!pending) {
      return res.status(409).json({
        error:
          'No pending WhatsApp approval request found for this content. Send a fresh request and wait for the owner to review it.',
      });
    }
    if (pending.contentItemId !== contentItemId) {
      return res.status(400).json({ error: 'Approval request does not belong to this content item' });
    }
    if (pending.decision !== 'PENDING') {
      return res.status(409).json({
        error: `Approval request is already ${String(pending.decision).toLowerCase()}.`,
      });
    }

    const now = new Date();
    if (pending.expiresAt.getTime() <= now.getTime()) {
      await db.approval.update({
        where: { id: pending.id },
        data: { decision: 'EXPIRED' },
      });
      await db.contentItem.updateMany({
        where: { id: contentItemId, status: 'PENDING_APPROVAL', approvedVersionId: null },
        data: { status: 'FAILED' },
      });
      return res.status(409).json({
        error: 'This approval request has expired. Send a fresh WhatsApp approval request.',
      });
    }

    if (pending.contentVersionId !== latestVersion.id) {
      await db.approval.update({
        where: { id: pending.id },
        data: { decision: 'EXPIRED' },
      });
      return res.status(409).json({
        error:
          'This approval request is for an older version of the content. Send a fresh request for the latest version.',
      });
    }

    const decisionUpper =
      decision === 'approved'
        ? ('APPROVED' as const)
        : decision === 'rejected'
          ? ('REJECTED' as const)
          : ('MODIFICATION_REQUESTED' as const);
    const newStatus = decisionUpper;
    const authExpiry =
      decision === 'approved' ? computeApprovalAuthorizationExpiry(now, item.scheduledFor) : null;

    const approval = await db.approval.update({
      where: { id: pending.id },
      data: {
        decision: decisionUpper,
        decidedBy: user.id,
        decidedAt: now,
        modificationNotes,
        ...(authExpiry ? { expiresAt: authExpiry } : {}),
      },
    });

    const itemUpdate =
      decision === 'approved'
        ? {
            status: 'APPROVED' as const,
            approvedVersionId: pending.contentVersionId,
            approvedAt: now,
            approvedBy: user.id,
            approvalExpiresAt: authExpiry,
            rejectionReason: null,
          }
        : decision === 'rejected'
          ? {
              status: 'REJECTED' as const,
              approvedVersionId: null,
              approvedAt: null,
              approvedBy: null,
              approvalExpiresAt: null,
              rejectionReason: modificationNotes || 'Rejected by owner',
            }
          : {
              status: 'MODIFICATION_REQUESTED' as const,
              approvedVersionId: null,
              approvedAt: null,
              approvedBy: null,
              approvalExpiresAt: null,
              rejectionReason: null,
            };

    await db.contentItem.update({ where: { id: contentItemId }, data: itemUpdate });

    await db.auditLog.create({
      data: {
        userId: user.id,
        action: `approval_${decision}`,
        resourceType: 'approval',
        resourceId: approval.id,
        details: {
          contentItemId,
          contentVersionId: pending.contentVersionId,
          decision,
          modificationNotes,
          previewTargetUrl: pending.previewTargetUrl,
          previewMediaUrl: pending.previewMediaUrl,
          previewPlatforms: pending.previewPlatforms,
          approvalExpiresAt: authExpiry,
        },
      },
    });

    res.json({
      approval,
      status: newStatus,
      approvalExpiresAt: authExpiry,
      approvalCode: approval.id.replace(/-/g, '').slice(0, 8),
    });
  }
);

export default router;
