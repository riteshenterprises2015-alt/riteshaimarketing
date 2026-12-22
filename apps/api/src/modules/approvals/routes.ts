import { Router, Request, Response } from 'express';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { ApprovalDecisionSchema } from '../../shared';

const router = Router();

router.get(
  '/pending',
  authenticate,
  async (_req: Request, res: Response) => {
    const approvals = await db.approval.findMany({
      where: { decision: 'PENDING', expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      include: {
        contentItem: { select: { id: true, title: true, status: true, format: true } },
        contentVersion: true,
      },
    });
    res.json({ approvals });
  }
);

router.post(
  '/decide',
  authenticate,
  authorize('owner', 'admin'),
  validateBody(ApprovalDecisionSchema),
  async (req: Request, res: Response) => {
    const user = (req as AuthenticatedRequest).user!;
    // Accept both snake_case (API schema) and camelCase for compatibility.
    const contentItemId: string = req.body.content_item_id || req.body.contentItemId;
    const decision: string = req.body.decision;
    const modificationNotes: string | undefined =
      req.body.modification_notes ?? req.body.modificationNotes;

    const item = await db.contentItem.findUnique({ where: { id: contentItemId } });
    if (!item) return res.status(404).json({ error: 'Content item not found' });

    const latestVersion = await db.contentVersion.findFirst({
      where: { contentItemId },
      orderBy: { versionNumber: 'desc' },
    });
    if (!latestVersion) return res.status(400).json({ error: 'No version to approve' });

    const statusMap: Record<string, 'APPROVED' | 'REJECTED' | 'MODIFICATION_REQUESTED'> = {
      approved: 'APPROVED',
      rejected: 'REJECTED',
      modification_requested: 'MODIFICATION_REQUESTED',
    };
    const decisionUpper = String(decision).toUpperCase() as
      | 'APPROVED'
      | 'REJECTED'
      | 'MODIFICATION_REQUESTED';
    const newStatus = statusMap[decision];

    const expiresAt =
      decision === 'approved'
        ? new Date(Date.now() + 48 * 60 * 60 * 1000) // 48 hours
        : item.approvalExpiresAt || new Date();

    // Update the most recent pending approval if there is one, otherwise create a record.
    const existingPending = await db.approval.findFirst({
      where: { contentItemId, decision: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });

    const approvalData = {
      contentVersionId: latestVersion.id,
      whatsappTo: existingPending?.whatsappTo || process.env.OWNER_WHATSAPP_NUMBER || '',
      decision: decisionUpper,
      decidedBy: user.id,
      decidedAt: new Date(),
      modificationNotes,
      expiresAt,
    };

    const approval = existingPending
      ? await db.approval.update({ where: { id: existingPending.id }, data: approvalData })
      : await db.approval.create({
          data: {
            contentItemId,
            ...approvalData,
          },
        });

    await db.contentItem.update({
      where: { id: contentItemId },
      data: {
        status: newStatus,
        approvedBy: decision === 'approved' ? user.id : undefined,
        approvedAt: decision === 'approved' ? new Date() : undefined,
        approvalExpiresAt: expiresAt,
        approvedVersionId: decision === 'approved' ? latestVersion.id : undefined,
        rejectionReason: decision === 'rejected' ? modificationNotes : undefined,
      },
    });

    await db.auditLog.create({
      data: {
        userId: user.id,
        action: `approval_${decision}`,
        resourceType: 'content_item',
        resourceId: contentItemId,
        details: { approvalId: approval.id, decision, modificationNotes },
      },
    });

    res.json({ approval, status: newStatus });
  }
);

export default router;
