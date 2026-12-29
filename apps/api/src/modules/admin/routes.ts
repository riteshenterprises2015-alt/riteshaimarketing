import { Router } from 'express';
import { db } from '../../lib/db';
import { logger } from '../../lib/logger';
import { authenticate, authorize, type AuthenticatedRequest } from '../../middleware/auth';
import { isKnownVideoPageUrl } from '../../lib/video-url';
import { resolvePublicSlug, serializeBusinessProfile } from '../../services/business-profile';
import { orderStatusLabel, parsePriceValue } from '../../services/orders';
import {
  SCHEDULED_PUBLISH_HEARTBEAT_ID,
  SCHEDULED_PUBLISH_MAX_ATTEMPTS,
  SCHEDULED_PUBLISH_RUN_ACTION,
} from '../../lib/scheduled-publish-constants';

const router = Router();

// Login records and the owner dashboard are visible to owners/admins only
// (never passwords or tokens).
router.use(authenticate, authorize('OWNER', 'ADMIN'));

const LOGIN_ACTION = 'user_login';
const LOGIN_CLEARED_ACTION = 'login_records_cleared';
const IST_OFFSET_MS = 330 * 60 * 1000;
const HEARTBEAT_STALE_MS = 15 * 60 * 1000;

const SOCIAL_PLATFORMS = ['facebook', 'instagram', 'youtube', 'linkedin'];
const PLATFORM_LABELS: Record<string, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
};
const ORDER_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'SALE'] as const;

function startOfIndiaDay(now = new Date()): Date {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  istNow.setUTCHours(0, 0, 0, 0);
  return new Date(istNow.getTime() - IST_OFFSET_MS);
}

function parsePositiveInt(value: unknown, fallback: number, max: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const d = new Date(value as any);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function cleanError(value: unknown, max = 400): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizePlatforms(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(value.map((v) => String(v || '').trim().toLowerCase()).filter(Boolean))
  ).sort();
}

function socialPlatformsOf(value: unknown): string[] {
  const allowed = new Set(SOCIAL_PLATFORMS);
  return normalizePlatforms(value).filter((p) => allowed.has(p));
}

function platformLabel(platform: string): string {
  return PLATFORM_LABELS[platform] || platform;
}

function roleOf(value: unknown): string {
  return String(value || '').trim().toUpperCase() || 'MARKETER';
}

/** Serialize login audit rows with the same safe projection as /login-records. */
function mapLoginEvent(row: any, userMap: Map<string, any>) {
  const details = (row?.details || {}) as Record<string, unknown>;
  const u = row?.userId ? userMap.get(String(row.userId)) : null;
  return {
    id: row.id,
    userId: row.userId || null,
    createdAt: toIso(row.createdAt),
    ipAddress: row.ipAddress || null,
    userAgent: row.userAgent || null,
    method: typeof details.method === 'string' ? details.method : 'password',
    user: u
      ? { id: u.id, email: u.email, fullName: u.fullName, role: u.role, isActive: u.isActive }
      : null,
    email: typeof details.email === 'string' ? details.email : null,
    fullName: typeof details.fullName === 'string' ? details.fullName : null,
    role: typeof details.role === 'string' ? details.role : null,
  };
}

// ============================================================================
// GET /api/admin/login-records?page=1&limit=20
// Owner/admin-only real login events (action user_login) with totals per user,
// plus registered-account counts. No fake history is ever returned.
// ============================================================================
router.get('/login-records', async (req: AuthenticatedRequest, res) => {
  try {
    const page = parsePositiveInt(req.query.page, 1, 100000);
    const limit = parsePositiveInt(req.query.limit, 20, 100);
    const skip = (page - 1) * limit;
    const now = new Date();
    const startToday = startOfIndiaDay(now);
    const startLast7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const where = { action: LOGIN_ACTION };

    const [totalLogins, recentRows, grouped, todayLogins, last7DaysLogins, allUsers, activeAccounts, firstEvent] =
      await Promise.all([
        db.auditLog.count({ where }),
        db.auditLog.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
          select: {
            id: true,
            userId: true,
            details: true,
            ipAddress: true,
            userAgent: true,
            createdAt: true,
          },
        }),
        db.auditLog.groupBy({
          by: ['userId'],
          where,
          _count: { _all: true },
          _max: { createdAt: true },
        }),
        db.auditLog.count({ where: { action: LOGIN_ACTION, createdAt: { gte: startToday } } }),
        db.auditLog.count({ where: { action: LOGIN_ACTION, createdAt: { gte: startLast7Days } } }),
        db.user.findMany({
          where: { deletedAt: null },
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            isActive: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        }),
        db.user.count({ where: { deletedAt: null, isActive: true } }),
        db.auditLog.findFirst({
          where,
          orderBy: { createdAt: 'asc' },
          select: { createdAt: true },
        }),
      ]);

    const groupList = (Array.isArray(grouped) ? grouped : []) as Array<{
      userId: string | null;
      _count?: { _all?: number };
      _max?: { createdAt?: Date | null };
    }>;
    const statsByUser = new Map<
      string,
      { loginCount: number; lastLoginAt: Date | null }
    >();
    for (const row of groupList) {
      if (!row?.userId) continue;
      statsByUser.set(row.userId, {
        loginCount: Number(row._count?._all ?? 0),
        lastLoginAt: row._max?.createdAt ? new Date(row._max.createdAt) : null,
      });
    }

    const users = (Array.isArray(allUsers) ? allUsers : []).map((u: any) => {
      const stat = statsByUser.get(u.id);
      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt,
        loginCount: stat?.loginCount ?? 0,
        lastLoginAt: stat?.lastLoginAt ?? null,
      };
    });

    const userMap = new Map(users.map((u) => [u.id, u] as const));
    const recent = (Array.isArray(recentRows) ? recentRows : []).map((row: any) =>
      mapLoginEvent(row, userMap)
    );

    const uniqueUsers = users.filter((u) => u.loginCount > 0).length;
    const totalPages = Math.max(1, Math.ceil(totalLogins / limit));
    const trackingSince = firstEvent?.createdAt ? new Date(firstEvent.createdAt) : null;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      summary: {
        totalLogins,
        uniqueUsers,
        todayLogins,
        last7DaysLogins,
        totalAccounts: users.length,
        activeAccounts,
        trackingSince,
      },
      users: users.sort((a, b) => {
        if (b.loginCount !== a.loginCount) return b.loginCount - a.loginCount;
        const at = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0;
        const bt = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0;
        if (bt !== at) return bt - at;
        return String(a.fullName || a.email).localeCompare(String(b.fullName || b.email));
      }),
      recent,
      pagination: {
        page,
        limit,
        total: totalLogins,
        totalPages,
        hasMore: page < totalPages,
      },
      note:
        'Login records are saved only when a user signs in. Tracking starts with the first recorded login; earlier logins are not available.',
    });
  } catch (err: any) {
    logger.error({ err: err?.message }, 'Failed to load login records');
    res.status(500).json({ error: 'Could not load login records. Please try again.' });
  }
});

// ============================================================================
// DELETE /api/admin/login-records  { "confirm": true }
// Owner-only: permanently clears every user_login audit row (for all users).
// Login tracking keeps working for every future sign-in. The clear action
// itself is recorded in the audit log (never as a user_login row).
// ============================================================================
router.delete('/login-records', async (req: AuthenticatedRequest, res) => {
  try {
    const role = String(req.user?.role || '').toUpperCase();
    if (role !== 'OWNER') {
      return res.status(403).json({ error: 'Only the Owner can clear login records.' });
    }
    const confirm = req.body && (req.body as any).confirm === true;
    if (!confirm) {
      return res
        .status(400)
        .json({ error: 'Confirmation is required. Send { "confirm": true } to clear all login records.' });
    }
    const result = await db.auditLog.deleteMany({ where: { action: LOGIN_ACTION } });
    const cleared = Number((result as any)?.count ?? 0);
    try {
      await db.auditLog.create({
        data: {
          userId: req.user!.id,
          action: LOGIN_CLEARED_ACTION,
          resourceType: 'audit_log',
          resourceId: req.user!.id,
          details: { cleared, clearedAt: new Date().toISOString() },
        },
      });
    } catch (auditErr: any) {
      logger.warn({ err: auditErr?.message }, 'Could not audit login-records clear action');
    }
    logger.info({ cleared, by: req.user?.id }, 'All login records cleared');
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, cleared, clearedAt: new Date().toISOString() });
  } catch (err: any) {
    logger.error({ err: err?.message }, 'Failed to clear login records');
    res.status(500).json({ error: 'Could not clear login records. Please try again.' });
  }
});

// ============================================================================
// GET /api/admin/overview
// One all-in-one owner/admin payload:
//  - users & customers (registered accounts + catalog order customers)
//  - live catalog products across all business profiles
//  - orders with full customer details and line items
//  - content that was updated/created but is not published yet, with honest
//    per-platform failure reasons + auto-publish blockers
//  - auto-publish scheduler heartbeat, history and next scheduled post
//  - login records summary + recent real login events
// ============================================================================
interface ContentDiagnosis {
  id: string;
  title: string;
  format: string;
  status: string;
  scheduledFor: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
  creator: { id: string; email: string; fullName: string | null; role: string } | null;
  targetPlatforms: string[];
  versionCount: number;
  latestVersion: { id: string; versionNumber: number; createdAt: string | null } | null;
  mediaCount: number;
  readyMediaTypes: string[];
  hardBlockers: string[];
  warnings: string[];
  lastError: string | null;
  platformStates: Array<{
    platform: string;
    label: string;
    state: 'PUBLISHED' | 'PENDING' | 'RETRYING' | 'STOPPED';
    attempts: number;
    attemptLimitReached: boolean;
    lastAttemptAt: string | null;
    error: string | null;
  }>;
  due: boolean;
  willAutoPublish: boolean;
  stage: 'due' | 'scheduled' | 'draft' | 'blocked' | 'partially_published' | 'inactive';
  stageLabel: string;
  contentPath: string;
}

function analyzeContentItem(
  item: any,
  ctx: {
    now: Date;
    accountsByUser: Map<string, Set<string>>;
    userMap: Map<string, any>;
  }
): ContentDiagnosis {
  const now = ctx.now;
  const status = String(item.status || 'DRAFT').toUpperCase();
  const platforms = socialPlatformsOf(item.targetPlatforms);
  const latestVersion = item.versions?.[0] || null;
  const versionCount = Number(item._count?.versions ?? item.versions?.length ?? 0);
  const mediaRows: any[] = Array.isArray(item.media) ? item.media : [];
  const hasMedia = mediaRows.length > 0;
  const hasMediaFile = mediaRows.some((m) => !isKnownVideoPageUrl(m.fileUrl));
  const hasLink = Boolean(item.targetUrl);
  const caption = String(latestVersion?.caption || '').trim();
  const publishedRows: any[] = Array.isArray(item.publishedContent) ? item.publishedContent : [];
  const creatorId = item.createdBy ? String(item.createdBy) : '';
  const creator = creatorId ? ctx.userMap.get(creatorId) || item.creator || null : item.creator || null;
  const creatorEmail = creator?.email || null;
  const accounts = ctx.accountsByUser.get(creatorId) || new Set<string>();
  const scheduledAt = item.scheduledFor ? new Date(item.scheduledFor) : null;
  const scheduledTime = scheduledAt && !Number.isNaN(scheduledAt.getTime()) ? scheduledAt.getTime() : null;
  const isDue = scheduledTime !== null && scheduledTime <= now.getTime() && (status === 'DRAFT' || status === 'APPROVED');

  const hardBlockers: string[] = [];
  const warnings: string[] = [];
  let lastError: string | null = null;

  if (!latestVersion && !hasMedia && !hasLink) {
    hardBlockers.push('Add a caption, image/video, or link before this post can be published.');
  } else if (!latestVersion) {
    warnings.push(
      'No content version yet — an empty-caption version will be created automatically from the attached media/link on the next auto-publish run.'
    );
  }
  if (platforms.length === 0) {
    hardBlockers.push('No supported social platform is selected for this post.');
  }
  if (status !== 'DRAFT' && status !== 'APPROVED' && status !== 'PUBLISHED') {
    warnings.push(`Current status is ${status}; only Draft and Approved scheduled posts are auto-published.`);
  }

  const platformStates = platforms.map((platform) => {
    const label = platformLabel(platform);
    const rows = publishedRows.filter((r) => String(r.platform || '').toLowerCase() === platform);
    // Only attempts for the latest version count for the current publish state.
    const currentRows = latestVersion
      ? rows.filter((r) => r.contentVersionId === latestVersion.id)
      : [];
    const publishedRow = currentRows.find((r) => r.status === 'PUBLISHED') || null;
    const failedRows = currentRows.filter((r) => r.status === 'FAILED');
    const attempts = failedRows.length;
    const attemptLimitReached = !publishedRow && attempts >= SCHEDULED_PUBLISH_MAX_ATTEMPTS;
    const latestFailure = failedRows[0] || null;
    const error = latestFailure ? cleanError(latestFailure.errorMessage) || 'Publish failed' : null;

    let state: 'PUBLISHED' | 'PENDING' | 'RETRYING' | 'STOPPED' = 'PENDING';
    if (publishedRow) state = 'PUBLISHED';
    else if (attemptLimitReached) state = 'STOPPED';
    else if (attempts > 0) state = 'RETRYING';

    if (!publishedRow) {
      if (!accounts.has(platform)) {
        hardBlockers.push(
          `No active ${label} account is connected for ${creatorEmail || 'the content owner'}.`
        );
      }
      if (platform === 'instagram') {
        if (!hasMedia) {
          hardBlockers.push('Instagram needs an uploaded image or video (or a direct image/video link).');
        } else if (!hasMediaFile) {
          hardBlockers.push(
            'Instagram cannot publish a YouTube/Vimeo page link — upload the actual image or video file.'
          );
        }
      }
      if (attemptLimitReached) {
        hardBlockers.push(
          `Automatic retries stopped on ${label} after ${SCHEDULED_PUBLISH_MAX_ATTEMPTS} failed attempts. Fix the issue and publish manually.${
            error ? ` Last error: ${error}` : ''
          }`
        );
      } else if (attempts > 0) {
        warnings.push(
          `Last ${label} attempt failed (${attempts}/${SCHEDULED_PUBLISH_MAX_ATTEMPTS}): ${
            error || 'Unknown error'
          }. It will be retried automatically on the next run.`
        );
      }
      if (!lastError && error) lastError = error;
    }

    return {
      platform,
      label,
      state,
      attempts,
      attemptLimitReached,
      lastAttemptAt: toIso(latestFailure?.createdAt || publishedRow?.createdAt || null),
      error,
    };
  });

  const allPublished =
    platformStates.length > 0 && platformStates.every((p) => p.state === 'PUBLISHED');
  const anyPublished = platformStates.some((p) => p.state === 'PUBLISHED');

  let stage: ContentDiagnosis['stage'] = 'draft';
  let stageLabel = 'Draft — not scheduled';
  if (status === 'PUBLISHED' || allPublished) {
    stage = 'draft';
    stageLabel = '';
  } else if (status !== 'DRAFT' && status !== 'APPROVED') {
    stage = 'inactive';
    stageLabel = `Status: ${status}`;
  } else if (!scheduledTime) {
    if (hardBlockers.length > 0) {
      stage = 'blocked';
      stageLabel = 'Draft — needs fixes before publishing';
    } else {
      stage = 'draft';
      stageLabel = 'Draft — not scheduled';
    }
  } else if (isDue) {
    if (hardBlockers.length > 0) {
      stage = 'blocked';
      stageLabel = 'Due now — blocked';
    } else if (anyPublished) {
      stage = 'partially_published';
      stageLabel = 'Due now — partially published, retrying remaining platforms';
    } else {
      stage = 'due';
      stageLabel = 'Due now — waiting for the next auto-publish run';
    }
  } else {
    if (hardBlockers.length > 0) {
      stage = 'blocked';
      stageLabel = 'Scheduled — will fail unless fixed';
    } else if (anyPublished) {
      stage = 'partially_published';
      stageLabel = 'Scheduled — partially published';
    } else {
      stage = 'scheduled';
      stageLabel = 'Scheduled';
    }
  }

  const willAutoPublish =
    (status === 'DRAFT' || status === 'APPROVED') &&
    scheduledTime !== null &&
    hardBlockers.length === 0;

  return {
    id: item.id,
    title: item.title,
    format: item.format,
    status,
    scheduledFor: toIso(item.scheduledFor),
    createdAt: toIso(item.createdAt),
    updatedAt: toIso(item.updatedAt),
    publishedAt: toIso(item.publishedAt),
    creator: creator
      ? {
          id: creatorId,
          email: creator.email || '',
          fullName: creator.fullName || null,
          role: roleOf(creator.role),
        }
      : null,
    targetPlatforms: platforms,
    versionCount,
    latestVersion: latestVersion
      ? {
          id: latestVersion.id,
          versionNumber: Number(latestVersion.versionNumber),
          createdAt: toIso(latestVersion.createdAt),
        }
      : null,
    mediaCount: Number(item._count?.media ?? mediaRows.length),
    readyMediaTypes: mediaRows.map((m) => String(m.mediaType || '').toUpperCase()).filter(Boolean),
    hardBlockers,
    warnings,
    lastError,
    platformStates,
    due: isDue,
    willAutoPublish,
    stage,
    stageLabel,
    contentPath: `/content/items/${item.id}`,
  };
}

function stageSortRank(diag: ContentDiagnosis): number {
  if (diag.stage === 'due' || (diag.stage === 'partially_published' && diag.due)) return 0;
  if (diag.stage === 'blocked' && diag.due) return 1;
  if (diag.stage === 'blocked') return 2;
  if (diag.stage === 'scheduled') return 3;
  if (diag.stage === 'partially_published') return 4;
  if (diag.stage === 'inactive') return 5;
  return 6;
}

router.get('/overview', async (req: AuthenticatedRequest, res) => {
  try {
    const now = new Date();
    const startToday = startOfIndiaDay(now);
    const startLast7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const loginWhere = { action: LOGIN_ACTION };
    const DUE_STATUSES: Array<'DRAFT' | 'APPROVED'> = ['DRAFT', 'APPROVED'];

    const [
      allUsers,
      activeAccounts,
      loginGroups,
      loginRecentRows,
      totalLogins,
      todayLogins,
      last7DaysLogins,
      loginFirstEvent,
      unpublishedRows,
      contentStatusGroups,
      contentByUserGroups,
      upcomingContentCount,
      dueNowCount,
      recentPublishedRows,
      orderRows,
      orderStatusGroups,
      orderByOwnerGroups,
      orderCustomerRows,
      profileRows,
      socialAccounts,
      heartbeatRow,
      runHistoryRows,
      nextScheduledItem,
    ] = await Promise.all([
      db.user.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          phone: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      db.user.count({ where: { deletedAt: null, isActive: true } }),
      db.auditLog.groupBy({
        by: ['userId'],
        where: loginWhere,
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      db.auditLog.findMany({
        where: loginWhere,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 12,
        select: { id: true, userId: true, details: true, ipAddress: true, userAgent: true, createdAt: true },
      }),
      db.auditLog.count({ where: loginWhere }),
      db.auditLog.count({ where: { action: LOGIN_ACTION, createdAt: { gte: startToday } } }),
      db.auditLog.count({ where: { action: LOGIN_ACTION, createdAt: { gte: startLast7Days } } }),
      db.auditLog.findFirst({ where: loginWhere, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
      db.contentItem.findMany({
        where: { status: { in: ['DRAFT', 'APPROVED', 'PENDING_APPROVAL', 'REJECTED', 'MODIFICATION_REQUESTED', 'FAILED'] } },
        orderBy: [{ scheduledFor: 'asc' }, { updatedAt: 'desc' }],
        take: 60,
        select: {
          id: true,
          title: true,
          format: true,
          status: true,
          targetPlatforms: true,
          targetUrl: true,
          scheduledFor: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
          createdBy: true,
          creator: { select: { id: true, email: true, fullName: true, role: true } },
          versions: {
            orderBy: { versionNumber: 'desc' },
            take: 1,
            select: { id: true, versionNumber: true, caption: true, createdAt: true },
          },
          media: {
            where: { status: 'READY', mediaType: { in: ['IMAGE', 'VIDEO'] } },
            orderBy: { createdAt: 'desc' },
            take: 4,
            select: { id: true, mediaType: true, fileUrl: true, createdAt: true },
          },
          publishedContent: {
            orderBy: { createdAt: 'desc' },
            take: 18,
            select: {
              id: true,
              platform: true,
              status: true,
              contentVersionId: true,
              errorMessage: true,
              createdAt: true,
              publishedAt: true,
            },
          },
          _count: { select: { versions: true, media: true, publishedContent: true } },
        },
      }),
      db.contentItem.groupBy({ by: ['status'], _count: { _all: true } }),
      db.contentItem.groupBy({
        by: ['createdBy', 'status'],
        where: { createdBy: { not: null } },
        _count: { _all: true },
      }),
      db.contentItem.count({ where: { status: { in: DUE_STATUSES }, scheduledFor: { gt: now } } }),
      db.contentItem.count({ where: { status: { in: DUE_STATUSES }, scheduledFor: { lte: now } } }),
      db.publishedContent.findMany({
        where: { status: 'PUBLISHED' },
        orderBy: { publishedAt: 'desc' },
        take: 8,
        select: {
          id: true,
          platform: true,
          publishedAt: true,
          externalUrl: true,
          contentItemId: true,
          contentItem: { select: { title: true } },
        },
      }),
      db.order.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { items: true },
      }),
      db.order.groupBy({ by: ['status'], _count: { _all: true }, _sum: { subtotal: true } }),
      db.order.groupBy({ by: ['ownerId'], _count: { _all: true }, _sum: { subtotal: true } }),
      db.order.findMany({
        select: { orderNo: true, customerName: true, customerPhone: true, customerEmail: true, subtotal: true, status: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      db.businessProfile.findMany({ orderBy: { updatedAt: 'desc' } }),
      db.socialAccount.findMany({
        select: { id: true, userId: true, platform: true, accountName: true, isActive: true, updatedAt: true },
      }),
      db.auditLog.findUnique({
        where: { id: SCHEDULED_PUBLISH_HEARTBEAT_ID },
        select: { details: true, createdAt: true },
      }),
      db.auditLog.findMany({
        where: { action: SCHEDULED_PUBLISH_RUN_ACTION },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { details: true, createdAt: true },
      }),
      db.contentItem.findFirst({
        where: { status: { in: DUE_STATUSES }, scheduledFor: { gt: now } },
        orderBy: { scheduledFor: 'asc' },
        select: { id: true, title: true, scheduledFor: true },
      }),
    ]);

    const usersArr = (Array.isArray(allUsers) ? allUsers : []) as any[];
    const userMap = new Map<string, any>(usersArr.map((u) => [String(u.id), u]));
    const orderRowsArr = (Array.isArray(orderRows) ? orderRows : []) as any[];
    const profileRowsArr = (Array.isArray(profileRows) ? profileRows : []) as any[];
    const socialAccountsArr = (Array.isArray(socialAccounts) ? socialAccounts : []) as any[];
    const unpublishedArr = (Array.isArray(unpublishedRows) ? unpublishedRows : []) as any[];

    // ---- roles / login stats ----
    const loginStatsByUser = new Map<string, { loginCount: number; lastLoginAt: string | null }>();
    for (const row of (Array.isArray(loginGroups) ? loginGroups : []) as any[]) {
      if (!row?.userId) continue;
      loginStatsByUser.set(String(row.userId), {
        loginCount: Number(row._count?._all ?? 0),
        lastLoginAt: toIso(row._max?.createdAt),
      });
    }

    const contentStatsByUser = new Map<string, { total: number; published: number; scheduled: number }>();
    for (const row of (Array.isArray(contentByUserGroups) ? contentByUserGroups : []) as any[]) {
      const key = String(row.createdBy || '');
      if (!key) continue;
      const stat = contentStatsByUser.get(key) || { total: 0, published: 0, scheduled: 0 };
      const count = Number(row._count?._all ?? 0);
      const status = String(row.status || '').toUpperCase();
      if (status !== 'ARCHIVED') {
        stat.total += count;
        if (status === 'PUBLISHED') stat.published += count;
        if (status === 'DRAFT' || status === 'APPROVED') stat.scheduled += count;
      }
      contentStatsByUser.set(key, stat);
    }

    const ordersStatsByOwner = new Map<string, { count: number; value: number }>();
    for (const row of (Array.isArray(orderByOwnerGroups) ? orderByOwnerGroups : []) as any[]) {
      ordersStatsByOwner.set(String(row.ownerId), {
        count: Number(row._count?._all ?? 0),
        value: Number(row._sum?.subtotal ?? 0),
      });
    }

    const accountsByUser = new Map<string, Set<string>>();
    const socialByUserCount = new Map<string, number>();
    for (const acc of socialAccountsArr) {
      if (!acc?.isActive) continue;
      const uid = String(acc.userId || '');
      if (!uid) continue;
      const platform = String(acc.platform || '').toLowerCase();
      const set = accountsByUser.get(uid) || new Set<string>();
      set.add(platform);
      accountsByUser.set(uid, set);
      socialByUserCount.set(uid, (socialByUserCount.get(uid) || 0) + 1);
    }

    // ---- users ----
    const users = usersArr.map((u) => {
      const login = loginStatsByUser.get(String(u.id));
      const content = contentStatsByUser.get(String(u.id));
      const orders = ordersStatsByOwner.get(String(u.id));
      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName || null,
        role: roleOf(u.role),
        isActive: Boolean(u.isActive),
        phone: u.phone || null,
        createdAt: toIso(u.createdAt),
        loginCount: login?.loginCount ?? 0,
        lastLoginAt: login?.lastLoginAt ?? null,
        contentCount: content?.total ?? 0,
        publishedContentCount: content?.published ?? 0,
        scheduledContentCount: content?.scheduled ?? 0,
        orderCount: orders?.count ?? 0,
        orderValue: orders?.value ?? 0,
        socialAccountCount: socialByUserCount.get(String(u.id)) || 0,
        connectedPlatforms: Array.from(accountsByUser.get(String(u.id)) || []).sort(),
      };
    });

    // ---- catalog customers (from real orders, grouped by phone) ----
    const customerMap = new Map<
      string,
      {
        name: string;
        phone: string;
        email: string | null;
        ordersCount: number;
        totalValue: number;
        lastOrderAt: string | null;
        lastOrderNo: string | null;
        statuses: Record<string, number>;
      }
    >();
    for (const o of (Array.isArray(orderCustomerRows) ? orderCustomerRows : []) as any[]) {
      const phoneRaw = String(o.customerPhone || '').trim();
      const phoneKey = phoneRaw.replace(/\D/g, '') || phoneRaw.toLowerCase();
      const key = phoneKey || String(o.customerName || '').trim().toLowerCase() || String(o.orderNo || '');
      const existing = customerMap.get(key) || {
        name: String(o.customerName || '').trim() || 'Customer',
        phone: phoneRaw,
        email: null as string | null,
        ordersCount: 0,
        totalValue: 0,
        lastOrderAt: null as string | null,
        lastOrderNo: null as string | null,
        statuses: {} as Record<string, number>,
      };
      existing.ordersCount += 1;
      existing.totalValue += Number(o.subtotal ?? 0);
      if (o.customerEmail && !existing.email) existing.email = String(o.customerEmail);
      const at = toIso(o.createdAt);
      if (at && (!existing.lastOrderAt || at > existing.lastOrderAt)) {
        existing.lastOrderAt = at;
        existing.lastOrderNo = o.orderNo || null;
        existing.name = String(o.customerName || '').trim() || existing.name;
        existing.phone = phoneRaw || existing.phone;
      }
      const st = String(o.status || 'PENDING').toUpperCase();
      existing.statuses[st] = (existing.statuses[st] || 0) + 1;
      customerMap.set(key, existing);
    }
    const catalogCustomers = Array.from(customerMap.values()).sort((a, b) =>
      String(b.lastOrderAt || '').localeCompare(String(a.lastOrderAt || ''))
    );

    // ---- products (live Product Master entries across all profiles) ----
    const legacyOwner = usersArr.find((u) => roleOf(u.role) === 'OWNER') || null;
    const products: any[] = [];
    const profiles = profileRowsArr.map((row) => {
      const profile = serializeBusinessProfile(row);
      const slug = resolvePublicSlug(profile);
      const ownerId = row.userId ? String(row.userId) : legacyOwner ? String(legacyOwner.id) : null;
      const owner = ownerId ? userMap.get(ownerId) : null;
      const catalog = profile.publicProfile?.catalog;
      const items = Array.isArray(profile.items) ? profile.items : [];
      let withPhotos = 0;
      let withoutPrice = 0;
      items.forEach((item: any, index: number) => {
        const photos: string[] = [];
        if (Array.isArray(item.photos)) {
          for (const p of item.photos) {
            const s = String(p || '').trim();
            if (s && !photos.includes(s)) photos.push(s);
          }
        }
        const primary = String(item.photoUrl || '').trim();
        if (primary && !photos.includes(primary)) photos.unshift(primary);
        const price = String(item.price || '').trim();
        const mrp = String(item.mrp || '').trim();
        const rate = parsePriceValue(item.price);
        const mrpValue = parsePriceValue(item.mrp);
        if (photos.length > 0) withPhotos += 1;
        if (rate === null) withoutPrice += 1;
        products.push({
          id: `${row.id}:${index}`,
          index,
          profileId: row.id,
          profileSlug: slug,
          businessName: profile.businessName || 'Business',
          ownerId,
          ownerEmail: owner?.email || null,
          isLegacyProfile: !row.userId,
          name: String(item.name || '').trim() || 'Untitled product',
          company: String(item.company || '').trim(),
          category: String(item.category || '').trim(),
          details: String(item.details || '').trim().slice(0, 320),
          price,
          mrp,
          rate,
          mrpValue,
          photoUrl: photos[0] || '',
          photos: photos.slice(0, 4),
          productUrl: String(item.productUrl || '').trim(),
          catalogPath: `/business/${slug}/catalog`,
          productPath: `/business/${slug}/catalog/products/${index}`,
        });
      });
      return {
        id: row.id,
        businessName: profile.businessName || 'Business',
        slug,
        ownerId,
        ownerEmail: owner?.email || null,
        isLegacyProfile: !row.userId,
        productsCount: items.length,
        productsWithPhotos: withPhotos,
        productsWithoutPrice: withoutPrice,
        catalogTheme: catalog?.theme || null,
        acceptOrders: Boolean(catalog?.acceptOrders),
        isPublishedPublicly: Boolean(slug),
        catalogPath: `/business/${slug}/catalog`,
        updatedAt: toIso(row.updatedAt),
      };
    });

    // ---- orders ----
    const orderStatusSummary: Record<string, { count: number; value: number }> = {};
    for (const st of ORDER_STATUSES) orderStatusSummary[st] = { count: 0, value: 0 };
    for (const row of (Array.isArray(orderStatusGroups) ? orderStatusGroups : []) as any[]) {
      const st = String(row.status || 'PENDING').toUpperCase();
      orderStatusSummary[st] = {
        count: Number(row._count?._all ?? 0),
        value: Number(row._sum?.subtotal ?? 0),
      };
    }
    const orderTotalCount = Object.values(orderStatusSummary).reduce((sum, s) => sum + s.count, 0);
    const orderTotalValue = Object.values(orderStatusSummary).reduce((sum, s) => sum + s.value, 0);
    const ordersList = orderRowsArr.map((o: any) => {
      const owner = userMap.get(String(o.ownerId));
      return {
        id: o.id,
        orderNo: o.orderNo,
        ownerId: o.ownerId,
        ownerEmail: owner?.email || null,
        profileSlug: o.profileSlug || null,
        status: String(o.status || 'PENDING').toUpperCase(),
        statusLabel: orderStatusLabel(String(o.status || 'PENDING')),
        statusDate: toIso(o.statusDate),
        remark: o.remark || '',
        customerName: o.customerName || '',
        customerPhone: o.customerPhone || '',
        customerEmail: o.customerEmail || '',
        customerAddress: o.customerAddress || '',
        note: o.note || '',
        orderDate: toIso(o.orderDate),
        createdAt: toIso(o.createdAt),
        updatedAt: toIso(o.updatedAt),
        subtotal: o.subtotal ?? null,
        totalItems: Number(o.totalItems ?? 0),
        totalQuantity: Number(o.totalQuantity ?? 0),
        items: (Array.isArray(o.items) ? o.items : []).map((it: any) => ({
          id: it.id,
          productIndex: it.productIndex,
          name: it.name,
          company: it.company || '',
          category: it.category || '',
          details: it.details || '',
          priceLabel: it.priceLabel || '',
          mrpLabel: it.mrpLabel || '',
          unitPrice: it.unitPrice ?? null,
          quantity: it.quantity,
          lineTotal: it.lineTotal ?? null,
          photoUrl: it.photoUrl || '',
        })),
      };
    });

    // ---- content not yet published (with honest blockers / errors) ----
    const contentDiagnoses = unpublishedArr
      .map((item) => analyzeContentItem(item, { now, accountsByUser, userMap }))
      .sort((a, b) => {
        const rankDiff = stageSortRank(a) - stageSortRank(b);
        if (rankDiff !== 0) return rankDiff;
        const aDue = a.due ? 0 : 1;
        const bDue = b.due ? 0 : 1;
        if (aDue !== bDue) return aDue - bDue;
        const aSched = a.scheduledFor || '';
        const bSched = b.scheduledFor || '';
        if (aSched && bSched && aSched !== bSched) return aSched.localeCompare(bSched);
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });

    const contentStatusCounts: Record<string, number> = {};
    let totalContentItems = 0;
    for (const row of (Array.isArray(contentStatusGroups) ? contentStatusGroups : []) as any[]) {
      const st = String(row.status || '').toUpperCase();
      const count = Number(row._count?._all ?? 0);
      contentStatusCounts[st] = count;
      totalContentItems += count;
    }
    const publishedContentCount = contentStatusCounts.PUBLISHED || 0;
    const archivedContentCount = contentStatusCounts.ARCHIVED || 0;
    const activeContentCount = totalContentItems - archivedContentCount;

    const recentPublished = (Array.isArray(recentPublishedRows) ? recentPublishedRows : []).map((row: any) => ({
      id: row.id,
      platform: row.platform,
      publishedAt: toIso(row.publishedAt),
      externalUrl: row.externalUrl || null,
      contentItemId: row.contentItemId,
      title: row.contentItem?.title || 'Untitled post',
    }));

    // ---- auto-publish heartbeat / history ----
    const hb = heartbeatRow ? ((heartbeatRow.details || {}) as any) : null;
    const mapRunDetails = (details: any, fallbackAt: unknown) => {
      const d = details && typeof details === 'object' ? details : {};
      const at = toIso(d.finishedAt || d.ranAt || fallbackAt);
      const counts = d.counts && typeof d.counts === 'object' ? d.counts : {};
      return {
        at,
        trigger: typeof d.trigger === 'string' ? d.trigger : 'unknown',
        durationMs: typeof d.durationMs === 'number' ? d.durationMs : null,
        due: Number(d.due ?? 0),
        repairedVersions: Number(d.repairedVersions ?? 0),
        expiredPendingApprovals: Number(d.expiredPendingApprovals ?? 0),
        counts: {
          published: Number(counts.published ?? 0),
          failed: Number(counts.failed ?? 0),
          alreadyPublished: Number(counts.alreadyPublished ?? 0),
          skipped: Number(counts.skipped ?? 0),
        },
        published: Array.isArray(d.published) ? d.published : [],
        skipped: Array.isArray(d.skipped) ? d.skipped : [],
        error: typeof d.error === 'string' && d.error ? d.error : null,
      };
    };
    const lastRun = hb ? mapRunDetails(hb, heartbeatRow?.createdAt) : null;
    const lastRunMs = lastRun?.at ? new Date(lastRun.at).getTime() : null;
    let autoPublishStatus: 'healthy' | 'stale' | 'error' | 'never' = 'never';
    if (lastRun) {
      if (lastRun.error) autoPublishStatus = 'error';
      else if (lastRunMs !== null && now.getTime() - lastRunMs > HEARTBEAT_STALE_MS) autoPublishStatus = 'stale';
      else autoPublishStatus = 'healthy';
    }
    const autoPublish = {
      status: autoPublishStatus,
      lastRun,
      ageMinutes: lastRunMs !== null ? Math.max(0, Math.round((now.getTime() - lastRunMs) / 60000)) : null,
      dueNowCount,
      upcomingContentCount,
      nextScheduled: nextScheduledItem
        ? {
            id: nextScheduledItem.id,
            title: nextScheduledItem.title,
            scheduledFor: toIso(nextScheduledItem.scheduledFor),
          }
        : null,
      recentRuns: (Array.isArray(runHistoryRows) ? runHistoryRows : []).map((row: any) =>
        mapRunDetails(row?.details, row?.createdAt)
      ),
      triggers: [
        { name: 'In-app dashboard polling', detail: 'Every minute while any signed-in user has the dashboard open.' },
        { name: 'External cron (GitHub Actions)', detail: 'Requests every 5 minutes (best effort — GitHub may delay scheduled runs).' },
        { name: 'Vercel daily cron', detail: 'Runs once a day at 02:00 UTC.' },
        { name: 'Storefront visits', detail: 'When a customer opens the public catalog while a scheduled post is due.' },
      ],
      note:
        'Every trigger calls the same idempotent runner. Only due Draft/Approved posts are published, once per platform and version, using the creator’s own connected account.',
    };

    // ---- logins ----
    const loginRecent = (Array.isArray(loginRecentRows) ? loginRecentRows : []).map((row: any) =>
      mapLoginEvent(row, userMap)
    );
    const uniqueLoginUsers = Array.from(loginStatsByUser.values()).filter((s) => s.loginCount > 0).length;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      generatedAt: now.toISOString(),
      viewer: {
        id: req.user?.id || null,
        email: req.user?.email || null,
        role: roleOf(req.user?.role),
      },
      permissions: {
        canClearLoginRecords: roleOf(req.user?.role) === 'OWNER',
      },
      users: {
        total: users.length,
        active: activeAccounts,
        list: users,
      },
      customers: {
        registeredUsers: users.length,
        orderCustomersCount: catalogCustomers.length,
        list: catalogCustomers,
      },
      products: {
        total: products.length,
        profilesCount: profiles.length,
        withPhotos: products.filter((p) => p.photoUrl).length,
        withoutPrice: products.filter((p) => p.rate === null).length,
        list: products,
        profiles,
      },
      orders: {
        summary: {
          total: orderTotalCount,
          totalValue: orderTotalValue,
          pending: orderStatusSummary.PENDING?.count ?? 0,
          pendingValue: orderStatusSummary.PENDING?.value ?? 0,
          byStatus: orderStatusSummary,
        },
        list: ordersList,
      },
      content: {
        summary: {
          total: activeContentCount,
          allIncludingArchived: totalContentItems,
          published: publishedContentCount,
          archived: archivedContentCount,
          unpublished: contentDiagnoses.length,
          dueNow: dueNowCount,
          scheduledUpcoming: upcomingContentCount,
          blocked: contentDiagnoses.filter((c) => c.hardBlockers.length > 0).length,
          withErrors: contentDiagnoses.filter((c) => Boolean(c.lastError)).length,
          statusCounts: contentStatusCounts,
        },
        unpublished: contentDiagnoses.slice(0, 40),
        recentPublished,
      },
      autoPublish,
      logins: {
        summary: {
          totalLogins,
          uniqueUsers: uniqueLoginUsers,
          todayLogins,
          last7DaysLogins,
          totalAccounts: users.length,
          activeAccounts,
          trackingSince: toIso(loginFirstEvent?.createdAt),
        },
        recent: loginRecent,
        note:
          'Login records are saved only when a user signs in. Tracking starts with the first recorded login; earlier logins are not available.',
      },
      socialAccounts: socialAccountsArr.map((acc) => ({
        id: acc.id,
        userId: acc.userId,
        ownerEmail: userMap.get(String(acc.userId))?.email || null,
        platform: String(acc.platform || '').toLowerCase(),
        accountName: acc.accountName || '',
        isActive: Boolean(acc.isActive),
        updatedAt: toIso(acc.updatedAt),
      })),
    });
  } catch (err: any) {
    logger.error({ err: err?.message }, 'Failed to load admin overview');
    res.status(500).json({ error: 'Could not load the admin dashboard. Please try again.' });
  }
});

export default router;
