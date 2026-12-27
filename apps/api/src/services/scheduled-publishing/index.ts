/**
 * Scheduled publishing runner (called by GET/POST /api/cron/scheduled-posts).
 *
 * Safety model:
 * 1. Expire stale PENDING WhatsApp approvals (they can never be approved later).
 * 2. For scheduled DRAFT items coming due within SCHEDULED_APPROVAL_LEAD_HOURS,
 *    send a fresh WhatsApp approval request (message + URL + media snapshot).
 * 3. Only for items that are APPROVED, due, and still pass the full approval
 *    check (approvedVersionId + unexpired APPROVED Approval row + snapshot match
 *    for caption/URL/media/platforms) publish to each targeted platform through
 *    an active connected account.
 *
 * Rejected / modification-requested / expired / unapproved / edited content is
 * never published. Each platform is published at most once per version; failed
 * platforms are retried on the next run (up to MAX_ATTEMPTS_PER_PLATFORM).
 */
import { db } from '../../lib/db';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import { whatsAppService } from '../whatsapp';
import { readWhatsAppApprovalMode } from '../integrations';
import {
  ApprovalFlowError,
  invalidateContentApproval,
  requestContentApproval,
  socialPlatformsOf,
  validateApprovalForPublish,
  type SocialPlatformName,
} from '../content-approval';
import { socialPublishingService } from '../social-publishing';

const HOUR_MS = 60 * 60 * 1000;
/** A scheduled DRAFT older than this is not auto-sent for approval (stale). */
const MAX_LATE_FOR_APPROVAL_MS = 48 * HOUR_MS;
const MAX_ATTEMPTS_PER_PLATFORM = 3;

export interface CronRunOptions {
  now?: Date;
  leadHours?: number;
}

export interface CronApprovalRequestResult {
  contentItemId: string;
  title: string;
  scheduledFor: string | null;
  approvalRequested: boolean;
  approvalId?: string | null;
  expiresAt?: string;
  mock?: boolean;
  provider?: string;
  skipped?: string;
  error?: string;
}

export interface CronPublishResult {
  contentItemId: string;
  title: string;
  versionId: string;
  platform: SocialPlatformName;
  accountId?: string;
  success: boolean;
  externalPostId?: string;
  skipped?: string;
  error?: string;
}

export interface CronRunSummary {
  ranAt: string;
  leadHours: number;
  expiredPendingApprovals: number;
  approvalRequests: CronApprovalRequestResult[];
  published: CronPublishResult[];
  skipped: Array<{ contentItemId: string; title: string; reason: string }>;
}

let isRunning = false;
/**
 * Cross-instance run lock.
 *
 * Prod runs through Supabase's transaction pooler with connection_limit=1, so
 * holding a Prisma interactive transaction (with an advisory lock) across the
 * whole run starves the pool and deadlocks runInternal's own db.* queries.
 * Instead we claim a dedicated coordination row in the existing audit_logs
 * table with a fixed primary key: the primary key makes the claim atomic
 * across all instances, it holds no database connection, and works through
 * transaction poolers. The row is deleted when the run ends; if an instance
 * dies mid-run the lease expires and the next run takes over.
 */
const PUBLISH_RUN_LOCK_ID = '6f2f5f0e-6a49-4b0a-9d5c-7c1f6e2a9b01';
const PUBLISH_RUN_LEASE_MS = 5 * 60 * 1000;

async function acquirePublishRunLease(now: Date): Promise<boolean> {
  const expiredBefore = new Date(now.getTime() - PUBLISH_RUN_LEASE_MS);
  await db.auditLog.deleteMany({
    where: {
      id: PUBLISH_RUN_LOCK_ID,
      action: 'scheduled_publish_lock',
      createdAt: { lt: expiredBefore },
    },
  });
  try {
    await db.auditLog.create({
      data: {
        id: PUBLISH_RUN_LOCK_ID,
        action: 'scheduled_publish_lock',
        resourceType: 'scheduled_publish_run',
        resourceId: PUBLISH_RUN_LOCK_ID,
        details: {
          acquiredAt: now.toISOString(),
          leaseUntil: new Date(now.getTime() + PUBLISH_RUN_LEASE_MS).toISOString(),
        },
      },
    });
    return true;
  } catch (err: any) {
    // P2002 = unique constraint (another instance already holds the lease).
    if (err?.code === 'P2002') return false;
    throw err;
  }
}

async function releasePublishRunLease(): Promise<void> {
  try {
    await db.auditLog.deleteMany({
      where: { id: PUBLISH_RUN_LOCK_ID, action: 'scheduled_publish_lock' },
    });
  } catch (err: any) {
    logger.warn({ error: err?.message }, 'Could not release scheduled publishing run lease');
  }
}

export async function runScheduledPublishing(options: CronRunOptions = {}): Promise<CronRunSummary> {
  if (isRunning) {
    throw new ApprovalFlowError(409, 'Scheduled publishing run is already in progress');
  }
  isRunning = true;
  let leaseHeld = false;
  try {
    leaseHeld = await acquirePublishRunLease(new Date());
    if (!leaseHeld) {
      throw new ApprovalFlowError(409, 'Scheduled publishing run is already in progress');
    }
    return await runInternal(options);
  } finally {
    if (leaseHeld) await releasePublishRunLease();
    isRunning = false;
  }
}

async function runInternal(options: CronRunOptions): Promise<CronRunSummary> {
  const now = options.now ?? new Date();
  const leadHours = Number.isFinite(options.leadHours)
    ? Number(options.leadHours)
    : env.SCHEDULED_APPROVAL_LEAD_HOURS;

  const summary: CronRunSummary = {
    ranAt: now.toISOString(),
    leadHours,
    expiredPendingApprovals: 0,
    approvalRequests: [],
    published: [],
    skipped: [],
  };

  // 1) Expire unanswered / stale PENDING approvals.
  try {
    summary.expiredPendingApprovals = await whatsAppService.expireStaleApprovals();
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Cron: expireStaleApprovals failed');
  }

  // 2) Auto-request WhatsApp approval for scheduled drafts coming due.
  // In Manual WhatsApp approval mode NO automatic request is created or sent:
  // the owner requests approval from the content item and decides on the website.
  let approvalMode: 'auto' | 'manual' = 'manual';
  try {
    approvalMode = await readWhatsAppApprovalMode();
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Cron: could not read WhatsApp approval mode; skipping auto approval requests');
    approvalMode = 'manual';
  }
  const leadMs = Math.max(1, leadHours) * HOUR_MS;
  const dueForApproval = await db.contentItem.findMany({
    where: {
      status: 'DRAFT',
      scheduledFor: {
        not: null,
        lte: new Date(now.getTime() + leadMs),
        gte: new Date(now.getTime() - MAX_LATE_FOR_APPROVAL_MS),
      },
    },
    include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    orderBy: { scheduledFor: 'asc' },
    take: 25,
  });

  for (const item of dueForApproval) {
    const base: CronApprovalRequestResult = {
      contentItemId: item.id,
      title: item.title,
      scheduledFor: item.scheduledFor ? item.scheduledFor.toISOString() : null,
      approvalRequested: false,
    };

    if (!item.versions[0]) {
      summary.approvalRequests.push({
        ...base,
        skipped: 'No message/version exists for this content item yet.',
      });
      continue;
    }

    if (approvalMode === 'manual') {
      summary.approvalRequests.push({
        ...base,
        skipped:
          'Manual WhatsApp approval mode is active — no automatic approval request was sent. Request approval manually from the content item.',
      });
      continue;
    }

    try {
      const result = await requestContentApproval({
        contentItemId: item.id,
        actorUserId: null,
      });
      summary.approvalRequests.push({
        ...base,
        approvalRequested: result.sendResult.success,
        approvalId: result.approvalId,
        expiresAt: result.expiresAt.toISOString(),
        mock: result.mock,
        provider: result.provider,
        ...(result.sendResult.success
          ? {}
          : { error: result.sendResult.error || 'WhatsApp send failed' }),
      });
    } catch (err: any) {
      if (err instanceof ApprovalFlowError && err.statusCode === 409) {
        summary.approvalRequests.push({ ...base, skipped: err.message });
      } else {
        summary.approvalRequests.push({
          ...base,
          error: err?.message || 'Failed to request approval',
        });
      }
    }
  }

  // 3) Publish scheduled items that are APPROVED and due — only with valid approval.
  const dueApproved = await db.contentItem.findMany({
    where: {
      status: 'APPROVED',
      scheduledFor: { not: null, lte: now },
    },
    include: { versions: { orderBy: { versionNumber: 'desc' } } },
    orderBy: { scheduledFor: 'asc' },
    take: 25,
  });

  for (const item of dueApproved) {
    const targetSocial = socialPlatformsOf(item.targetPlatforms);
    if (targetSocial.length === 0) {
      summary.skipped.push({
        contentItemId: item.id,
        title: item.title,
        reason: 'No connected social platform in target platforms',
      });
      continue;
    }

    const version =
      item.versions.find((v) => v.id === item.approvedVersionId) || item.versions[0];
    if (!version) {
      summary.skipped.push({
        contentItemId: item.id,
        title: item.title,
        reason: 'No version found',
      });
      continue;
    }

    // Re-validate approval right before publishing (covers expiry + snapshot edits).
    const check = await validateApprovalForPublish({ item, version, now });
    if (!check.valid) {
      const reason = check.reason || 'Owner approval is missing or invalid';
      await invalidateContentApproval(item.id, `scheduled publish blocked: ${reason}`, null);
      await db.auditLog.create({
        data: {
          action: 'scheduled_publish_blocked',
          resourceType: 'content_item',
          resourceId: item.id,
          details: { reason, contentVersionId: version.id, scheduledFor: item.scheduledFor },
        },
      });
      summary.skipped.push({ contentItemId: item.id, title: item.title, reason });
      continue;
    }

    let approvalInvalidated = false;

    for (const platform of targetSocial) {
      const base: CronPublishResult = {
        contentItemId: item.id,
        title: item.title,
        versionId: version.id,
        platform,
        success: false,
      };

      // Idempotency: already published this exact version to this platform.
      const alreadyPublished = await db.publishedContent.findFirst({
        where: {
          contentItemId: item.id,
          contentVersionId: version.id,
          platform,
          status: 'PUBLISHED',
        },
        select: { id: true },
      });
      if (alreadyPublished) {
        summary.published.push({ ...base, success: true, skipped: 'Already published' });
        continue;
      }

      const priorFailures = await db.publishedContent.count({
        where: {
          contentItemId: item.id,
          contentVersionId: version.id,
          platform,
          status: 'FAILED',
          ...(check.approvalId ? { approvalId: check.approvalId } : {}),
        },
      });
      if (priorFailures >= MAX_ATTEMPTS_PER_PLATFORM) {
        summary.skipped.push({
          contentItemId: item.id,
          title: item.title,
          reason: `${platform}: reached ${MAX_ATTEMPTS_PER_PLATFORM} failed attempts; fix the issue and publish manually.`,
        });
        continue;
      }

      const account = await findPublishAccount(item.createdBy, platform);
      if (!account) {
        summary.skipped.push({
          contentItemId: item.id,
          title: item.title,
          reason: `${platform}: no active connected account`,
        });
        continue;
      }

      try {
        const result = await socialPublishingService.publish({
          contentItemId: item.id,
          contentVersionId: version.id,
          platform,
          socialAccountId: account.id,
          scheduledFor: item.scheduledFor ?? undefined,
        });

        if (result.success) {
          summary.published.push({
            ...base,
            accountId: account.id,
            success: true,
            externalPostId: result.externalPostId,
          });
        } else {
          summary.published.push({
            ...base,
            accountId: account.id,
            success: false,
            error: result.error || 'Publish failed',
          });
        }
      } catch (err: any) {
        const statusCode = typeof err?.statusCode === 'number' ? err.statusCode : 500;
        if (statusCode === 409) {
          // Approval became invalid between validation and publish (e.g. expiry).
          if (!approvalInvalidated) {
            await invalidateContentApproval(
              item.id,
              `scheduled publish blocked: ${err?.message || 'approval invalid'}`,
              null
            );
            approvalInvalidated = true;
          }
          summary.skipped.push({
            contentItemId: item.id,
            title: item.title,
            reason: err?.message || 'Approval invalid at publish time',
          });
          break;
        }
        summary.published.push({
          ...base,
          accountId: account.id,
          success: false,
          error: err?.message || 'Publish failed',
        });
      }
    }
  }

  logger.info(
    {
      ranAt: summary.ranAt,
      expiredPendingApprovals: summary.expiredPendingApprovals,
      approvalRequests: summary.approvalRequests.length,
      published: summary.published.filter((p) => p.success && !p.skipped).length,
      failed: summary.published.filter((p) => !p.success).length,
      skipped: summary.skipped.length,
    },
    'Scheduled publishing cron run finished'
  );

  return summary;
}

/**
 * Pick an active connected account for a platform. Prefer the content creator's
 * own account; fall back to an active owner account.
 */
async function findPublishAccount(
  createdBy: string | null | undefined,
  platform: SocialPlatformName
) {
  if (createdBy) {
    const own = await db.socialAccount.findFirst({
      where: { userId: createdBy, platform, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (own) return own;
  }
  return db.socialAccount.findFirst({
    where: {
      platform,
      isActive: true,
      user: { role: 'OWNER', isActive: true, deletedAt: null },
    },
    orderBy: { updatedAt: 'desc' },
  });
}
