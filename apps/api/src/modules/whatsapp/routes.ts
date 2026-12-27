import { Router, Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { WhatsAppSendForApprovalSchema, WhatsAppWebhookSchema } from '../../shared';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import { whatsAppService, WhatsAppInbound } from '../../services/whatsapp';
import { ApprovalFlowError, requestContentApproval } from '../../services/content-approval';
import {
  getWhatsAppIntegrationSummary,
  ResolvedWhatsAppConfig,
} from '../../services/integrations';

const router = Router();

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * POST /api/whatsapp/send-for-approval
 * Send the latest content version (message + URL + media snapshot) to the
 * owner's WhatsApp for approval.
 */
router.post(
  '/send-for-approval',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(WhatsAppSendForApprovalSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const { content_item_id, whatsapp_to } = req.body;

    try {
      const result = await requestContentApproval({
        contentItemId: content_item_id,
        whatsappTo: whatsapp_to,
        actorUserId: req.user!.id,
        resendPending: true,
      });

      const sent = result.sendResult.success;
      const resent = result.resent === true;
      res.status(sent ? 200 : 502).json({
        approvalId: result.approvalId,
        expiresAt: result.expiresAt,
        sent,
        resent,
        mock: result.mock,
        provider: result.provider,
        approvalMode: result.manual ? 'manual' : 'auto',
        manual: result.manual,
        approvalCode: result.approvalCode,
        manualMessage: result.manualMessage,
        whatsappUrl: result.whatsappUrl,
        contentVersionId: result.contentVersionId,
        error: result.sendResult.error,
        message: sent
          ? result.manual
            ? 'Manual WhatsApp approval request ready. No automatic WhatsApp message was sent by the app — copy the code/message and send it from your own WhatsApp, then Approve or Reject it on the website.'
            : result.mock
              ? resent
                ? 'Approval request re-sent in MOCK WhatsApp mode (simulated, not delivered to a real phone). The approval code is unchanged.'
                : 'Approval request created in MOCK WhatsApp mode. The message was simulated (not delivered to a real phone); review it in the Approvals page.'
              : resent
                ? 'WhatsApp approval request re-sent with the same approval code. Nothing will be posted until the owner replies APPROVE.'
                : 'Approval request sent to WhatsApp. Nothing will be posted until the owner replies APPROVE.'
          : `Failed to send WhatsApp approval request: ${result.sendResult.error || 'unknown error'}`,
      });
    } catch (err: any) {
      if (err instanceof ApprovalFlowError) {
        return res.status(err.statusCode).json({ error: err.message, ...(err.extra || {}) });
      }
      logger.error({ err: err?.message, contentItemId: content_item_id }, 'send-for-approval failed');
      return res.status(500).json({ error: err?.message || 'Failed to send approval request' });
    }
  }
);

/**
 * GET /api/whatsapp/approvals
 * List recent approvals (including the snapshot shown to the owner).
 */
router.get(
  '/approvals',
  authenticate,
  async (_req: Request, res: Response) => {
    await whatsAppService.expireStaleApprovals();

    const approvals = await db.approval.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        contentItem: { select: { id: true, title: true, status: true, format: true } },
        contentVersion: { select: { id: true, versionNumber: true, caption: true, hashtags: true } },
      },
    });

    res.json({ approvals });
  }
);

/**
 * GET /api/whatsapp/approvals/pending
 * Pending, unexpired approval requests.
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
        contentItem: {
          select: { id: true, title: true, status: true, format: true, scheduledFor: true },
        },
        contentVersion: true,
      },
    });
    res.json({ approvals });
  }
);

/**
 * GET /api/whatsapp/status
 * WhatsApp service configuration status (honest about MOCK mode).
 */
router.get(
  '/status',
  authenticate,
  async (_req, res) => {
    const summary = await getWhatsAppIntegrationSummary();
    const providerLabel =
      summary.provider === 'meta-whatsapp-business' ? 'Meta WhatsApp Cloud API' : summary.provider === 'twilio' ? 'Twilio WhatsApp' : 'mock';
    res.json({
      provider: summary.provider,
      configured: summary.configured,
      mock: summary.mock,
      source: summary.source,
      approvalMode: summary.approvalMode,
      manual: summary.manual,
      ownerWhatsAppNumber: summary.ownerWhatsAppNumber,
      webhookUrl: summary.webhookUrl,
      updatedAt: summary.updatedAt,
      error: summary.error,
      message: summary.manual
        ? `Manual WhatsApp approval mode: no automatic WhatsApp API message is sent. Open WhatsApp / copy the approval message from the website, send it yourself to ${summary.ownerWhatsAppNumber || 'the owner number'}, then Approve or Reject on the website. Approved scheduled content still auto-publishes at its due time.`
        : summary.mock
          ? 'MOCK WhatsApp mode: messages are simulated and NOT delivered. Save live Twilio or Meta credentials in Social → Setup & Keys → WhatsApp Approval Delivery to go live, or switch to Manual WhatsApp mode.'
          : summary.configured
            ? `Live WhatsApp delivery connected via ${providerLabel}. Approval requests are sent to ${summary.ownerWhatsAppNumber || 'the owner number'}.`
            : summary.error ||
              'WhatsApp is not configured. Owner can save Twilio or Meta WhatsApp credentials in Social → Setup & Keys → WhatsApp Approval Delivery, or switch to Manual WhatsApp mode.',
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

export type MetaDeliveryStatusUpdate = {
  messageId: string | null;
  status: string;
  recipientId: string | null;
  timestamp: string | null;
  errors: Array<{ code?: number; title?: string; message?: string; error_data?: unknown; href?: string }>;
};

/**
 * Extract delivery status callbacks (sent / delivered / read / failed) from a
 * Meta WhatsApp Cloud API webhook payload. Meta sends these asynchronously
 * after accepting a message, so they are the only way to learn that a message
 * was NOT delivered and why (e.g. re-engagement window closed, recipient not
 * allowed, etc.).
 */
export function extractMetaStatusUpdates(payload: any): MetaDeliveryStatusUpdate[] {
  const updates: MetaDeliveryStatusUpdate[] = [];
  if (!Array.isArray(payload?.entry)) return updates;
  for (const entry of payload.entry) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      if (!Array.isArray(value?.statuses)) continue;
      for (const s of value.statuses) {
        const epoch = Number(s?.timestamp);
        updates.push({
          messageId: s?.id ? String(s.id) : null,
          status: String(s?.status || 'unknown'),
          recipientId: s?.recipient_id ? String(s.recipient_id) : null,
          timestamp:
            Number.isFinite(epoch) && epoch > 0 ? new Date(epoch * 1000).toISOString() : null,
          errors: Array.isArray(s?.errors)
            ? s.errors.map((e: any) => ({
                code: typeof e?.code === 'number' ? e.code : undefined,
                title: e?.title ? String(e.title) : undefined,
                message: e?.message ? String(e.message) : undefined,
                error_data: e?.error_data,
                href: e?.href ? String(e.href) : undefined,
              }))
            : [],
        });
      }
    }
  }
  return updates;
}

/**
 * Verify webhook authenticity.
 * - When MOCK mode / generic webhooks are active, WHATSAPP_WEBHOOK_SECRET must
 *   be passed via `x-webhook-secret` header or `?secret=` query (required in
 *   production mock mode so random internet callers cannot approve content).
 * - Twilio requests are verified with X-Twilio-Signature using the resolved
 *   Twilio Auth Token (Settings DB first, then env).
 * - Meta requests are verified with X-Hub-Signature-256 using the resolved
 *   Meta App Secret (Settings DB first, then env).
 * - Live providers never accept unsigned callbacks.
 */
export async function verifyWebhookRequest(
  req: Request,
  resolvedConfig?: ResolvedWhatsAppConfig
): Promise<{ ok: boolean; reason?: string }> {
  const cfg = resolvedConfig || (await whatsAppService.getResolvedConfig());
  const provider = cfg.provider;
  const twilioSig = req.headers['x-twilio-signature'];
  const metaSig = req.headers['x-hub-signature-256'];

  // Twilio signature verification using the resolved account auth token.
  if (typeof twilioSig === 'string') {
    const twilioToken = cfg.twilioAuthToken || '';
    if (!twilioToken) {
      if (provider === 'twilio') return { ok: false, reason: 'Twilio auth token not configured' };
    } else {
      const base = (env.API_URL || '').replace(/\/$/, '');
      const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      const url = base ? `${base}/api/whatsapp/webhook` : `${proto}://${host}${req.originalUrl}`;
      const params = (req.body || {}) as Record<string, any>;
      const data =
        url +
        Object.keys(params)
          .sort()
          .map((key) => `${key}${typeof params[key] === 'string' ? params[key] : JSON.stringify(params[key])}`)
          .join('');
      const expected = createHmac('sha1', twilioToken).update(Buffer.from(data, 'utf8')).digest('base64');
      if (!safeEqual(twilioSig, expected)) return { ok: false, reason: 'Invalid Twilio signature' };
      return { ok: true };
    }
  }

  // Meta Cloud API signature verification over the exact raw request body.
  if (typeof metaSig === 'string') {
    const raw = (req as any).rawBody as Buffer | undefined;
    const metaSecret = cfg.metaAppSecret || '';
    if (!metaSecret) {
      if (provider === 'meta-whatsapp-business') {
        return { ok: false, reason: 'Meta app secret not configured. Save it in Social → Setup & Keys → WhatsApp Approval Delivery or Meta App Setup.' };
      }
    } else if (!raw) {
      return { ok: false, reason: 'Raw body unavailable for Meta signature verification' };
    } else {
      const expected = 'sha256=' + createHmac('sha256', metaSecret).update(raw).digest('hex');
      if (!safeEqual(metaSig, expected)) return { ok: false, reason: 'Invalid Meta signature' };
      return { ok: true };
    }
  }

  // Never accept unauthenticated callbacks for a real non-mock provider.
  if (provider === 'twilio') {
    return { ok: false, reason: 'Missing X-Twilio-Signature' };
  }
  if (provider === 'meta-whatsapp-business') {
    return { ok: false, reason: 'Missing X-Hub-Signature-256' };
  }

  // Mock / generic webhooks: require the shared secret when configured, and
  // fail closed in production when no secret exists so random callers cannot
  // approve content.
  const secret = env.WHATSAPP_WEBHOOK_SECRET;
  if (secret) {
    const headerSecret = String(req.headers['x-webhook-secret'] || '');
    const querySecret = typeof req.query.secret === 'string' ? req.query.secret : '';
    const provided = headerSecret || querySecret;
    if (!provided || !safeEqual(provided, secret)) {
      return { ok: false, reason: 'Invalid or missing webhook secret' };
    }
    return { ok: true };
  }

  if (env.NODE_ENV === 'production') {
    return { ok: false, reason: 'Webhook secret is not configured' };
  }

  return { ok: true };
}

/**
 * GET /api/whatsapp/webhook
 * Meta WhatsApp Cloud API webhook verification handshake. Uses the verify
 * token saved in Settings first, then falls back to env.
 */
router.get('/webhook', async (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = String(req.query['hub.verify_token'] ?? '');
  const challenge = req.query['hub.challenge'];
  const cfg = await whatsAppService.getResolvedConfig();
  const expected = cfg.metaVerifyToken || env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '';
  if (mode === 'subscribe' && expected && token && safeEqual(token, expected)) {
    return res.status(200).send(String(challenge ?? ''));
  }
  return res.status(403).json({ error: 'Webhook verification failed' });
});

/**
 * POST /api/whatsapp/webhook
 * Incoming WhatsApp webhook from Twilio (form-encoded) or Meta (JSON).
 * Processes APPROVE / REJECT / MODIFY replies. Idempotent per message SID.
 */
router.post('/webhook', async (req: Request, res: Response) => {
  const auth = await verifyWebhookRequest(req);
  if (!auth.ok) {
    logger.warn({ reason: auth.reason, ip: req.ip }, 'Rejected WhatsApp webhook');
    return res.status(401).json({ error: auth.reason || 'Unauthorized webhook' });
  }

  const extracted = extractWebhookMessage(req.body);
  if (!extracted) {
    return res.status(400).json({ error: 'Invalid webhook payload' });
  }
  if (extracted.kind === 'ignored') {
    const statusUpdates = extractMetaStatusUpdates(req.body);
    if (statusUpdates.length > 0) {
      for (const update of statusUpdates) {
        logger.info(
          {
            provider: 'meta-whatsapp-business',
            messageId: update.messageId,
            status: update.status,
            recipientId: update.recipientId,
            timestamp: update.timestamp,
            errors: update.errors,
          },
          update.errors.length > 0
            ? 'WhatsApp delivery status: FAILED'
            : `WhatsApp delivery status: ${update.status}`
        );
        // Failed deliveries are surfaced in the audit trail so they can be
        // traced back to the approval request that triggered the message.
        if (update.status === 'failed' && update.messageId) {
          try {
            const approval = await db.approval.findFirst({
              where: { whatsappMessageSid: update.messageId },
              select: { id: true, contentItemId: true },
            });
            if (approval) {
              await db.auditLog.create({
                data: {
                  action: 'whatsapp_delivery_failed',
                  resourceType: 'approval',
                  resourceId: approval.id,
                  details: {
                    messageId: update.messageId,
                    recipientId: update.recipientId,
                    errors: update.errors as any,
                    provider: 'meta-whatsapp-business',
                  },
                },
              });
            }
          } catch (auditErr: any) {
            logger.warn({ error: auditErr?.message }, 'Failed to audit WhatsApp delivery failure');
          }
        }
      }
      try {
        await db.webhookEvent.create({
          data: {
            source: 'whatsapp',
            eventType: 'status_update',
            payload: { statuses: statusUpdates } as any,
            processed: true,
          },
        });
      } catch (persistErr: any) {
        logger.warn({ error: persistErr?.message }, 'Failed to persist WhatsApp status webhook');
      }
    }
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

  // Idempotency: skip a message SID we already processed.
  const alreadyProcessed = await db.webhookEvent.findFirst({
    where: {
      source: 'whatsapp',
      eventType: 'inbound_message',
      processed: true,
      payload: { path: ['messageSid'], equals: inbound.messageSid },
    },
  });
  if (alreadyProcessed) {
    logger.info({ messageSid: inbound.messageSid }, 'Duplicate WhatsApp webhook ignored');
    return res.status(200).send('OK');
  }

  const event = await db.webhookEvent.create({
    data: {
      source: 'whatsapp',
      eventType: 'inbound_message',
      payload: inbound as any,
      processed: false,
    },
  });

  try {
    const result = await whatsAppService.processInboundDecision(inbound);
    logger.info(
      {
        messageSid: inbound.messageSid,
        decision: result.decision,
        contentItemId: result.contentItemId,
        approvalId: result.approvalId,
      },
      'WhatsApp webhook processed'
    );
  } catch (err: any) {
    logger.error({ messageSid: inbound.messageSid, error: err?.message }, 'WhatsApp webhook processing failed');
    throw err;
  }

  await db.webhookEvent.update({ where: { id: event.id }, data: { processed: true } });

  // Twilio expects TwiML response; Meta expects 200. Return 200 with simple body.
  res.status(200).send('OK');
});

export default router;
