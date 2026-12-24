/**
 * WhatsApp Approval Service
 * Sends content previews to the owner's WhatsApp for approval/reject/modify.
 *
 * Supports Twilio WhatsApp API and Meta WhatsApp Business API.
 * Approval decisions are versioned and expire — expired approvals cannot be reused.
 */

import { env } from '../../config';
import { logger } from '../../lib/logger';
import { db } from '../../lib/db';
import { META_GRAPH_VERSION } from '../../lib/meta-graph';

export type WhatsAppDecision = 'approved' | 'rejected' | 'modification_requested' | 'pending' | 'expired';

export interface WhatsAppPreview {
  contentItemId: string;
  contentVersionId: string;
  caption: string;
  hashtags: string[];
  targetPlatforms: string[];
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  whatsappTo: string;
}

export interface WhatsAppSendResult {
  messageSid: string | null;
  success: boolean;
  error?: string;
  mock?: boolean;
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
// WhatsApp Providers
// ============================================================================

class TwilioWhatsAppProvider {
  private accountSid: string | undefined;
  private authToken: string | undefined;
  private from: string | undefined;

  constructor() {
    this.accountSid = env.TWILIO_ACCOUNT_SID;
    this.authToken = env.TWILIO_AUTH_TOKEN;
    this.from = env.TWILIO_FROM;
  }

  isConfigured(): boolean {
    return !!this.accountSid && !!this.authToken && !!this.from;
  }

  async sendPreview(preview: WhatsAppPreview): Promise<WhatsAppSendResult> {
    if (!this.isConfigured()) {
      return { messageSid: null, success: false, error: 'Twilio not configured' };
    }

    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
    const body = this.buildMessageBody(preview);

    try {
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            From: toTwilioAddress(this.from!),
            To: toTwilioAddress(preview.whatsappTo),
            Body: body,
            ...(preview.mediaUrl ? { MediaUrl: preview.mediaUrl } : {}),
          }),
        }
      );

      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return { messageSid: null, success: false, error: `Twilio error: ${resp.status} ${text}` };
      }

      const data = (await resp.json()) as { sid?: string };
      return { messageSid: data.sid || null, success: true };
    } catch (err: any) {
      return { messageSid: null, success: false, error: err.message };
    }
  }

  private buildMessageBody(p: WhatsAppPreview): string {
    const lines: string[] = [];
    lines.push('📋 *Content Approval Request*');
    lines.push('');
    lines.push(`*Content:* ${p.caption}`);
    if (p.hashtags && p.hashtags.length) {
      lines.push(`*Hashtags:* ${p.hashtags.join(' ')}`);
    }
    lines.push(`*Platforms:* ${p.targetPlatforms.join(', ')}`);
    lines.push('');
    lines.push('🔘 *Action:*');
    lines.push('• *APPROVE* — post live karna hai (publish)');
    lines.push('• *REJECT* — post nahi dalna hai (reject)');
    lines.push('• *MODIFY <notes>* — post mein correction karni hai');
    lines.push('');
    lines.push('⚠️ *Check:* Content sahi hai ya galat? Verify karein phir approve karein.');
    lines.push('');
    lines.push(`_Approval expires in 48 hours._`);
    lines.push(`Content ID: ${p.contentItemId}`);
    return lines.join('\n');
  }
}

class MetaWhatsAppProvider {
  private token: string | undefined;
  private phoneNumberId: string | undefined;

  constructor() {
    this.token = env.META_WHATSAPP_TOKEN;
    this.phoneNumberId = env.META_WHATSAPP_PHONE_NUMBER_ID;
  }

  isConfigured(): boolean {
    return !!this.token && !!this.phoneNumberId;
  }

  async sendPreview(preview: WhatsAppPreview): Promise<WhatsAppSendResult> {
    if (!this.isConfigured()) {
      return { messageSid: null, success: false, error: 'Meta WhatsApp not configured' };
    }

    const body = this.buildMessageBody(preview);

    try {
      const resp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${this.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: toMetaAddress(preview.whatsappTo),
            type: 'text',
            text: { body },
            ...(preview.mediaUrl ? { type: 'image', image: { link: preview.mediaUrl } } : {}),
          }),
        }
      );

      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return { messageSid: null, success: false, error: `Meta WhatsApp error: ${resp.status} ${text}` };
      }

      const data = (await resp.json()) as { messaging_product?: string; contacts?: Array<{ wa_id?: string }>; errors?: any };
      return { messageSid: data.contacts?.[0]?.wa_id || null, success: true };
    } catch (err: any) {
      return { messageSid: null, success: false, error: err.message };
    }
  }

  private buildMessageBody(p: WhatsAppPreview): string {
    const lines: string[] = [];
    lines.push('📋 *Content Approval Request*');
    lines.push('');
    lines.push(`*Content:* ${p.caption}`);
    if (p.hashtags && p.hashtags.length) {
      lines.push(`*Hashtags:* ${p.hashtags.join(' ')}`);
    }
    lines.push(`*Platforms:* ${p.targetPlatforms.join(', ')}`);
    lines.push('');
    lines.push('🔘 *Action:*');
    lines.push('• *APPROVE* — post live karna hai (publish)');
    lines.push('• *REJECT* — post nahi dalna hai (reject)');
    lines.push('• *MODIFY <notes>* — post mein correction karni hai');
    lines.push('');
    lines.push('⚠️ *Check:* Content sahi hai ya galat? Verify karein phir approve karein.');
    lines.push('');
    lines.push(`_Approval expires in 48 hours._`);
    lines.push(`Content ID: ${p.contentItemId}`);
    return lines.join('\n');
  }
}

/**
 * MOCK provider for local development (MOCK_WHATSAPP=true).
 * Messages are logged, NOT delivered. Responses carry mock:true so the UI can label them.
 */
class MockWhatsAppProvider {
  isConfigured(): boolean {
    return true;
  }

  async sendPreview(preview: WhatsAppPreview): Promise<WhatsAppSendResult> {
    const messageSid = `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    logger.info(
      { mock: true, to: preview.whatsappTo, contentItemId: preview.contentItemId, messageSid },
      '[MOCK WhatsApp] Approval preview simulated (NOT delivered)'
    );
    return { messageSid, success: true, mock: true };
  }
}

// ============================================================================
// WhatsApp Service
// ============================================================================

export class WhatsAppService {
  private provider: TwilioWhatsAppProvider | MetaWhatsAppProvider | MockWhatsAppProvider;
  private providerName: string;

  constructor() {
    if (env.MOCK_WHATSAPP) {
      this.provider = new MockWhatsAppProvider();
      this.providerName = 'mock';
    } else if (env.WHATSAPP_PROVIDER === 'meta-whatsapp-business') {
      this.provider = new MetaWhatsAppProvider();
      this.providerName = 'meta-whatsapp-business';
    } else {
      this.provider = new TwilioWhatsAppProvider();
      this.providerName = 'twilio';
    }
    logger.info({ provider: this.providerName, configured: this.provider.isConfigured(), mock: env.MOCK_WHATSAPP }, 'WhatsAppService initialized');
  }

  isConfigured(): boolean {
    return this.provider.isConfigured();
  }

  isMock(): boolean {
    return this.providerName === 'mock';
  }

  getProviderName(): string {
    return this.providerName;
  }

  /**
   * Send a plain text WhatsApp message via the configured provider.
   * In MOCK mode the message is logged only and marked mock:true.
   */
  async sendTextMessage(to: string, body: string): Promise<WhatsAppSendResult> {
    if (this.isMock()) {
      const messageSid = `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      logger.info({ mock: true, to, messageSid, body: body.slice(0, 120) }, '[MOCK WhatsApp] Text message simulated (NOT delivered)');
      return { messageSid, success: true, mock: true };
    }
    if (!this.isConfigured()) {
      return { messageSid: null, success: false, error: `${this.providerName} is not configured` };
    }
    try {
      if (this.providerName === 'meta-whatsapp-business') {
        const resp = await fetch(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${env.META_WHATSAPP_PHONE_NUMBER_ID}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${env.META_WHATSAPP_TOKEN}`,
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
          return { messageSid: null, success: false, error: `Meta WhatsApp error: ${resp.status} ${text}` };
        }
        const data = (await resp.json()) as { messages?: Array<{ id?: string }> };
        return { messageSid: data.messages?.[0]?.id || null, success: true };
      }

      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            From: toTwilioAddress(env.TWILIO_FROM!),
            To: toTwilioAddress(to),
            Body: body,
          }),
        }
      );
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return { messageSid: null, success: false, error: `Twilio error: ${resp.status} ${text}` };
      }
      const data = (await resp.json()) as { sid?: string };
      return { messageSid: data.sid || null, success: true };
    } catch (err: any) {
      return { messageSid: null, success: false, error: err.message };
    }
  }

  /**
   * Send content preview to owner's WhatsApp for approval.
   * Creates an approval record linked to the exact content version.
   */
  async sendForApproval(preview: WhatsAppPreview): Promise<{
    approvalId: string;
    sendResult: WhatsAppSendResult;
    expiresAt: Date;
  }> {
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours

    // Create approval record (PENDING)
    const approval = await db.approval.create({
      data: {
        contentItemId: preview.contentItemId,
        contentVersionId: preview.contentVersionId,
        whatsappMessageSid: '', // filled after send
        whatsappTo: normalizePhoneNumber(preview.whatsappTo) || preview.whatsappTo,
        decision: 'PENDING',
        expiresAt,
      },
    });

    // Send WhatsApp message
    const sendResult = await this.provider.sendPreview(preview);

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
            provider: this.providerName,
            messageSid: sendResult.messageSid,
          },
        },
      });

      logger.info({
        approvalId: approval.id,
        contentItemId: preview.contentItemId,
        messageSid: sendResult.messageSid,
        expiresAt,
      }, 'WhatsApp approval sent');
    } else {
      logger.error({
        approvalId: approval.id,
        error: sendResult.error,
      }, 'WhatsApp approval send failed');
    }

    return { approvalId: approval.id, sendResult, expiresAt };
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
    const upper = body.toUpperCase();

    let decision: WhatsAppDecision = 'pending';
    let modificationNotes: string | null = null;

    if (upper === 'APPROVE' || upper.startsWith('APPROVE')) {
      decision = 'approved';
    } else if (upper === 'REJECT' || upper.startsWith('REJECT')) {
      decision = 'rejected';
    } else if (upper.startsWith('MODIFY')) {
      decision = 'modification_requested';
      modificationNotes = body.substring(7).trim() || 'Modification requested';
    }

    // Find the most recent PENDING approval for this WhatsApp number.
    // Twilio sends "whatsapp:+91...", Meta sends "91...", records store "+91...".
    const normalizedFrom = normalizePhoneNumber(inbound.from);
    const toCandidates = Array.from(
      new Set([normalizedFrom, inbound.from, inbound.from.replace(/^whatsapp:/i, '')].filter(Boolean))
    );

    const pendingApproval = await db.approval.findFirst({
      where: {
        whatsappTo: { in: toCandidates },
        decision: 'PENDING',
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      include: { contentItem: true, contentVersion: true },
    });

    let approvalId: string | null = null;
    let contentItemId: string | null = null;

    if (pendingApproval) {
      // Check expiry
      if (new Date() > pendingApproval.expiresAt) {
        await db.approval.update({
          where: { id: pendingApproval.id },
          data: { decision: 'EXPIRED' },
        });
        await db.contentItem.update({
          where: { id: pendingApproval.contentItemId },
          data: { status: 'FAILED' },
        });
        return { decision: 'expired', approvalId: pendingApproval.id, contentItemId: pendingApproval.contentItemId, modificationNotes: null };
      }

      // Record decision
      await db.approval.update({
        where: { id: pendingApproval.id },
        data: {
          decision: decision as any,
          decidedAt: new Date(),
          modificationNotes,
        },
      });

      // Update content item status
      const statusMap: Record<string, string> = {
        approved: 'APPROVED',
        rejected: 'REJECTED',
        modification_requested: 'MODIFICATION_REQUESTED',
      };

      const updateData: any = {
        status: statusMap[decision] as any,
        approvedAt: decision === 'approved' ? new Date() : undefined,
        approvedBy: undefined, // WhatsApp decision, not dashboard user
      };

      if (decision === 'approved') {
        updateData.approvedVersionId = pendingApproval.contentVersionId;
        updateData.approvalExpiresAt = pendingApproval.expiresAt;
      } else if (decision === 'rejected') {
        updateData.rejectionReason = modificationNotes;
      }

      await db.contentItem.update({
        where: { id: pendingApproval.contentItemId },
        data: updateData,
      });

      // Audit log
      await db.auditLog.create({
        data: {
          action: `whatsapp_${decision}`,
          resourceType: 'approval',
          resourceId: pendingApproval.id,
          details: {
            contentItemId: pendingApproval.contentItemId,
            contentVersionId: pendingApproval.contentVersionId,
            decision,
            modificationNotes,
            from: inbound.from,
          },
        },
      });

      approvalId = pendingApproval.id;
      contentItemId = pendingApproval.contentItemId;

      logger.info({
        approvalId,
        contentItemId,
        decision,
        from: inbound.from,
      }, 'WhatsApp approval decision processed');
    }

    return { decision, approvalId, contentItemId, modificationNotes };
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
      await db.contentItem.update({
        where: { id: approval.contentItemId },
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
