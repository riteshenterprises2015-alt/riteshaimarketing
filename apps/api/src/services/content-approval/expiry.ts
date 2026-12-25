/** How long a pending WhatsApp approval request stays answerable. */
export const APPROVAL_TTL_MS = 48 * 60 * 60 * 1000;
/** Grace window after a scheduled publish time while an approved post is still valid. */
export const PUBLISH_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * After the owner explicitly approves, how long the approval authorizes
 * publishing. Immediate content is valid for 48h; scheduled content stays
 * valid through its scheduled time (+24h grace so a late cron run can still post).
 */
export function computeApprovalAuthorizationExpiry(now: Date, scheduledFor?: Date | null): Date {
  const base = now.getTime() + APPROVAL_TTL_MS;
  const scheduled = scheduledFor ? scheduledFor.getTime() + PUBLISH_GRACE_MS : 0;
  return new Date(Math.max(base, scheduled));
}
