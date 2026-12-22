import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { WhatsAppSendForApprovalSchema, WhatsAppWebhookSchema } from '../../shared';
import { env } from '../../config';
import { whatsAppService, WhatsAppInbound, WhatsAppPreview } from '../../services/whatsapp';

const router = Router();

/**
 * POST /api/whatsapp/send-for-approval
 * Send a content version to the owner's WhatsApp for approval.
 */
router.post(
  '/send-for-approval',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(WhatsAppSendForApprovalSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const { content_item_id, whatsapp_to } = req.body;

    // Get the content item with its latest version
    const item = await db.contentItem.findUnique({
      where: { id: content_item_id },
      include: {
        versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        approvals: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    if (!item) return res.status(404).json({ error: 'Content item not found' });

    const latestVersion = item.versions[0];
    if (!latestVersion) {
      return res.status(400).json({ error: 'No version available for this content item' });
    }

    // Check if there's already a pending approval
    const existingPending = await db.approval.findFirst({
      where: {
        contentItemId: content_item_id,
        decision: 'PENDING',
        expiresAt: { gt: new Date() },
      },
    });
    if (existingPending) {
      return res.status(409).json({
        error: 'A pending approval already exists for this content item',
        approvalId: existingPending.id,
      });
    }

    const preview: WhatsAppPreview = {
      contentItemId: item.id,
      contentVersionId: latestVersion.id,
      caption: latestVersion.caption || item.title,
      hashtags: (latestVersion.hashtags as string[]) || [],
      targetPlatforms: (item.targetPlatforms as string[]) || [],
      mediaUrl: undefined,
      mediaType: undefined,
      whatsappTo: whatsapp_to,
    };

    // Try to attach latest media (image/video) if available
    const media = await db.generatedMedia.findFirst({
      where: { contentItemId: content_item_id, status: 'READY' },
      orderBy: { createdAt: 'desc' },
    });
    if (media) {
      preview.mediaUrl = media.fileUrl;
      preview.mediaType = (media.mediaType === 'VIDEO' ? 'video' : 'image') as any;
    }

    const result = await whatsAppService.sendForApproval(preview);

    res.status(result.sendResult.success ? 200 : 502).json({
      approvalId: result.approvalId,
      expiresAt: result.expiresAt,
      sent: result.sendResult.success,
      mock: result.sendResult.mock === true,
      provider: whatsAppService.getProviderName(),
      error: result.sendResult.error,
      message: result.sendResult.success
        ? result.sendResult.mock
          ? 'Approval request simulated in MOCK WhatsApp mode (not delivered to a real phone).'
          : 'Approval request sent to WhatsApp'
        : 'Failed to send WhatsApp approval request',
    });
  }
);

/**
 * GET /api/whatsapp/approvals
 * List pending and recent approvals.
 */
router.get(
  '/approvals',
  authenticate,
  async (_req: Request, res: Response) => {
    const approvals = await db.approval.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        contentItem: { select: { id: true, title: true, status: true } },
        contentVersion: { select: { id: true, versionNumber: true, caption: true, hashtags: true } },
      },
    });

    // Expire stale approvals
    await whatsAppService.expireStaleApprovals();

    res.json({ approvals });
  }
);

/**
 * GET /api/whatsapp/approvals/pending
 * Get only pending approvals.
 */
router.get(
  '/approvals/pending',
  authenticate,
  async (_req: Request, res: Response) => {
    await whatsAppService.expireStaleApprovals();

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

/**
 * GET /api/whatsapp/status
 * WhatsApp service configuration status.
 */
router.get(
  '/status',
  authenticate,
  async (_req, res) => {
    const mock = whatsAppService.isMock();
    res.json({
      provider: whatsAppService.getProviderName(),
      configured: whatsAppService.isConfigured() && !mock,
      mock,
      message: mock
        ? 'MOCK WhatsApp mode: messages are simulated and NOT delivered. Set MOCK_WHATSAPP=false and real Twilio/Meta credentials to send.'
        : whatsAppService.isConfigured()
          ? 'WhatsApp service connected'
          : 'WhatsApp not configured. Set WHATSAPP_PROVIDER, TWILIO_* or META_WHATSAPP_* env vars.',
    });
  }
);

type ParsedWebhookMessage = {
  kind: 'message';
  message: { message_sid: string; from: string; body: string; timestamp: string };
};

/**
 * Normalize the three webhook shapes we accept into one internal message:
 * - generic JSON  : { message_sid, from, body, timestamp }
 * - Twilio        : form/JSON with From, Body, MessageSid
 * - Meta Cloud API: entry[].changes[].value.messages[]
 */
export function extractWebhookMessage(payload: any): ParsedWebhookMessage | { kind: 'ignored' } | null {
  if (!payload || typeof payload !== 'object') return null;

  if (typeof payload.from === 'string' && typeof payload.body === 'string') {
    return {
      kind: 'message',
      message: {
        message_sid: String(payload.message_sid || `msg-${Date.now()}`),
        from: payload.from,
        body: payload.body,
        timestamp: String(payload.timestamp || new Date().toISOString()),
      },
    };
  }

  // Twilio WhatsApp webhook
  if (typeof payload.From === 'string') {
    if (typeof payload.Body !== 'string') {
      // Delivery/status callback (no message body) - acknowledge without processing
      return { kind: 'ignored' };
    }
    return {
      kind: 'message',
      message: {
        message_sid: String(payload.MessageSid || payload.SmsMessageSid || `twilio-${Date.now()}`),
        from: payload.From,
        body: payload.Body,
        timestamp: new Date().toISOString(),
      },
    };
  }

  // Meta WhatsApp Cloud API webhook
  if (Array.isArray(payload.entry)) {
    for (const entry of payload.entry) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value;
        if (!value) continue;
        if (Array.isArray(value.messages) && value.messages.length > 0) {
          const m = value.messages[0];
          const text =
            m?.text?.body ??
            m?.button?.text ??
            m?.interactive?.button_reply?.title ??
            m?.interactive?.list_reply?.title ??
            '';
          const epoch = Number(m?.timestamp);
          const ts =
            Number.isFinite(epoch) && epoch > 0
              ? new Date(epoch * 1000).toISOString()
              : new Date().toISOString();
          return {
            kind: 'message',
            message: {
              message_sid: String(m?.id || `meta-${Date.now()}`),
              from: String(m?.from || ''),
              body: String(text),
              timestamp: ts,
            },
          };
        }
        if (Array.isArray(value.statuses)) return { kind: 'ignored' };
      }
    }
  }

  return null;
}

/**
 * GET /api/whatsapp/webhook
 * Meta WhatsApp Cloud API webhook verification handshake.
 * Callback URL: https://<api-domain>/api/whatsapp/webhook
 * Verify token: WHATSAPP_WEBHOOK_VERIFY_TOKEN
 */
router.get('/webhook', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (
    mode === 'subscribe' &&
    env.WHATSAPP_WEBHOOK_VERIFY_TOKEN &&
    token === env.WHATSAPP_WEBHOOK_VERIFY_TOKEN
  ) {
    return res.status(200).send(String(challenge ?? ''));
  }
  return res.status(403).json({ error: 'Webhook verification failed' });
});

/**
 * POST /api/whatsapp/webhook
 * Incoming WhatsApp webhook from Twilio (form-encoded) or Meta (JSON).
 * Processes APPROVE / REJECT / MODIFY decisions.
 */
router.post('/webhook', async (req: Request, res: Response) => {
  const extracted = extractWebhookMessage(req.body);
  if (!extracted) {
    return res.status(400).json({ error: 'Invalid webhook payload' });
  }
  if (extracted.kind === 'ignored') {
    return res.status(200).send('OK');
  }

  const parsed = WhatsAppWebhookSchema.safeParse(extracted.message);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid webhook payload', details: parsed.error.issues });
  }

  const inbound: WhatsAppInbound = {
    messageSid: parsed.data.message_sid,
    from: parsed.data.from,
    body: parsed.data.body,
    timestamp: parsed.data.timestamp,
  };

  // Store webhook event (idempotency by message_sid)
    const existing = await db.webhookEvent.findFirst({
      where: {
        source: 'whatsapp',
        eventType: 'inbound_message',
      },
      orderBy: { receivedAt: 'desc' },
      take: 1,
    });

    if (!existing || (existing.payload as any)?.message_sid !== inbound.messageSid) {
      await db.webhookEvent.create({
        data: {
          source: 'whatsapp',
          eventType: 'inbound_message',
          payload: inbound as any,
          processed: false,
        },
      });
    } else {
      await db.webhookEvent.update({
        where: { id: existing.id },
        data: { processed: true },
      });
    }

    const result = await whatsAppService.processInboundDecision(inbound);

    // Mark processed
    await db.webhookEvent.updateMany({
      where: { source: 'whatsapp', eventType: 'inbound_message', payload: { path: ['message_sid'], equals: inbound.messageSid } },
      data: { processed: true },
    });

    // Twilio expects TwiML response; Meta expects 200. Return 200 with simple body.
    res.status(200).send('OK');
});

export default router;
