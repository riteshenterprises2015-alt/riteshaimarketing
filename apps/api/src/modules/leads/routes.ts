import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { logger } from '../../lib/logger';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody, validateQuery, validateParams } from '../../middleware/validation';
import {
  LeadCreateSchema,
  LeadUpdateSchema,
  LeadActivityCreateSchema,
  LeadStatsSchema,
} from '../../shared';
import { whatsAppService } from '../../services/whatsapp';
import { env } from '../../config';

const router = Router();

const DEFAULT_OWNER_WHATSAPP = '+919604919747';

/**
 * Per-user lead visibility (strict isolation for every role, including
 * OWNER/ADMIN): a signed-in user only ever sees leads assigned to themselves.
 */
function leadScope(user: { id: string; role: string }): Record<string, any> {
  return { assignedTo: user.id };
}

/** Find a lead the current user is allowed to access. Returns null if not visible. */
async function findVisibleLead(leadId: string, user: { id: string; role: string }) {
  const lead = await db.lead.findFirst({
    where: { id: leadId, ...leadScope(user) },
  });
  return lead;
}

// ---------- Lead List ----------
router.get(
  '/leads',
  authenticate,
  validateQuery(
    z.object({
      status: z
        .enum(['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'CLOSED_WON', 'CLOSED_LOST'])
        .optional(),
      source: z.string().optional(),
      assignedTo: z.string().uuid().optional(),
      search: z.string().optional(),
      page: z.string().transform(Number).default('1'),
      limit: z.string().transform(Number).default('20'),
    })
  ),
  async (req: Request, res: Response) => {
    const user = (req as AuthenticatedRequest).user!;
    const { status, source, assignedTo, search, page, limit } = req.query as any;

    const scope = leadScope(user);
    const where: any = { ...scope };
    if (status) where.status = status;
    if (source) where.source = source;
    if (assignedTo) {
      // Non-admins can never widen scope by passing someone else's userId.
      if (scope.assignedTo !== assignedTo) {
        // Never widen scope: another user's lead filter simply matches nothing.
        if (assignedTo === user.id) {
          where.assignedTo = assignedTo;
        } else {
          where.id = '00000000-0000-0000-0000-000000000000';
        }
      }
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(Math.max(1, Number(limit) || 20), 100);

    const [leads, total] = await Promise.all([
      db.lead.findMany({
        where,
        include: {
          assignedToUser: { select: { id: true, fullName: true, email: true, role: true } },
          activities: {
            orderBy: { createdAt: 'desc' },
            take: 5,
          },
        },
        orderBy: { updatedAt: 'desc' },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      }),
      db.lead.count({ where }),
    ]);

    res.json({ leads, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  }
);

// ---------- Lead Stats ----------
router.get(
  '/leads/stats',
  authenticate,
  validateQuery(LeadStatsSchema),
  async (req: Request, res: Response) => {
    const user = (req as AuthenticatedRequest).user!;
    const { period } = req.query as any;

    const now = new Date();
    let startDate: Date;
    if (period === '7d') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (period === '90d') {
      startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    } else {
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    const scope = leadScope(user);

    const [total, byStatus, bySource, recent, conversions] = await Promise.all([
      db.lead.count({ where: { ...scope } }),
      db.lead.groupBy({
        by: ['status'],
        where: { ...scope, createdAt: { gte: startDate } },
        _count: { id: true },
      }),
      db.lead.groupBy({
        by: ['source'],
        where: { ...scope, createdAt: { gte: startDate } },
        _count: { id: true },
      }),
      db.lead.findMany({
        where: { ...scope, createdAt: { gte: startDate } },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          assignedToUser: { select: { id: true, fullName: true, email: true, role: true } },
          activities: { orderBy: { createdAt: 'desc' }, take: 3 },
        },
      }),
      db.lead.count({
        where: { ...scope, status: 'CLOSED_WON', createdAt: { gte: startDate } },
      }),
    ]);

    res.json({
      total,
      byStatus,
      bySource,
      recent,
      conversions,
      period,
      scope: 'assigned',
    });
  }
);

// ---------- Create Lead ----------
router.post(
  '/leads',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(LeadCreateSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const lead = await db.lead.create({
      data: {
        ...req.body,
        assignedTo: req.user!.id,
      },
      include: {
        assignedToUser: { select: { id: true, fullName: true, email: true } },
      },
    });

    // Send WhatsApp notification to owner for lead review (suggestion only, no auto-reply)
    const ownerWhatsapp = env.OWNER_WHATSAPP_NUMBER || DEFAULT_OWNER_WHATSAPP;
    const suggestedResponse = `Thank you ${lead.name} for your interest in MargERP! I received your inquiry about ${req.body.interest || 'our products'}. Our team will contact you shortly with details and demo options. Would you like to schedule a free demo?`;

    await whatsAppService.sendLeadNotification({
      id: lead.id,
      name: lead.name,
      phone: lead.phone,
      email: lead.email || undefined,
      source: lead.source,
      sourcePlatform: lead.sourcePlatform || undefined,
      interest: lead.interest || undefined,
      budget: lead.budget || undefined,
      timeline: lead.timeline || undefined,
      notes: lead.notes || undefined,
      suggestedResponse,
    }, ownerWhatsapp).catch((err) => {
      logger.warn({ err, leadId: lead.id }, 'Failed to send lead WhatsApp notification');
    });

    // Log initial activity
    await db.leadActivity.create({
      data: {
        leadId: lead.id,
        type: 'MESSAGE_RECEIVED',
        direction: 'inbound',
        message: `Lead captured from ${req.body.source}`,
        autoResponded: false,
      },
    });

    res.status(201).json({ lead });
  }
);

// ---------- Get Lead by ID ----------
router.get(
  '/leads/:id',
  authenticate,
  validateParams(z.object({ id: z.string().uuid() })),
  async (req: AuthenticatedRequest, res: Response) => {
    const lead = await db.lead.findFirst({
      where: { id: req.params.id, ...leadScope(req.user!) },
      include: {
        assignedToUser: { select: { id: true, fullName: true, email: true, role: true } },
        activities: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    res.json({ lead });
  }
);

// ---------- Update Lead ----------
router.patch(
  '/leads/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(LeadUpdateSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const visible = await findVisibleLead(id, req.user!);
    if (!visible) return res.status(404).json({ error: 'Lead not found' });

    const { status, ...rest } = req.body;

    // Only OWNER/ADMIN may reassign a lead.
    const role = String(req.user!.role).toUpperCase();
    if (rest.assignedTo !== undefined && role !== 'OWNER' && role !== 'ADMIN') {
      delete rest.assignedTo;
    }

    const lead = await db.lead.update({
      where: { id },
      data: {
        ...rest,
        ...(status ? { status } : {}),
        ...(status ? { lastContactedAt: new Date() } : {}),
      },
      include: {
        assignedToUser: { select: { id: true, fullName: true, email: true } },
      },
    });

    // Log status change activity if status changed
    if (status) {
      await db.leadActivity.create({
        data: {
          leadId: id,
          type: 'STATUS_CHANGED',
          direction: 'outbound',
          message: `Lead status changed to ${status}`,
          autoResponded: false,
        },
      });
    }

    res.json({ lead });
  }
);

// ---------- Delete Lead ----------
router.delete(
  '/leads/:id',
  authenticate,
  authorize('owner', 'admin'),
  validateParams(z.object({ id: z.string().uuid() })),
  async (req: AuthenticatedRequest, res: Response) => {
    const deleted = await db.lead.deleteMany({
      where: { id: req.params.id, ...leadScope(req.user!) },
    });
    if (deleted.count === 0) return res.status(404).json({ error: 'Lead not found' });
    res.json({ success: true });
  }
);

// ---------- Lead Activities ----------
router.post(
  '/leads/:leadId/activities',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ leadId: z.string().uuid() })),
  validateBody(LeadActivityCreateSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const { leadId } = req.params;
    const visible = await findVisibleLead(leadId, req.user!);
    if (!visible) return res.status(404).json({ error: 'Lead not found' });

    const activity = await db.leadActivity.create({
      data: {
        ...req.body,
        leadId,
      },
      include: {
        approver: { select: { id: true, fullName: true, email: true } },
      },
    });

    res.status(201).json({ activity });
  }
);

router.get(
  '/leads/:leadId/activities',
  authenticate,
  validateParams(z.object({ leadId: z.string().uuid() })),
  async (req: AuthenticatedRequest, res: Response) => {
    const visible = await findVisibleLead(req.params.leadId, req.user!);
    if (!visible) return res.status(404).json({ error: 'Lead not found' });

    const activities = await db.leadActivity.findMany({
      where: { leadId: req.params.leadId },
      orderBy: { createdAt: 'desc' },
      include: {
        approver: { select: { id: true, fullName: true, email: true } },
      },
    });
    res.json({ activities });
  }
);

// ---------- Auto-response suggestion (AI-powered) ----------
router.post(
  '/leads/:leadId/suggest-response',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateParams(z.object({ leadId: z.string().uuid() })),
  validateBody(
    z.object({
      inboundMessage: z.string().min(1),
      channel: z.enum(['whatsapp', 'sms', 'email']).optional().default('whatsapp'),
    })
  ),
  async (req: AuthenticatedRequest, res: Response) => {
    const { leadId } = req.params;
    const { inboundMessage, channel } = req.body;

    // Verify lead exists AND is visible to this user
    const lead = await findVisibleLead(leadId, req.user!);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });

    // Suggestion only — does NOT send (auto-reply off by default)
    const suggestedResponse = `Thank you for your interest in MargERP, ${lead.name}! I received your message: "${inboundMessage}". Our team will get back to you shortly with pricing and demo details. Would you like to schedule a free demo?`;

    // Notify owner on WhatsApp with the suggestion (needs approval)
    const ownerWhatsapp = env.OWNER_WHATSAPP_NUMBER || DEFAULT_OWNER_WHATSAPP;
    await whatsAppService.sendLeadNotification({
      id: leadId,
      name: lead.name,
      phone: lead.phone,
      email: lead.email || undefined,
      source: lead.source,
      sourcePlatform: undefined,
      interest: lead.interest || undefined,
      budget: lead.budget || undefined,
      timeline: lead.timeline || undefined,
      notes: `Inbound: ${inboundMessage}`,
      suggestedResponse,
    }, ownerWhatsapp).catch((err) => {
      logger.warn({ err, leadId }, 'Failed to send lead suggestion WhatsApp notification');
    });

    // Log as a suggested (not sent) activity
    await db.leadActivity.create({
      data: {
        leadId,
        type: 'AUTO_RESPONSE_SENT',
        direction: 'outbound',
        message: suggestedResponse,
        autoResponded: false, // Not actually sent — suggestion only
        requiresApproval: true, // Needs owner approval before sending
      },
    });

    res.json({
      suggestedResponse,
      channel,
      requiresApproval: true,
      message: 'Response suggested. Owner approval required before sending. WhatsApp notification sent to owner.',
    });
  }
);

// ---------- Approve and send auto-response ----------
router.post(
  '/leads/:leadId/activities/:activityId/approve-send',
  authenticate,
  authorize('owner', 'admin'),
  validateParams(z.object({ leadId: z.string().uuid(), activityId: z.string().uuid() })),
  async (req: AuthenticatedRequest, res: Response) => {
    const { leadId, activityId } = req.params;

    const activity = await db.leadActivity.findUnique({
      where: { id: activityId },
      include: { lead: true },
    });
    if (
      !activity ||
      activity.leadId !== leadId ||
      activity.lead.assignedTo !== req.user!.id
    ) {
      return res.status(404).json({ error: 'Activity not found' });
    }
    if (!activity.requiresApproval) {
      return res.status(400).json({ error: 'Activity does not require approval' });
    }
    if (activity.autoResponded) {
      return res.status(409).json({ error: 'This response was already approved and sent' });
    }

    const updated = await db.leadActivity.update({
      where: { id: activityId },
      data: {
        autoResponded: true,
        approvedBy: req.user!.id,
        approvedAt: new Date(),
      },
      include: {
        lead: true,
        approver: { select: { id: true, fullName: true, email: true } },
      },
    });

    // Send the approved response text to the lead's WhatsApp number
    const sendResult = await whatsAppService.sendTextMessage(
      updated.lead.phone,
      updated.message || ''
    );

    if (sendResult.success && sendResult.messageSid) {
      await db.leadActivity.update({
        where: { id: activityId },
        data: { whatsappMessageSid: sendResult.messageSid },
      });
    }

    // Audit log for approval
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'lead_response_approved_sent',
        resourceType: 'lead_activity',
        resourceId: activityId,
        details: {
          leadId,
          activityId,
          approvedBy: req.user!.id,
          message: updated.message,
          whatsappSent: sendResult.success,
          whatsappMock: sendResult.mock === true,
          error: sendResult.error,
        },
      },
    });

    res.json({
      activity: { ...updated, whatsappMessageSid: sendResult.messageSid },
      whatsappSent: sendResult.success,
      mock: sendResult.mock === true,
      error: sendResult.error,
      message: sendResult.success
        ? sendResult.mock
          ? 'Auto-response approved. Simulated in MOCK WhatsApp mode (not delivered to the lead).'
          : 'Auto-response approved and sent to lead via WhatsApp.'
        : `Auto-response approved, but WhatsApp delivery failed: ${sendResult.error || 'unknown error'}`,
    });
  }
);

export default router;
