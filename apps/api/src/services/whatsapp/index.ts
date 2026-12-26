/**
 * WhatsApp Approval Service
 * Sends content previews to the owner's WhatsApp for approval/reject/modify.
 *
 * Supports Twilio WhatsApp, Meta WhatsApp Cloud API and an explicit MOCK mode.
 * Credentials are resolved on every send: saved Settings credentials win over
 * env vars, so the owner can go live from Settings without a redeploy.
 * Approval decisions are versioned and expire — expired approvals cannot be reused.
 */

import { randomUUID } from 'crypto';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import { db } from '../../lib/db';
import { META_GRAPH_VERSION } from '../../lib/meta-graph';
import { isKnownVideoPageUrl } from '../../lib/video-url';
import { computeApprovalAuthorizationExpiry } from '../content-approval/expiry';
import { resolveWhatsAppConfig, ResolvedWhatsAppConfig } from '../integrations';

export type WhatsAppDecision = 'approved' | 'rejected' | 'modification_requested' | 'pending' | 'expired';

export interface WhatsAppPreview {
  contentItemId: string;
  contentVersionId: string;
  title?: string;
  caption: string;
  hashtags: string[];
  targetPlatforms: string[];
  targetUrl?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  whatsappTo: string;
  /** Scheduled publish time (shown to the owner so they approve the right slot). */
  scheduledFor?: Date | null;
  /** Short approval reference (first 8 chars of the Approval id) so replies can target one request. */
  approvalCode?: string;
}

export type InboundCommandKind = 'approve' | 'reject' | 'modify' | 'unknown';

export interface InboundCommand {
  kind: InboundCommandKind;
  code?: string;
  notes?: string;
}

/**
 * Parse WhatsApp reply commands. Accepts:
 *   APPROVE | APPROVE <code> | APPROVED
 *   REJECT | REJECT <code> | REJECTED
 *   MODIFY [<code>] <notes> | MODIFICATION [<code>] <notes>
 */
export function parseInboundDecisionCommand(body: string): InboundCommand {
  const text = String(body || '').trim();
  const match = text.match(/^(APPROVE|APPROVED|REJECT|REJECTED|MODIFY|MODIFICATION)\b[\s:,-]*(.*)$/i);
  if (!match) return { kind: 'unknown' };
  const word = match[1].toUpperCase();
  const rest = (match[2] || '').trim();
  const tokens = rest ? rest.split(/\s+/) : [];
  const codePattern = /^[a-f0-9]{6,36}$/i;

  if (word.startsWith('APPROVE')) {
    const code = tokens[0] && codePattern.test(tokens[0]) ? tokens[0].toLowerCase() : undefined;
    return { kind: 'approve', ...(code ? { code } : {}) };
  }
  if (word.startsWith('REJECT')) {
    const code = tokens[0] && codePattern.test(tokens[0]) ? tokens[0].toLowerCase() : undefined;
    const notes = (code ? tokens.slice(1) : tokens).join(' ').trim();
    return { kind: 'reject', ...(code ? { code } : {}), ...(notes ? { notes } : {}) };
  }
  // MODIFY / MODIFICATION
  let code: string | undefined;
  let noteTokens = tokens;
  if (tokens[0] && codePattern.test(tokens[0])) {
    code = tokens[0].toLowerCase();
    noteTokens = tokens.slice(1);
  }
  const notes = noteTokens.join(' ').trim();
  return { kind: 'modify', ...(code ? { code } : {}), ...(notes ? { notes } : {}) };
}

/** Message text sent to the owner on WhatsApp (Twilio + Meta Cloud API + mock logs). */
export function buildApprovalMessageBody(p: WhatsAppPreview, includeMediaLink = true): string {
  const lines: string[] = [];
  lines.push('📋 *Content Approval Request*');
  if (p.title) lines.push(`*Title:* ${p.title}`);
  lines.push('');
  lines.push(`*Message:* ${p.caption}`);
  if (p.targetUrl) lines.push(`*URL:* ${p.targetUrl}`);
  if (p.hashtags && p.hashtags.length) {
    lines.push(`*Hashtags:* ${p.hashtags.join(' ')}`);
  }
  if (p.scheduledFor) {
    lines.push(
      `*Scheduled for:* ${new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(p.scheduledFor))} IST`
    );
  }
  lines.push(`*Platforms:* ${(p.targetPlatforms || []).join(', ') || '—'}`);
  if (p.mediaType) {
    lines.push(`*Media:* ${p.mediaType === 'video' ? 'Video' : 'Image'} attached`);
  }
  if (p.mediaUrl && includeMediaLink) {
    lines.push(`*Media preview:* ${p.mediaUrl}`);
  }
  lines.push('');
  lines.push('🔘 *Reply on WhatsApp:*');
  lines.push(`• *APPROVE${p.approvalCode ? ` ${p.approvalCode}` : ''}* — post publish karein`);
  lines.push(`• *REJECT${p.approvalCode ? ` ${p.approvalCode}` : ''}* — post nahi karna hai`);
  lines.push(`• *MODIFY${p.approvalCode ? ` ${p.approvalCode}` : ''} <notes>* — correction chahiye`);
  lines.push('');
  lines.push('⚠️ *Nothing is posted until the owner approves.*');
  lines.push('_Approval expires in 48 hours._');
  if (p.approvalCode) lines.push(`Ref: ${p.approvalCode}`);
  lines.push(`Content ID: ${p.contentItemId}`);
  return lines.join('\n');
}

export interface WhatsAppSendResult {
  messageSid: string | null;
  success: boolean;
  error?: string;
  mock?: boolean;
}

/**
 * Turn a raw Meta Cloud API send error into an actionable owner-facing message.
 * Meta puts the useful info in the JSON error's `code`, `message` and
 * `error_data.details`; the raw HTTP body alone leaves the owner guessing.
 */
export function formatMetaWhatsAppSendError(httpStatus: number, rawText: string): string {
  let parsed: any = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    /* provider returned plain text */
  }
  const err = parsed?.error;
  const numericCode = typeof err?.code === 'number' ? err.code : Number(err?.code);
  const code = Number.isFinite(numericCode) && numericCode > 0 ? numericCode : undefined;
  const metaMessage = String(err?.message || '').trim();
  const details = String(err?.error_data?.details || '').trim();
  const raw = (metaMessage || details || rawText || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const codeLabel = code ? `Meta WhatsApp error ${code}` : `Meta WhatsApp error (HTTP ${httpStatus})`;

  if (code === 131047) {
    return (
      `${codeLabel}: 24-hour WhatsApp reply window is closed. Owner ko pehle isi business number par ` +
      'koi WhatsApp message bhejna hoga (e.g. "Hi") taaki window khule; 24h ke baad approval request ke liye ' +
      'WhatsApp Manager me approved Utility template zaroori hai.'
    );
  }
  if (code === 131037) {
    return (
      `${codeLabel}: is business number ka display name Meta review me pending hai. WhatsApp Manager → ` +
      'Account tools → Phone numbers me display name approve hone tak koi message send nahi hoga. ' +
      'Meta-provided +1 555 test number par approve hone se pehle sirf limited messages allowed hain; ' +
      'reliable production delivery ke liye apna verified business number add karein.'
    );
  }
  if (code === 131042 || code === 141006) {
    return (
      `${codeLabel}: WABA ke payment method me error hai, isliye business-initiated WhatsApp messages ` +
      'block hain. WhatsApp Manager → Billing & payments me valid payment method add/update karein, ' +
      'phir Resend dabayein.'
    );
  }
  if (code === 131030) {
    return (
      `${codeLabel}: recipient number is test-number allowed list me nahi hai. Meta app → WhatsApp → ` +
      'API Setup me owner ka number allowed test recipients me add karein.'
    );
  }
  if (code === 190) {
    return (
      `${codeLabel}: WhatsApp access token invalid ya expired hai. Social → Setup & Keys → WhatsApp Approval Delivery me ` +
      'fresh permanent System User token save karein.'
    );
  }
  if (code === 100 || code === 10) {
    return (
      `${codeLabel}: saved token me is action ki permission nahi hai. System User token me ` +
      `whatsapp_business_messaging aur whatsapp_business_management scopes check karein.${raw ? ` (${raw})` : ''}`
    );
  }
  return raw ? `${codeLabel}: ${raw}` : `${codeLabel} (HTTP ${httpStatus})`;
}

export interface WhatsAppInbound {
  messageSid: string;
  from: string;
  body: string;
  timestamp: string;
}

// ============================================================================
// Phone number helpers
// - Records are stored in E.164 (+919604919747)
// - Twilio expects "whatsapp:+919604919747"
// - Meta Cloud API expects digits only ("919604919747")
// ============================================================================

/** Normalize a phone number to E.164. 10-digit numbers are assumed to be Indian (+91). */
export function normalizePhoneNumber(raw: string): string {
  let value = String(raw || '').trim();
  if (!value) return '';
  value = value.replace(/^whatsapp:/i, '').trim();
  const digits = value.replace(/[^\d]/g, '');
  if (!digits) return '';

  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length === 13 && digits.startsWith('091')) return `+${digits.slice(1)}`;
  return `+${digits}`;
}

/** Twilio WhatsApp address, e.g. "whatsapp:+919604919747". */
export function toTwilioAddress(raw: string): string {
  const e164 = normalizePhoneNumber(raw);
  return e164 ? `whatsapp:${e164}` : String(raw || '').trim();
}

/** Meta Cloud API recipient, digits only with country code, e.g. "919604919747". */
export function toMetaAddress(raw: string): string {
  return normalizePhoneNumber(raw).replace(/^\+/, '');
}

// ============================================================================
// Provider calls (config passed in, never cached from env)
// ============================================================================

async function sendTwilioPreview(
  cfg: ResolvedWhatsAppConfig,
  preview: WhatsAppPreview
): Promise<WhatsAppSendResult> {
  const accountSid = cfg.twilioAccountSid;
  const authToken = cfg.twilioAuthToken;
  const from = cfg.twilioFrom;
  if (!accountSid || !authToken || !from) {
    return {
      messageSid: null,
      success: false,
      error: cfg.error || 'Twilio WhatsApp is not configured. Save Account SID, Auth Token and From number in Social → Setup & Keys → WhatsApp Approval Delivery.',
    };
  }

  const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const body = buildApprovalMessageBody(preview);
  const mediaUrl = preview.mediaUrl && /^https?:\/\//i.test(preview.mediaUrl) ? preview.mediaUrl : undefined;
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;

  const post = async (withMedia: boolean) => {
    const params = new URLSearchParams({
      From: toTwilioAddress(from),
      To: toTwilioAddress(preview.whatsappTo),
      Body: body,
    });
    if (withMedia && mediaUrl) params.set('MediaUrl', mediaUrl);
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    });
  };

  try {
    let resp = await post(!!mediaUrl);
    // Body already contains the media preview link. If Twilio rejects the media
    // attachment, still deliver the approval text so the owner can decide.
    if (!resp.ok && mediaUrl) {
      const firstText = await resp.text().catch(() => '');
      logger.warn({ status: resp.status, error: firstText.slice(0, 300) }, 'Twilio media approval failed; retrying text-only');
      resp = await post(false);
      if (resp.ok) {
        const data = (await resp.json()) as { sid?: string };
        return { messageSid: data.sid || null, success: true };
      }
    }

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { messageSid: null, success: false, error: `Twilio error: ${resp.status} ${text.slice(0, 500)}` };
    }

    const data = (await resp.json()) as { sid?: string };
    return { messageSid: data.sid || null, success: true };
  } catch (err: any) {
    return { messageSid: null, success: false, error: err.message };
  }
}

async function sendMetaPreview(
  cfg: ResolvedWhatsAppConfig,
  preview: WhatsAppPreview
): Promise<WhatsAppSendResult> {
  const token = cfg.metaAccessToken;
  const phoneNumberId = cfg.metaPhoneNumberId;
  if (!token || !phoneNumberId) {
    return {
      messageSid: null,
      success: false,
      error: cfg.error || 'Meta WhatsApp is not configured. Save Phone Number ID and Access Token in Social → Setup & Keys → WhatsApp Approval Delivery.',
    };
  }

  const body = buildApprovalMessageBody(preview);
  const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${phoneNumberId}/messages`;
  const to = toMetaAddress(preview.whatsappTo);
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  try {
    // 1) Text message with full preview + reply instructions.
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body, preview_url: !!preview.targetUrl },
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { messageSid: null, success: false, error: formatMetaWhatsAppSendError(resp.status, text) };
    }

    const data = (await resp.json()) as { messages?: Array<{ id?: string }>; contacts?: Array<{ wa_id?: string }>; errors?: any };
    const messageSid = data.messages?.[0]?.id || null;
    logger.info(
      { to, messageSid, phoneNumberId, acceptedContacts: data.contacts?.map((c) => c.wa_id) || [] },
      'Meta WhatsApp message accepted; delivery status arrives asynchronously via webhook'
    );

    // 2) Optional native image/video message (kept separate because WhatsApp media messages don't take a body).
    // YouTube/Vimeo page links are HTML pages, not media files — sending them as type=video/image fails and
    // wastes the test number's limited sends. The text message already contains the preview link.
    if (
      preview.mediaUrl &&
      /^https?:\/\//i.test(preview.mediaUrl) &&
      !isKnownVideoPageUrl(preview.mediaUrl)
    ) {
      const mediaType = preview.mediaType === 'video' ? 'video' : 'image';
      try {
        const mediaResp = await fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: mediaType,
            [mediaType]: { link: preview.mediaUrl },
          }),
        });
        if (!mediaResp.ok) {
          logger.warn({ status: mediaResp.status, mediaType }, 'Meta WhatsApp media preview failed (text approval still sent)');
        }
      } catch (mediaErr: any) {
        logger.warn({ error: mediaErr?.message, mediaType }, 'Meta WhatsApp media preview failed (text approval still sent)');
      }
    }

    return { messageSid, success: true };
  } catch (err: any) {
    return { messageSid: null, success: false, error: err.message };
  }
}

function sendMockPreview(preview: WhatsAppPreview): WhatsAppSendResult {
  const messageSid = `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  logger.info(
    {
      mock: true,
      to: preview.whatsappTo,
      contentItemId: preview.contentItemId,
      messageSid,
      targetUrl: preview.targetUrl,
      mediaType: preview.mediaType,
      mediaUrl: preview.mediaUrl,
    },
    `[MOCK WhatsApp] Approval preview simulated (NOT delivered): ${buildApprovalMessageBody(preview).slice(0, 500)}`
  );
  return { messageSid, success: true, mock: true };
}

async function sendPreviewWithConfig(
  cfg: ResolvedWhatsAppConfig,
  preview: WhatsAppPreview
): Promise<WhatsAppSendResult> {
  if (cfg.mock) return sendMockPreview(preview);
  if (cfg.provider === 'meta-whatsapp-business') return sendMetaPreview(cfg, preview);
  return sendTwilioPreview(cfg, preview);
}

async function sendTextWithConfig(
  cfg: ResolvedWhatsAppConfig,
  to: string,
  body: string
): Promise<WhatsAppSendResult> {
  if (cfg.mock) {
    const messageSid = `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    logger.info({ mock: true, to, messageSid, body: body.slice(0, 120) }, '[MOCK WhatsApp] Text message simulated (NOT delivered)');
    return { messageSid, success: true, mock: true };
  }

  if (cfg.provider === 'meta-whatsapp-business') {
    if (!cfg.configured || !cfg.metaAccessToken || !cfg.metaPhoneNumberId) {
      return {
        messageSid: null,
        success: false,
        error: cfg.error || 'Meta WhatsApp is not configured. Save credentials in Social → Setup & Keys → WhatsApp Approval Delivery.',
      };
    }
    try {
      const resp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${cfg.metaPhoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.metaAccessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: toMetaAddress(to),
            type: 'text',
            text: { body },
          }),
        }
      );
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return { messageSid: null, success: false, error: formatMetaWhatsAppSendError(resp.status, text) };
      }
      const data = (await resp.json()) as { messages?: Array<{ id?: string }> };
      const messageSid = data.messages?.[0]?.id || null;
      logger.info(
        { to, messageSid, phoneNumberId: cfg.metaPhoneNumberId },
        'Meta WhatsApp text message accepted; delivery status arrives asynchronously via webhook'
      );
      return { messageSid, success: true };
    } catch (err: any) {
      return { messageSid: null, success: false, error: err.message };
    }
  }

  if (!cfg.configured || !cfg.twilioAccountSid || !cfg.twilioAuthToken || !cfg.twilioFrom) {
    return {
      messageSid: null,
      success: false,
      error: cfg.error || 'Twilio WhatsApp is not configured. Save credentials in Social → Setup & Keys → WhatsApp Approval Delivery.',
    };
  }
  try {
    const resp = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.twilioAccountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${cfg.twilioAccountSid}:${cfg.twilioAuthToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          From: toTwilioAddress(cfg.twilioFrom),
          To: toTwilioAddress(to),
          Body: body,
        }),
      }
    );
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return { messageSid: null, success: false, error: `Twilio error: ${resp.status} ${text.slice(0, 500)}` };
    }
    const data = (await resp.json()) as { sid?: string };
    return { messageSid: data.sid || null, success: true };
  } catch (err: any) {
    return { messageSid: null, success: false, error: err.message };
  }
}

// ============================================================================
// WhatsApp Service
// ============================================================================

export class WhatsAppService {
  constructor() {
    logger.info(
      { envMock: env.MOCK_WHATSAPP, envProvider: env.WHATSAPP_PROVIDER },
      'WhatsAppService initialized (credentials resolved from Settings/DB, env fallback)'
    );
  }

  async isConfigured(): Promise<boolean> {
    const cfg = await resolveWhatsAppConfig();
    return cfg.mock || cfg.configured;
  }

  async isMock(): Promise<boolean> {
    return (await resolveWhatsAppConfig()).mock;
  }

  async getProviderName(): Promise<string> {
    return (await resolveWhatsAppConfig()).provider;
  }

  /** Current resolved config (used by status/webhook routes). */
  async getResolvedConfig(): Promise<ResolvedWhatsAppConfig> {
    return resolveWhatsAppConfig();
  }

  /**
   * Send a plain text WhatsApp message via the configured provider.
   * In MOCK mode the message is logged only and marked mock:true.
   */
  async sendTextMessage(to: string, body: string): Promise<WhatsAppSendResult> {
    const cfg = await resolveWhatsAppConfig();
    return sendTextWithConfig(cfg, to, body);
  }

  /**
   * Send content preview to owner's WhatsApp for approval.
   * Creates an approval record linked to the exact content version.
   */
  async sendForApproval(preview: WhatsAppPreview): Promise<{
    approvalId: string;
    sendResult: WhatsAppSendResult;
    expiresAt: Date;
    mock: boolean;
    provider: string;
  }> {
    const cfg = await resolveWhatsAppConfig();
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours
    const approvalId = randomUUID();
    const approvalCode = approvalId.replace(/-/g, '').slice(0, 8);
    const previewWithCode: WhatsAppPreview = { ...preview, approvalCode };

    // Create approval record (PENDING) with a snapshot of exactly what is shown
    // to the owner, so later edits can't change what was approved.
    const approval = await db.approval.create({
      data: {
        id: approvalId,
        contentItemId: preview.contentItemId,
        contentVersionId: preview.contentVersionId,
        whatsappMessageSid: '', // filled after send
        whatsappTo: normalizePhoneNumber(preview.whatsappTo) || preview.whatsappTo,
        decision: 'PENDING',
        expiresAt,
        previewCaption: preview.caption,
        previewMediaUrl: preview.mediaUrl ?? null,
        previewMediaType: preview.mediaType ?? null,
        previewTargetUrl: preview.targetUrl ?? null,
        previewPlatforms: preview.targetPlatforms ?? [],
      },
    });

    // Send WhatsApp message (preview includes approval code + media link).
    const sendResult = await sendPreviewWithConfig(cfg, previewWithCode);

    // Update approval with message SID if sent
    if (sendResult.success && sendResult.messageSid) {
      await db.approval.update({
        where: { id: approval.id },
        data: { whatsappMessageSid: sendResult.messageSid },
      });

      // Audit log
      await db.auditLog.create({
        data: {
          action: 'whatsapp_approval_sent',
          resourceType: 'approval',
          resourceId: approval.id,
          details: {
            contentItemId: preview.contentItemId,
            contentVersionId: preview.contentVersionId,
            provider: cfg.provider,
            configSource: cfg.source,
            messageSid: sendResult.messageSid,
            mock: sendResult.mock === true,
            approvalCode,
            targetUrl: preview.targetUrl,
            mediaUrl: preview.mediaUrl,
            mediaType: preview.mediaType,
            scheduledFor: preview.scheduledFor,
          },
        },
      });

      logger.info({
        approvalId: approval.id,
        contentItemId: preview.contentItemId,
        provider: cfg.provider,
        messageSid: sendResult.messageSid,
        expiresAt,
      }, 'WhatsApp approval sent');
    } else {
      logger.error({
        approvalId: approval.id,
        provider: cfg.provider,
        error: sendResult.error,
      }, 'WhatsApp approval send failed');
    }

    return {
      approvalId: approval.id,
      sendResult,
      expiresAt,
      mock: cfg.mock,
      provider: cfg.provider,
    };
  }

  /**
   * Re-send the WhatsApp message for an existing PENDING approval, keeping the
   * same approval ID, approval code and snapshot. Used when the owner clicks
   * "Resend WhatsApp approval" because the earlier message never arrived —
   * it must never create a duplicate pending approval.
   */
  async resendApproval(
    approval: {
      id: string;
      contentItemId: string;
      contentVersionId: string;
      whatsappTo: string;
      previewCaption?: string | null;
      previewMediaUrl?: string | null;
      previewMediaType?: string | null;
      previewTargetUrl?: string | null;
      previewPlatforms?: unknown;
      expiresAt: Date;
    },
    meta: {
      title?: string | null;
      hashtags?: string[];
      scheduledFor?: Date | null;
      whatsappTo?: string | null;
    } = {}
  ): Promise<{
    approvalId: string;
    sendResult: WhatsAppSendResult;
    expiresAt: Date;
    mock: boolean;
    provider: string;
    resent: true;
  }> {
    const cfg = await resolveWhatsAppConfig();
    const approvalCode = approval.id.replace(/-/g, '').slice(0, 8);
    const mediaType =
      approval.previewMediaType === 'video' || approval.previewMediaType === 'image'
        ? approval.previewMediaType
        : undefined;
    const platforms = Array.isArray(approval.previewPlatforms)
      ? approval.previewPlatforms.map(String)
      : [];
    const to =
      normalizePhoneNumber(meta.whatsappTo || approval.whatsappTo) ||
      meta.whatsappTo ||
      approval.whatsappTo;

    const preview: WhatsAppPreview = {
      contentItemId: approval.contentItemId,
      contentVersionId: approval.contentVersionId,
      title: meta.title || undefined,
      caption: approval.previewCaption || '',
      hashtags: meta.hashtags || [],
      targetPlatforms: platforms,
      targetUrl: approval.previewTargetUrl || undefined,
      mediaUrl: approval.previewMediaUrl || undefined,
      mediaType,
      whatsappTo: to,
      scheduledFor: meta.scheduledFor ?? null,
      approvalCode,
    };

    const sendResult = await sendPreviewWithConfig(cfg, preview);

    if (sendResult.success) {
      await db.approval.update({
        where: { id: approval.id },
        data: {
          ...(sendResult.messageSid ? { whatsappMessageSid: sendResult.messageSid } : {}),
          whatsappTo: to,
        },
      });

      await db.auditLog.create({
        data: {
          action: 'whatsapp_approval_resent',
          resourceType: 'approval',
          resourceId: approval.id,
          details: {
            contentItemId: preview.contentItemId,
            contentVersionId: preview.contentVersionId,
            provider: cfg.provider,
            configSource: cfg.source,
            messageSid: sendResult.messageSid,
            mock: sendResult.mock === true,
            approvalCode,
            targetUrl: preview.targetUrl,
            mediaUrl: preview.mediaUrl,
            mediaType: preview.mediaType,
            scheduledFor: preview.scheduledFor,
            to,
          },
        },
      });

      logger.info(
        {
          approvalId: approval.id,
          contentItemId: preview.contentItemId,
          provider: cfg.provider,
          messageSid: sendResult.messageSid,
        },
        'WhatsApp approval re-sent'
      );
    } else {
      logger.error(
        { approvalId: approval.id, provider: cfg.provider, error: sendResult.error },
        'WhatsApp approval resend failed'
      );
    }

    return {
      approvalId: approval.id,
      sendResult,
      expiresAt: approval.expiresAt,
      mock: cfg.mock,
      provider: cfg.provider,
      resent: true,
    };
  }

  /**
   * Process an inbound WhatsApp message as an approval decision.
   * Parses APPROVE / REJECT / MODIFY keywords.
   */
  async processInboundDecision(inbound: WhatsAppInbound): Promise<{
    decision: WhatsAppDecision;
    approvalId: string | null;
    contentItemId: string | null;
    modificationNotes: string | null;
  }> {
    const body = inbound.body.trim();
    const cmd = parseInboundDecisionCommand(body);

    if (cmd.kind === 'unknown') {
      return { decision: 'pending', approvalId: null, contentItemId: null, modificationNotes: null };
    }

    const decision: WhatsAppDecision =
      cmd.kind === 'approve'
        ? 'approved'
        : cmd.kind === 'reject'
          ? 'rejected'
          : 'modification_requested';
    const notes =
      cmd.kind === 'modify'
        ? cmd.notes?.trim() || 'Modification requested'
        : cmd.kind === 'reject'
          ? cmd.notes?.trim() || null
          : null;

    // Find PENDING approvals addressed to this WhatsApp number.
    // Twilio sends "whatsapp:+91...", Meta sends "91...", records store "+91...".
    const normalizedFrom = normalizePhoneNumber(inbound.from);
    const toCandidates = Array.from(
      new Set(
        [
          normalizedFrom,
          inbound.from,
          inbound.from.replace(/^whatsapp:/i, ''),
          normalizedFrom ? normalizedFrom.replace(/^\+/, '') : '',
        ].filter(Boolean)
      )
    );

    const candidates = await db.approval.findMany({
      where: {
        whatsappTo: { in: toCandidates },
        decision: 'PENDING',
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: {
        contentItem: {
          include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
        },
      },
    });

    // Optional approval code (APPROVE 1a2b3c4d) targets one exact request.
    const code = cmd.code?.toLowerCase();
    const matching = code
      ? candidates.filter((a) => a.id.toLowerCase().replace(/-/g, '').startsWith(code))
      : candidates;

    const now = new Date();
    const pendingApproval = matching.find((a) => a.expiresAt > now);

    if (!pendingApproval) {
      if (matching.length > 0) {
        await this.expireStaleApprovals();
        return {
          decision: 'expired',
          approvalId: matching[0].id,
          contentItemId: matching[0].contentItemId,
          modificationNotes: null,
        };
      }
      // No matching pending request from this number (or unknown reference).
      return { decision: 'pending', approvalId: null, contentItemId: null, modificationNotes: null };
    }

    // Refuse to apply an approval whose version is no longer the latest one.
    const latestVersion = pendingApproval.contentItem.versions[0];
    if (!latestVersion || latestVersion.id !== pendingApproval.contentVersionId) {
      await db.approval.update({
        where: { id: pendingApproval.id },
        data: { decision: 'EXPIRED' },
      });
      await db.auditLog.create({
        data: {
          action: 'whatsapp_approval_expired_stale_version',
          resourceType: 'approval',
          resourceId: pendingApproval.id,
          details: {
            contentItemId: pendingApproval.contentItemId,
            approvalVersionId: pendingApproval.contentVersionId,
            latestVersionId: latestVersion?.id || null,
            from: inbound.from,
          },
        },
      });
      return { decision: 'pending', approvalId: null, contentItemId: null, modificationNotes: null };
    }

    const decidedAt = new Date();
    const authExpiry = computeApprovalAuthorizationExpiry(
      decidedAt,
      pendingApproval.contentItem.scheduledFor
    );

    const approvalDecision =
      decision === 'approved'
        ? 'APPROVED'
        : decision === 'rejected'
          ? 'REJECTED'
          : 'MODIFICATION_REQUESTED';

    await db.approval.update({
      where: { id: pendingApproval.id },
      data: {
        decision: approvalDecision,
        decidedAt,
        modificationNotes: notes,
        ...(decision === 'approved' ? { expiresAt: authExpiry } : {}),
      },
    });

    const itemUpdate: any =
      decision === 'approved'
        ? {
            status: 'APPROVED',
            approvedVersionId: pendingApproval.contentVersionId,
            approvedAt: decidedAt,
            approvedBy: null, // WhatsApp decision, not a dashboard user
            approvalExpiresAt: authExpiry,
            rejectionReason: null,
          }
        : decision === 'rejected'
          ? {
              status: 'REJECTED',
              approvedVersionId: null,
              approvedAt: null,
              approvedBy: null,
              approvalExpiresAt: null,
              rejectionReason: notes || 'Rejected via WhatsApp',
            }
          : {
              status: 'MODIFICATION_REQUESTED',
              approvedVersionId: null,
              approvedAt: null,
              approvedBy: null,
              approvalExpiresAt: null,
              rejectionReason: null,
            };

    await db.contentItem.update({
      where: { id: pendingApproval.contentItemId },
      data: itemUpdate,
    });

    await db.auditLog.create({
      data: {
        action: `whatsapp_${decision}`,
        resourceType: 'approval',
        resourceId: pendingApproval.id,
        details: {
          contentItemId: pendingApproval.contentItemId,
          contentVersionId: pendingApproval.contentVersionId,
          decision,
          modificationNotes: notes,
          from: inbound.from,
          targetUrl: pendingApproval.previewTargetUrl,
          mediaUrl: pendingApproval.previewMediaUrl,
          approvalExpiresAt: decision === 'approved' ? authExpiry : undefined,
        },
      },
    });

    logger.info(
      {
        approvalId: pendingApproval.id,
        contentItemId: pendingApproval.contentItemId,
        decision,
        from: inbound.from,
      },
      'WhatsApp approval decision processed'
    );

    return {
      decision,
      approvalId: pendingApproval.id,
      contentItemId: pendingApproval.contentItemId,
      modificationNotes: decision === 'modification_requested' ? notes : null,
    };
  }

  /**
   * Send lead notification to owner's WhatsApp for review/suggestion.
   * This is suggestion-only — does NOT auto-respond or auto-publish.
   * Owner must approve before any response goes out.
   */
  async sendLeadNotification(lead: {
    id: string;
    name: string;
    phone: string;
    email?: string | null;
    source: string;
    sourcePlatform?: string | null;
    interest?: string | null;
    budget?: string | null;
    timeline?: string | null;
    notes?: string | null;
    suggestedResponse?: string;
  }, whatsappTo: string): Promise<{
    messageSid: string | null;
    success: boolean;
    error?: string;
  }> {
    const body = this.buildLeadMessageBody(lead);
    return this.sendTextMessage(whatsappTo, body);
  }

  private buildLeadMessageBody(lead: {
    id: string;
    name: string;
    phone: string;
    email?: string | null;
    source: string;
    sourcePlatform?: string | null;
    interest?: string | null;
    budget?: string | null;
    timeline?: string | null;
    notes?: string | null;
    suggestedResponse?: string;
  }): string {
    const lines: string[] = [];
    lines.push('👤 *New Lead Received*');
    lines.push('');
    lines.push(`*Name:* ${lead.name}`);
    lines.push(`*Phone:* ${lead.phone}`);
    if (lead.email) lines.push(`*Email:* ${lead.email}`);
    lines.push(`*Source:* ${lead.source}`);
    if (lead.sourcePlatform) lines.push(`*Platform:* ${lead.sourcePlatform}`);
    if (lead.interest) lines.push(`*Interest:* ${lead.interest}`);
    if (lead.budget) lines.push(`*Budget:* ${lead.budget}`);
    if (lead.timeline) lines.push(`*Timeline:* ${lead.timeline}`);
    if (lead.notes) lines.push(`*Notes:* ${lead.notes}`);
    lines.push('');
    lines.push('💡 *Suggested Response:*');
    lines.push(lead.suggestedResponse || 'Thank you for your interest. Our team will contact you shortly.');
    lines.push('');
    lines.push('⚠️ *No auto-reply.* Owner approval required before sending any response.');
    lines.push(`Lead ID: ${lead.id}`);
    return lines.join('\n');
  }

  /**
   * Check and expire any approvals that have passed their expiry time.
   */
  async expireStaleApprovals(): Promise<number> {
    const now = new Date();
    const expired = await db.approval.findMany({
      where: {
        decision: 'PENDING',
        expiresAt: { lt: now },
      },
    });

    for (const approval of expired) {
      await db.approval.update({
        where: { id: approval.id },
        data: { decision: 'EXPIRED' },
      });
      await db.contentItem.updateMany({
        where: {
          id: approval.contentItemId,
          status: 'PENDING_APPROVAL',
          approvedVersionId: null,
        },
        data: { status: 'FAILED' },
      });
    }

    if (expired.length) {
      logger.info({ count: expired.length }, 'Expired stale approvals');
    }

    return expired.length;
  }
}

export const whatsAppService = new WhatsAppService();
