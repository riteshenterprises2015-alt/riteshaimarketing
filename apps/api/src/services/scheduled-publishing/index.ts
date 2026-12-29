/**
 * Scheduled publishing runner (called by GET/POST /api/cron/scheduled-posts,
 * POST /api/content/run-due and opportunistically by the public storefront).
 *
 * Scheduled content publishes AUTOMATICALLY when it is due — there is no
 * approval step. On every run, due DRAFT (and legacy APPROVED) items are
 * published to each targeted social platform through the content creator's
 * OWN active connected account, using the latest content version.
 *
 * Each platform is published at most once per version; failed platforms are
 * retried on the next run (up to MAX_ATTEMPTS_PER_PLATFORM). Legacy PENDING
 * approval rows are still expired for hygiene.
 *
 * Every run updates one persistent heartbeat row (action
 * `scheduled_publish_heartbeat`, fixed id) so the admin dashboard can show
 * when auto-publishing last ran, what it did and any honest error. Runs that
 * actually published, failed, repaired a version or errored also append a
 * bounded history row (`scheduled_publish_run`).
 */
import { randomUUID } from 'crypto';
import { db } from '../../lib/db';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import { whatsAppService } from '../whatsapp';
import { ApprovalFlowError, socialPlatformsOf, type SocialPlatformName } from '../content-approval';
import { socialPublishingService } from '../social-publishing';
import {
  SCHEDULED_PUBLISH_HEARTBEAT_ACTION,
  SCHEDULED_PUBLISH_HEARTBEAT_ID,
  SCHEDULED_PUBLISH_MAX_ATTEMPTS,
  SCHEDULED_PUBLISH_RUN_ACTION,
} from '../../lib/scheduled-publish-constants';

const HOUR_MS = 60 * 60 * 1000;
/** A scheduled DRAFT older than this is not auto-sent for approval (stale). */
const MAX_LATE_FOR_APPROVAL_MS = 48 * HOUR_MS;
const MAX_ATTEMPTS_PER_PLATFORM = SCHEDULED_PUBLISH_MAX_ATTEMPTS;

/** How long a heartbeat suppresses another opportunistic run. */
const OPPORTUNISTIC_THROTTLE_MS = 20 * 1000;
const HISTORY_RETENTION_MS = 14 * 24 * HOUR_MS;

export type PublishTrigger = 'cron' | 'app' | 'storefront' | 'manual';

export interface CronRunOptions {
  now?: Date;
  leadHours?: number;
  trigger?: PublishTrigger;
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
  trigger: PublishTrigger;
  durationMs: number;
  leadHours: number;
  /** Number of due scheduled items considered in this run. */
  due: number;
  /** Versions auto-created for legacy media-only scheduled posts. */
  repairedVersions: number;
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

/** Compact, serializable snapshot stored in the heartbeat / history audit rows. */
function buildRunDetails(summary: CronRunSummary, error: string | null) {
  const finishedAt = new Date().toISOString();
  const published = summary.published.slice(0, 12).map((p) => ({
    contentItemId: p.contentItemId,
    title: p.title,
    platform: p.platform,
    success: p.success,
    skipped: p.skipped ?? null,
    error: p.error ?? null,
    externalPostId: p.externalPostId ?? null,
  }));
  const skipped = summary.skipped.slice(0, 12).map((s) => ({
    contentItemId: s.contentItemId,
    title: s.title,
    reason: s.reason,
  }));
  return {
    ranAt: summary.ranAt,
    finishedAt,
    trigger: summary.trigger,
    durationMs: summary.durationMs,
    due: summary.due,
    repairedVersions: summary.repairedVersions,
    expiredPendingApprovals: summary.expiredPendingApprovals,
    counts: {
      published: summary.published.filter((p) => p.success && !p.skipped).length,
      failed: summary.published.filter((p) => !p.success).length,
      alreadyPublished: summary.published.filter((p) => p.success && !!p.skipped).length,
      skipped: summary.skipped.length,
    },
    published,
    skipped,
    error,
  };
}

/** Persist the latest run heartbeat (single row) + a short history row when work happened. */
async function persistRunHeartbeat(summary: CronRunSummary, error: string | null): Promise<void> {
  const details = buildRunDetails(summary, error);
  const finishedAt = new Date(details.finishedAt);
  try {
    await db.auditLog.upsert({
      where: { id: SCHEDULED_PUBLISH_HEARTBEAT_ID },
      create: {
        id: SCHEDULED_PUBLISH_HEARTBEAT_ID,
        action: SCHEDULED_PUBLISH_HEARTBEAT_ACTION,
        resourceType: 'scheduled_publish_run',
        resourceId: SCHEDULED_PUBLISH_HEARTBEAT_ID,
        details,
        createdAt: finishedAt,
      },
      update: {
        action: SCHEDULED_PUBLISH_HEARTBEAT_ACTION,
        details,
        createdAt: finishedAt,
      },
    });
    // History only records runs that actually did something (published, failed,
    // repaired a missing version) or errored. A due item that is permanently
    // blocked/stopped would otherwise append a row on every poll; the latest
    // counts for those runs are still visible in the heartbeat above.
    const didWork =
      !!error ||
      details.counts.published > 0 ||
      details.counts.failed > 0 ||
      summary.repairedVersions > 0;
    if (didWork) {
      await db.auditLog.create({
        data: {
          action: SCHEDULED_PUBLISH_RUN_ACTION,
          resourceType: 'scheduled_publish_run',
          resourceId: randomUUID(),
          details,
          createdAt: finishedAt,
        },
      });
      // Keep history bounded (best-effort; never fails the run).
      await db.auditLog
        .deleteMany({
          where: {
            action: SCHEDULED_PUBLISH_RUN_ACTION,
            createdAt: { lt: new Date(Date.now() - HISTORY_RETENTION_MS) },
          },
        })
        .catch(() => undefined);
    }
  } catch (err: any) {
    logger.warn({ error: err?.message }, 'Could not persist scheduled publishing heartbeat');
  }
}

export async function runScheduledPublishing(options: CronRunOptions = {}): Promise<CronRunSummary> {
  if (isRunning) {
    throw new ApprovalFlowError(409, 'Scheduled publishing run is already in progress');
  }
  isRunning = true;
  let leaseHeld = false;
  const startedAt = Date.now();
  const trigger: PublishTrigger = options.trigger ?? 'manual';
  try {
    leaseHeld = await acquirePublishRunLease(options.now ?? new Date());
    if (!leaseHeld) {
      throw new ApprovalFlowError(409, 'Scheduled publishing run is already in progress');
    }
    try {
      const summary = await runInternal(options);
      summary.trigger = trigger;
      summary.durationMs = Date.now() - startedAt;
      await persistRunHeartbeat(summary, null);
      return summary;
    } catch (err: any) {
      const now = options.now ?? new Date();
      const failed: CronRunSummary = {
        ranAt: now.toISOString(),
        trigger,
        durationMs: Date.now() - startedAt,
        leadHours: Number.isFinite(options.leadHours)
          ? Number(options.leadHours)
          : env.SCHEDULED_APPROVAL_LEAD_HOURS,
        due: 0,
        repairedVersions: 0,
        expiredPendingApprovals: 0,
        approvalRequests: [],
        published: [],
        skipped: [],
      };
      await persistRunHeartbeat(failed, err?.message || 'Scheduled publishing run failed');
      throw err;
    }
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
    trigger: options.trigger ?? 'manual',
    durationMs: 0,
    leadHours,
    due: 0,
    repairedVersions: 0,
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
  summary.due = dueItems.length;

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
    let version: any = item.versions[0];
    if (!version) {
      // Legacy media-only posts could be created without any ContentVersion.
      // If there is real media or a target link, create a single empty-caption
      // version so the scheduled post can still publish automatically.
      const readyMedia = await db.generatedMedia.count({
        where: {
          contentItemId: item.id,
          status: 'READY',
          mediaType: { in: ['IMAGE', 'VIDEO'] },
        },
      });
      if (readyMedia > 0 || item.targetUrl) {
        try {
          version = await db.contentVersion.create({
            data: {
              contentItemId: item.id,
              versionNumber: 1,
              createdBy: item.createdBy ?? undefined,
            },
          });
          summary.repairedVersions += 1;
          await db.auditLog
            .create({
              data: {
                userId: item.createdBy ?? undefined,
                action: 'content_version_autocreated',
                resourceType: 'content_item',
                resourceId: item.id,
                details: {
                  reason:
                    'Scheduled post had no content version; created an empty-caption version from its attached media/link.',
                  versionId: version.id,
                },
              },
            })
            .catch(() => undefined);
        } catch (err: any) {
          // Another run may have created v1 concurrently (unique constraint).
          version = await db.contentVersion.findFirst({
            where: { contentItemId: item.id },
            orderBy: { versionNumber: 'desc' },
          });
        }
      }
    }
    if (!version) {
      summary.skipped.push({
        contentItemId: item.id,
        title: item.title,
        reason: 'No version found and no media or link to publish',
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
      trigger: summary.trigger,
      due: summary.due,
      repairedVersions: summary.repairedVersions,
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
 * Opportunistic trigger for public/unauthenticated traffic: only runs the
 * runner when the heartbeat is stale (20s) AND at least one scheduled post is
 * actually due. Idempotent and safe to call from storefront requests.
 */
export async function runDueIfNeeded(
  trigger: PublishTrigger = 'storefront'
): Promise<{ ran: boolean; due?: number; published?: number; error?: string }> {
  try {
    const heartbeat = await db.auditLog.findUnique({
      where: { id: SCHEDULED_PUBLISH_HEARTBEAT_ID },
      select: { details: true },
    });
    const details = (heartbeat?.details || null) as Record<string, any> | null;
    const lastAt = details?.finishedAt || details?.ranAt;
    if (lastAt && Date.now() - new Date(lastAt).getTime() < OPPORTUNISTIC_THROTTLE_MS) {
      return { ran: false };
    }
    const now = new Date();
    const due = await db.contentItem.findFirst({
      where: {
        status: { in: ['DRAFT', 'APPROVED'] },
        scheduledFor: { not: null, lte: now },
      },
      orderBy: { scheduledFor: 'asc' },
      select: { id: true },
    });
    if (!due) return { ran: false, due: 0 };
    const summary = await runScheduledPublishing({ now, trigger });
    return {
      ran: true,
      due: summary.due,
      published: summary.published.filter((p) => p.success && !p.skipped).length,
    };
  } catch (err: any) {
    if (err instanceof ApprovalFlowError && err.statusCode === 409) return { ran: false };
    logger.warn({ error: err?.message }, 'Opportunistic scheduled publishing run failed');
    return { ran: false, error: err?.message || 'Run failed' };
  }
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
