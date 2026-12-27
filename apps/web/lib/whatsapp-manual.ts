import { OWNER_WHATSAPP } from '../components/setup/types';

/** Same 8-character approval code shown in the WhatsApp message. */
export function approvalCodeFor(approvalId: string): string {
  return String(approvalId || '').replace(/-/g, '').slice(0, 8);
}

export function normalizeWhatsAppRecipient(raw?: string | null): string {
  const trimmed = String(raw || '').trim().replace(/^whatsapp:/i, '');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return OWNER_WHATSAPP;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  return `+${digits}`;
}

function formatExpiry(expiresAt?: string | null): string | null {
  if (!expiresAt) return null;
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return `${new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(date)} IST`;
  } catch {
    return date.toLocaleString('en-IN');
  }
}

/**
 * Plain text message the owner copies/sends from their own WhatsApp Business
 * App in Manual approval mode. Mirrors the API's manual message builder.
 */
export function buildManualApprovalMessage(input: {
  approvalCode: string;
  title?: string | null;
  caption?: string | null;
  targetUrl?: string | null;
  platforms?: string[] | null;
  mediaUrl?: string | null;
  expiresAt?: string | null;
}): string {
  const lines: string[] = ['*Manual WhatsApp Approval Request*'];
  if (input.title) lines.push(`Title: ${input.title}`);
  lines.push('', `Message: ${input.caption || '(empty caption)'}`);
  if (input.targetUrl) lines.push(`URL: ${input.targetUrl}`);
  if (input.platforms && input.platforms.length > 0) {
    lines.push(`Platforms: ${input.platforms.join(', ')}`);
  }
  if (input.mediaUrl) lines.push(`Media: ${input.mediaUrl}`);
  lines.push('', `Approval code: ${input.approvalCode}`);
  lines.push(
    `Reply: APPROVE ${input.approvalCode} (publish) or REJECT ${input.approvalCode} (do not publish)`
  );
  const expiry = formatExpiry(input.expiresAt);
  if (expiry) lines.push(`Valid until: ${expiry}`);
  lines.push('', 'After sending this message, mark Approved or Rejected on the website Approvals page.');
  return lines.join('\n');
}

/** Build the Open WhatsApp (wa.me) link for a recipient, optionally prefilled. */
export function manualWhatsAppUrl(whatsappTo?: string | null, message?: string): string {
  const digits = normalizeWhatsAppRecipient(whatsappTo).replace(/\D/g, '');
  const base = `https://wa.me/${digits || '919604919747'}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/** Convenience helper for an approval row/item snapshot. */
export function manualApprovalShare(input: {
  approvalId: string;
  title?: string | null;
  caption?: string | null;
  targetUrl?: string | null;
  platforms?: string[] | null;
  mediaUrl?: string | null;
  expiresAt?: string | null;
  whatsappTo?: string | null;
}): { approvalCode: string; message: string; whatsappUrl: string } {
  const approvalCode = approvalCodeFor(input.approvalId);
  const message = buildManualApprovalMessage({
    approvalCode,
    title: input.title,
    caption: input.caption,
    targetUrl: input.targetUrl,
    platforms: input.platforms,
    mediaUrl: input.mediaUrl,
    expiresAt: input.expiresAt,
  });
  return {
    approvalCode,
    message,
    whatsappUrl: manualWhatsAppUrl(input.whatsappTo || OWNER_WHATSAPP, message),
  };
}
