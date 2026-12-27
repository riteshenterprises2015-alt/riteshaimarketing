/**
 * Content approval flow helpers shared by content, media, approvals, WhatsApp
 * and cron routes.
 *
 * Safety rule: an owner approval is valid only for the exact content version,
 * target URL, media URL and platforms that were shown to the owner. Any change
 * to those invalidates the approval and requires a fresh request.
 */
import { randomUUID } from 'crypto';
import { db } from '../../lib/db';
import { isKnownVideoPageUrl } from '../../lib/video-url';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import { getMediaPublicUrl } from '../media';
import { whatsAppService, WhatsAppPreview } from '../whatsapp';
import {
  APPROVAL_TTL_MS,
  PUBLISH_GRACE_MS,
  computeApprovalAuthorizationExpiry,
} from './expiry';

export { APPROVAL_TTL_MS, PUBLISH_GRACE_MS, computeApprovalAuthorizationExpiry };

export class ApprovalFlowError extends Error {
  statusCode: number;
  extra?: Record<string, any>;

  constructor(statusCode: number, message: string, extra?: Record<string, any>) {
    super(message);
    this.name = 'ApprovalFlowError';
    this.statusCode = statusCode;
    this.extra = extra;
  }
}

export interface ResolvedMedia {
  mediaId: string;
  url: string;
  type: 'image' | 'video';
  contentVersionId?: string | null;
}

export const SOCIAL_PLATFORMS = ['facebook', 'instagram', 'youtube', 'linkedin'] as const;
export type SocialPlatformName = (typeof SOCIAL_PLATFORMS)[number];

/** Normalize a JSON/list value of platforms to a unique lowercase string array. */
export function normalizePlatforms(value: any): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean)
    )
  ).sort();
}

/** Social platforms only (ads platforms are not published through OAuth accounts). */
export function socialPlatformsOf(value: any): SocialPlatformName[] {
  const set = new Set<string>(SOCIAL_PLATFORMS);
  return normalizePlatforms(value).filter((p): p is SocialPlatformName => set.has(p));
}

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

/** The exact message text shown to the owner on WhatsApp for a version. */
export function computeCurrentCaption(
  item: { title?: string | null },
  version: { caption?: string | null; hook?: string | null; script?: string | null }
): string {
  return version.caption || version.hook || version.script || item.title || '';
}

/** Same 8-character approval code shown in the WhatsApp message. */
export function approvalCodeFor(approvalId: string): string {
  return String(approvalId || '').replace(/-/g, '').slice(0, 8);
}

function normalizeManualRecipient(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/^whatsapp:/i, '');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return trimmed;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  return `+${digits}`;
}

/**
 * Plain message the owner copies/sends from their WhatsApp Business App when
 * Manual approval mode is active (no automatic WhatsApp API call is made).
 */
export function buildManualApprovalMessage(input: {
  approvalCode: string;
  title?: string | null;
  caption?: string | null;
  targetUrl?: string | null;
  platforms?: string[];
  mediaUrl?: string | null;
  expiresAt?: Date | string | null;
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
  lines.push(`Reply: APPROVE ${input.approvalCode} (publish) or REJECT ${input.approvalCode} (do not publish)`);
  if (input.expiresAt) {
    lines.push(
      `Valid until: ${new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(input.expiresAt))} IST`
    );
  }
  lines.push('', 'After sending this message, mark Approved or Rejected on the website Approvals page.');
  return lines.join('\n');
}

export function buildManualWhatsAppLink(whatsappTo: string, message: string): string {
  const digits = String(whatsappTo || '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Resolve the latest READY image/video attached to a content item to a public
 * http(s) URL that WhatsApp/Meta can fetch. Uploaded files are served from
 * /api/media/public/:id (bytes stored in Postgres), never local file paths.
 */
export async function resolveLatestMedia(
  contentItemId: string,
  contentVersionId?: string | null
): Promise<ResolvedMedia | null> {
  const candidates = await db.generatedMedia.findMany({
    where: {
      contentItemId,
      status: 'READY',
      mediaType: { in: ['IMAGE', 'VIDEO'] },
    },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });
  if (candidates.length === 0) return null;
  const preferred = contentVersionId
    ? candidates.find((m) => m.contentVersionId === contentVersionId)
    : undefined;
  const media = preferred || candidates[0];

  let url = '';
  try {
    url = (await getMediaPublicUrl(media)).trim();
  } catch (err: any) {
    logger.warn({ mediaId: media.id, error: err?.message }, 'Could not resolve public media URL');
    return null;
  }
  if (!/^https?:\/\//i.test(url)) return null;

  return {
    mediaId: media.id,
    url,
    type:
      media.mediaType === 'VIDEO' || isKnownVideoPageUrl(url) ? 'video' : 'image',
    contentVersionId: media.contentVersionId,
  };
}

export interface ApprovalSnapshotData {
  previewCaption: string | null;
  previewMediaUrl: string | null;
  previewMediaType: string | null;
  previewTargetUrl: string | null;
  previewPlatforms: string[];
}

/**
 * Snapshot exactly what the owner is being asked to approve. Stored on the
 * Approval row so later edits cannot silently change what gets published.
 */
export async function buildApprovalSnapshot(
  item: { id: string; title?: string | null; targetUrl?: string | null; targetPlatforms?: any },
  version: {
    id: string;
    caption?: string | null;
    hook?: string | null;
    script?: string | null;
    hashtags?: any;
  }
): Promise<ApprovalSnapshotData> {
  const media = await resolveLatestMedia(item.id, version.id);
  return {
    previewCaption: computeCurrentCaption(item, version),
    previewMediaUrl: media?.url ?? null,
    previewMediaType: media?.type ?? null,
    previewTargetUrl: item.targetUrl ?? null,
    previewPlatforms: normalizePlatforms(item.targetPlatforms),
  };
}

/**
 * Create a WhatsApp approval request for the latest version of a content item.
 * The Approval row snapshots caption/URL/media/platforms before send.
 */
export async function requestContentApproval(options: {
  contentItemId: string;
  whatsappTo?: string | null;
  actorUserId?: string | null;
  /**
   * Explicit owner/user action ("Send/Resend WhatsApp approval"): if an
   * unexpired PENDING approval already exists for the latest version, re-send
   * that same approval's WhatsApp message instead of throwing 409.
   * Cron/automatic callers keep the default false so they never spam resends.
   */
  resendPending?: boolean;
}): Promise<{
  approvalId: string;
  expiresAt: Date;
  sendResult: { messageSid: string | null; success: boolean; error?: string; mock?: boolean };
  mock: boolean;
  provider: string;
  /** True when the request was created for manual WhatsApp Business App delivery (no automatic API send). */
  manual: boolean;
  approvalCode: string;
  manualMessage?: string;
  whatsappUrl?: string;
  contentItemId: string;
  contentVersionId: string;
  resent?: boolean;
}> {
  const item = await db.contentItem.findUnique({
    where: { id: options.contentItemId },
    include: {
      versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
      approvals: { where: { decision: 'PENDING' }, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!item) throw new ApprovalFlowError(404, 'Content item not found');

  const latestVersion = item.versions[0];
  if (!latestVersion) {
    throw new ApprovalFlowError(
      400,
      'No message/version exists for this content item yet. Add the message text first.'
    );
  }

  const resolvedWhatsApp = await whatsAppService.getResolvedConfig();
  const to = String(
    options.whatsappTo || resolvedWhatsApp.ownerWhatsAppNumber || env.OWNER_WHATSAPP_NUMBER || ''
  ).trim();
  if (!to) {
    throw new ApprovalFlowError(
      400,
      'No WhatsApp number to send the approval request to. Save the owner WhatsApp number in Social → Setup & Keys → WhatsApp Approval Delivery or pass whatsapp_to.'
    );
  }

  const manualMode = resolvedWhatsApp.approvalMode === 'manual';
  const now = new Date();
  const matchingPending = item.approvals.find(
    (pending) => pending.contentVersionId === latestVersion.id && pending.expiresAt > now
  );

  for (const pending of item.approvals) {
    // A pending request for a newer/older version is obsolete once we send a
    // fresh request for the latest version. Handled after this loop.
    if (pending.contentVersionId !== latestVersion.id && pending.expiresAt > now) {
      await db.approval.update({
        where: { id: pending.id },
        data: { decision: 'EXPIRED' },
      });
    }
  }

  if (matchingPending) {
    if (!options.resendPending) {
      throw new ApprovalFlowError(409, 'A pending approval already exists for this content item', {
        approvalId: matchingPending.id,
        expiresAt: matchingPending.expiresAt,
        canResend: true,
      });
    }

    if (manualMode) {
      // Manual mode never calls the WhatsApp API. Re-open the same pending
      // request with the same approval code and a fresh copy/Open WhatsApp link.
      const approvalCode = approvalCodeFor(matchingPending.id);
      const manualTo = normalizeManualRecipient(matchingPending.whatsappTo || to);
      const platforms = Array.isArray(matchingPending.previewPlatforms)
        ? matchingPending.previewPlatforms.map(String)
        : normalizePlatforms(item.targetPlatforms);
      const manualMessage = buildManualApprovalMessage({
        approvalCode,
        title: item.title,
        caption: matchingPending.previewCaption ?? computeCurrentCaption(item, latestVersion),
        targetUrl: matchingPending.previewTargetUrl ?? item.targetUrl,
        platforms,
        mediaUrl: matchingPending.previewMediaUrl,
        expiresAt: matchingPending.expiresAt,
      });
      return {
        approvalId: matchingPending.id,
        expiresAt: matchingPending.expiresAt,
        sendResult: { messageSid: null, success: true },
        mock: false,
        provider: resolvedWhatsApp.provider,
        manual: true,
        approvalCode,
        manualMessage,
        whatsappUrl: buildManualWhatsAppLink(manualTo, manualMessage),
        contentItemId: item.id,
        contentVersionId: latestVersion.id,
        resent: true,
      };
    }

    // Re-send the same approval (same ID/code + snapshotted preview) so an
    // undelivered/failed WhatsApp request can be retried without creating a
    // duplicate PENDING approval that would block the item.
    const resend = await whatsAppService.resendApproval(matchingPending, {
      title: item.title,
      hashtags: Array.isArray(latestVersion.hashtags) ? latestVersion.hashtags.map(String) : [],
      scheduledFor: item.scheduledFor,
      whatsappTo: to,
    });

    if (!resend.sendResult.success) {
      // Keep the existing approval PENDING — the owner still needs to receive
      // it later; record why this resend attempt failed.
      await db.auditLog.create({
        data: {
          userId: options.actorUserId || undefined,
          action: 'whatsapp_approval_resend_failed',
          resourceType: 'approval',
          resourceId: matchingPending.id,
          details: {
            contentItemId: item.id,
            contentVersionId: latestVersion.id,
            error: resend.sendResult.error || 'Unknown WhatsApp send error',
          },
        },
      });
    } else {
      await db.contentItem.update({
        where: { id: item.id },
        data: {
          status: 'PENDING_APPROVAL',
          approvedVersionId: null,
          approvedAt: null,
          approvedBy: null,
          approvalExpiresAt: null,
          rejectionReason: null,
        },
      });
    }

    return {
      approvalId: matchingPending.id,
      expiresAt: matchingPending.expiresAt,
      sendResult: resend.sendResult,
      mock: resend.sendResult.mock === true || resend.mock,
      provider: resend.provider,
      manual: false,
      approvalCode: approvalCodeFor(matchingPending.id),
      contentItemId: item.id,
      contentVersionId: latestVersion.id,
      resent: true,
    };
  }

  const media = await resolveLatestMedia(item.id, latestVersion.id);
  const preview: WhatsAppPreview = {
    contentItemId: item.id,
    contentVersionId: latestVersion.id,
    title: item.title,
    caption: computeCurrentCaption(item, latestVersion),
    hashtags: Array.isArray(latestVersion.hashtags) ? latestVersion.hashtags.map(String) : [],
    targetPlatforms: normalizePlatforms(item.targetPlatforms),
    targetUrl: item.targetUrl || undefined,
    mediaUrl: media?.url,
    mediaType: media?.type,
    whatsappTo: to,
    scheduledFor: item.scheduledFor,
  };

  if (manualMode) {
    // Manual approval mode: create the exact same PENDING snapshot, but do NOT
    // call the WhatsApp API. The owner sends the copied message from their own
    // WhatsApp Business App and records Approved/Rejected on the website.
    const approvalId = randomUUID();
    const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS);
    const approvalCode = approvalCodeFor(approvalId);
    const manualTo = normalizeManualRecipient(to);
    const manualMessage = buildManualApprovalMessage({
      approvalCode,
      title: preview.title,
      caption: preview.caption,
      targetUrl: preview.targetUrl,
      platforms: preview.targetPlatforms,
      mediaUrl: preview.mediaUrl,
      expiresAt,
    });

    await db.approval.create({
      data: {
        id: approvalId,
        contentItemId: preview.contentItemId,
        contentVersionId: preview.contentVersionId,
        whatsappMessageSid: null,
        whatsappTo: manualTo,
        decision: 'PENDING',
        expiresAt,
        previewCaption: preview.caption,
        previewMediaUrl: preview.mediaUrl ?? null,
        previewMediaType: preview.mediaType ?? null,
        previewTargetUrl: preview.targetUrl ?? null,
        previewPlatforms: preview.targetPlatforms ?? [],
      },
    });

    await db.contentItem.update({
      where: { id: item.id },
      data: {
        status: 'PENDING_APPROVAL',
        approvedVersionId: null,
        approvedAt: null,
        approvedBy: null,
        approvalExpiresAt: null,
        rejectionReason: null,
      },
    });

    await db.auditLog.create({
      data: {
        userId: options.actorUserId || undefined,
        action: 'whatsapp_approval_manual_requested',
        resourceType: 'approval',
        resourceId: approvalId,
        details: {
          contentItemId: item.id,
          contentVersionId: latestVersion.id,
          manual: true,
          approvalCode,
          whatsappTo: manualTo,
          scheduledFor: preview.scheduledFor,
        },
      },
    });

    return {
      approvalId,
      expiresAt,
      sendResult: { messageSid: null, success: true },
      mock: false,
      provider: resolvedWhatsApp.provider,
      manual: true,
      approvalCode,
      manualMessage,
      whatsappUrl: buildManualWhatsAppLink(manualTo, manualMessage),
      contentItemId: item.id,
      contentVersionId: latestVersion.id,
    };
  }

  const result = await whatsAppService.sendForApproval(preview);

  if (!result.sendResult.success) {
    // The owner never received the request — never leave the item "pending".
    await db.approval.update({
      where: { id: result.approvalId },
      data: { decision: 'EXPIRED' },
    });
    await db.auditLog.create({
      data: {
        userId: options.actorUserId || undefined,
        action: 'whatsapp_approval_send_failed',
        resourceType: 'approval',
        resourceId: result.approvalId,
        details: {
          contentItemId: item.id,
          contentVersionId: latestVersion.id,
          error: result.sendResult.error || 'Unknown WhatsApp send error',
        },
      },
    });
    return {
      approvalId: result.approvalId,
      expiresAt: result.expiresAt,
      sendResult: result.sendResult,
      mock: result.sendResult.mock === true || result.mock,
      provider: result.provider,
      manual: false,
      approvalCode: approvalCodeFor(result.approvalId),
      contentItemId: item.id,
      contentVersionId: latestVersion.id,
    };
  }

  // The item is now awaiting the owner's decision. Clear any previous approval.
  await db.contentItem.update({
    where: { id: item.id },
    data: {
      status: 'PENDING_APPROVAL',
      approvedVersionId: null,
      approvedAt: null,
      approvedBy: null,
      approvalExpiresAt: null,
      rejectionReason: null,
    },
  });

  return {
    approvalId: result.approvalId,
    expiresAt: result.expiresAt,
    sendResult: result.sendResult,
    mock: result.sendResult.mock === true || result.mock,
    provider: result.provider,
    manual: false,
    approvalCode: approvalCodeFor(result.approvalId),
    contentItemId: item.id,
    contentVersionId: latestVersion.id,
  };
}

/**
 * Editing already-published (or archived) content must never silently change
 * what is live. Create a new DRAFT revision copied from the latest version,
 * clear approval state and expire pending requests. Returns the version that
 * subsequent edits / media should attach to (null when no version exists).
 */
export async function ensureDraftRevisionForEdit(
  contentItemId: string,
  actorUserId: string | null | undefined,
  reason: string
): Promise<{ createdRevision: boolean; versionId: string | null; versionNumber: number | null }> {
  const item = await db.contentItem.findUnique({
    where: { id: contentItemId },
    include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
  });
  if (!item) throw new ApprovalFlowError(404, 'Content item not found');
  const latest = item.versions[0] || null;
  const isLiveLike = item.status === 'PUBLISHED' || item.status === 'ARCHIVED';
  if (!isLiveLike) {
    return {
      createdRevision: false,
      versionId: latest?.id ?? null,
      versionNumber: latest?.versionNumber ?? null,
    };
  }

  let revisionId: string | null = latest?.id ?? null;
  let revisionNumber: number | null = latest?.versionNumber ?? null;
  if (latest) {
    const created = await db.contentVersion.create({
      data: {
        contentItemId,
        versionNumber: latest.versionNumber + 1,
        hook: latest.hook,
        script: latest.script,
        imagePrompt: latest.imagePrompt,
        caption: latest.caption,
        hashtags: latest.hashtags ?? undefined,
        youtubeTitle: latest.youtubeTitle,
        youtubeDescription: latest.youtubeDescription,
        facebookCaption: latest.facebookCaption,
        instagramCaption: latest.instagramCaption,
        linkedinPost: latest.linkedinPost,
        cta: latest.cta,
        platformMetadata: latest.platformMetadata ?? undefined,
        createdBy: actorUserId || latest.createdBy,
      },
    });
    revisionId = created.id;
    revisionNumber = created.versionNumber;
  }

  await db.approval.updateMany({
    where: { contentItemId, decision: 'PENDING' },
    data: { decision: 'EXPIRED' },
  });
  await db.contentItem.update({
    where: { id: contentItemId },
    data: {
      status: 'DRAFT',
      approvedVersionId: null,
      approvedAt: null,
      approvedBy: null,
      approvalExpiresAt: null,
      rejectionReason: null,
      ...(item.scheduledFor && item.scheduledFor.getTime() <= Date.now()
        ? { scheduledFor: null }
        : {}),
    },
  });
  await db.auditLog.create({
    data: {
      userId: actorUserId || undefined,
      action: 'content_revision_created',
      resourceType: 'content_item',
      resourceId: contentItemId,
      details: {
        reason,
        fromVersion: latest?.versionNumber ?? null,
        toVersion: revisionNumber,
        previousStatus: item.status,
      },
    },
  });
  return { createdRevision: true, versionId: revisionId, versionNumber: revisionNumber };
}

/**
 * Invalidate any approval state because the content/media/URL/schedule changed.
 * Pending requests are expired so they can never be approved later.
 */
export async function invalidateContentApproval(
  contentItemId: string,
  reason: string,
  actorUserId?: string | null
): Promise<{ invalidated: boolean; expiredPending: number }> {
  const [expired, item] = await Promise.all([
    db.approval.updateMany({
      where: { contentItemId, decision: 'PENDING' },
      data: { decision: 'EXPIRED' },
    }),
    db.contentItem.findUnique({ where: { id: contentItemId } }),
  ]);
  if (!item) return { invalidated: false, expiredPending: expired.count };

  const hasApprovalState =
    !!item.approvedVersionId ||
    !!item.approvedAt ||
    !!item.approvedBy ||
    !!item.approvalExpiresAt ||
    item.status === 'APPROVED' ||
    item.status === 'PENDING_APPROVAL' ||
    item.status === 'FAILED';
  if (expired.count === 0 && !hasApprovalState) {
    return { invalidated: false, expiredPending: 0 };
  }

  const resetStatus =
    item.status === 'APPROVED' ||
    item.status === 'PENDING_APPROVAL' ||
    item.status === 'MODIFICATION_REQUESTED' ||
    item.status === 'REJECTED' ||
    item.status === 'FAILED';

  await db.contentItem.update({
    where: { id: contentItemId },
    data: {
      ...(resetStatus ? { status: 'DRAFT' as const } : {}),
      approvedVersionId: null,
      approvedAt: null,
      approvedBy: null,
      approvalExpiresAt: null,
      rejectionReason: null,
    },
  });

  await db.auditLog.create({
    data: {
      userId: actorUserId || undefined,
      action: 'approval_invalidated',
      resourceType: 'content_item',
      resourceId: contentItemId,
      details: { reason, expiredPending: expired.count },
    },
  });

  return { invalidated: true, expiredPending: expired.count };
}

export interface PublishableItemShape {
  id: string;
  title: string;
  status: string;
  targetUrl?: string | null;
  targetPlatforms?: any;
  approvedVersionId?: string | null;
  approvalExpiresAt?: Date | string | null;
  scheduledFor?: Date | string | null;
}

export interface PublishableVersionShape {
  id: string;
  caption?: string | null;
  hook?: string | null;
  script?: string | null;
  hashtags?: any;
}

export interface ApprovalValidationResult {
  valid: boolean;
  approvalId: string | null;
  reason: string | null;
  media: ResolvedMedia | null;
}

/**
 * The single source of truth for "may this content version be published?".
 * Used by the publishing service AND the scheduled-posts cron so both enforce:
 * - item status APPROVED and approvedVersionId matches the version being published
 * - a real APPROVED Approval row exists, not expired
 * - the current caption, target URL, platforms and media match the snapshot the
 *   owner actually saw on WhatsApp
 */
export async function validateApprovalForPublish(params: {
  item: PublishableItemShape;
  version: PublishableVersionShape;
  platform?: string | null;
  now?: Date;
}): Promise<ApprovalValidationResult> {
  const { item, version } = params;
  const now = params.now ?? new Date();
  const invalid = (reason: string, media: ResolvedMedia | null = null): ApprovalValidationResult => ({
    valid: false,
    approvalId: null,
    reason,
    media,
  });

  if (String(item.status).toUpperCase() !== 'APPROVED') {
    return invalid(`Content not approved. Status: ${item.status}`);
  }
  if (!item.approvedVersionId || item.approvedVersionId !== version.id) {
    return invalid(
      'The approved version does not match the version to publish. Send a fresh WhatsApp approval request.'
    );
  }
  if (!item.approvalExpiresAt || new Date(item.approvalExpiresAt).getTime() <= now.getTime()) {
    return invalid('Approval has expired. Send a fresh WhatsApp approval request.');
  }

  const approval = await db.approval.findFirst({
    where: {
      contentItemId: item.id,
      contentVersionId: version.id,
      decision: 'APPROVED',
    },
    orderBy: [{ decidedAt: 'desc' }, { createdAt: 'desc' }],
  });
  if (!approval) {
    return invalid('No owner-approved WhatsApp approval found for this content version.');
  }
  if (!approval.decidedAt) {
    return invalid('Approval has no decision timestamp. Send a fresh WhatsApp approval request.');
  }
  if (new Date(approval.expiresAt).getTime() <= now.getTime()) {
    return invalid('Owner approval has expired. Send a fresh WhatsApp approval request.');
  }
  if (approval.previewCaption === null || approval.previewCaption === undefined) {
    return invalid(
      'This approval has no preview snapshot. Send a fresh WhatsApp approval request so the owner can review the current content.'
    );
  }

  const currentCaption = computeCurrentCaption(item, version);
  if (String(approval.previewCaption) !== currentCaption) {
    return invalid('Message/caption changed after owner approval. Send a fresh WhatsApp approval request.');
  }

  const approvalUrl = approval.previewTargetUrl || null;
  const currentUrl = item.targetUrl || null;
  if (approvalUrl !== currentUrl) {
    return invalid('Target URL changed after owner approval. Send a fresh WhatsApp approval request.');
  }

  const currentPlatforms = normalizePlatforms(item.targetPlatforms);
  const approvedPlatforms = normalizePlatforms(approval.previewPlatforms);
  if (approvedPlatforms.length === 0 || !sameStringSet(approvedPlatforms, currentPlatforms)) {
    return invalid('Target platforms changed after owner approval. Send a fresh WhatsApp approval request.');
  }
  if (params.platform) {
    const platform = String(params.platform).toLowerCase();
    if (!approvedPlatforms.includes(platform)) {
      return invalid(`This content was not approved for ${platform}.`);
    }
  }

  const media = await resolveLatestMedia(item.id, version.id);
  const approvalMediaUrl = approval.previewMediaUrl || null;
  const approvalMediaType = approval.previewMediaType || null;
  if ((media?.url ?? null) !== approvalMediaUrl || (media?.type ?? null) !== approvalMediaType) {
    return invalid(
      'Image/video changed after owner approval. Send a fresh WhatsApp approval request.'
    );
  }

  return { valid: true, approvalId: approval.id, reason: null, media };
}
