/**
 * Scheduled publishing runner (called by GET/POST /api/cron/scheduled-posts).
 *
 * Scheduled content publishes AUTOMATICALLY when it is due — there is no
 * approval step. On every run, due DRAFT (and legacy APPROVED) items are
 * published to each targeted social platform through the content creator's
 * OWN active connected account, using the latest content version.
 *
 * Each platform is published at most once per version; failed platforms are
 * retried on the next run (up to MAX_ATTEMPTS_PER_PLATFORM). Legacy PENDING
 * approval rows are still expired for hygiene.
 */
import { db } from '../../lib/db';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import { whatsAppService } from '../whatsapp';
import { ApprovalFlowError, socialPlatformsOf, type SocialPlatformName } from '../content-approval';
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

  // Legacy approval rows are still expired for hygiene; no approval requests
  // are sent anymore because scheduled content publishes automatically.
  try {
    summary.expiredPendingApprovals = await whatsAppService.expireStaleApprovals();
  } catch (err: any) {
    logger.error({ error: err?.message }, 'Cron: expireStaleApprovals failed');
  }

  // Publish every due scheduled item (DRAFT + legacy APPROVED) directly.
  // No approval is requested or required at publish time.
  const dueItems = await db.contentItem.findMany({
    where: {
      status: { in: ['DRAFT', 'APPROVED'] },
      scheduledFor: { not: null, lte: now },
    },
    include: { versions: { orderBy: { versionNumber: 'desc' } } },
    orderBy: { scheduledFor: 'asc' },
    take: 25,
  });

  for (const item of dueItems) {
    const targetSocial = socialPlatformsOf(item.targetPlatforms);
    if (targetSocial.length === 0) {
      summary.skipped.push({
        contentItemId: item.id,
        title: item.title,
        reason: 'No connected social platform in target platforms',
      });
      continue;
    }

    // Always publish the latest version (legacy approvedVersionId is ignored).
    const version = item.versions[0];
    if (!version) {
      summary.skipped.push({
        contentItemId: item.id,
        title: item.title,
        reason: 'No version found',
      });
      continue;
    }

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

      // Attempt limit: count failed direct attempts for this exact version.
      const priorFailures = await db.publishedContent.count({
        where: {
          contentItemId: item.id,
          contentVersionId: version.id,
          platform,
          status: 'FAILED',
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

      // Only the creator's OWN active connected account is ever used.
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
          skipApproval: true,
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
 * Pick the content creator's OWN active connected account for a platform.
 * Never falls back to another user's (e.g. owner's) account.
 */
async function findPublishAccount(
  createdBy: string | null | undefined,
  platform: SocialPlatformName
) {
  if (!createdBy) return null;
  return db.socialAccount.findFirst({
    where: { userId: createdBy, platform, isActive: true },
    orderBy: { updatedAt: 'desc' },
  });
}
