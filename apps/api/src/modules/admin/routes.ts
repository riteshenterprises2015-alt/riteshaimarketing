import { Router } from 'express';
import { db } from '../../lib/db';
import { logger } from '../../lib/logger';
import { authenticate, authorize, type AuthenticatedRequest } from '../../middleware/auth';

const router = Router();

// Login records are visible to owners/admins only (never passwords or tokens).
router.use(authenticate, authorize('OWNER', 'ADMIN'));

const LOGIN_ACTION = 'user_login';
const IST_OFFSET_MS = 330 * 60 * 1000;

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

/**
 * GET /api/admin/login-records?page=1&limit=20
 * Owner/admin-only. Returns real recorded login events (action user_login) with
 * totals per user, plus registered-account counts. No fake history is returned:
 * data starts from the first recorded login after this feature was deployed.
 */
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
    const recent = (Array.isArray(recentRows) ? recentRows : []).map((row: any) => {
      const u = row.userId ? userMap.get(row.userId) : null;
      const details = (row.details || {}) as Record<string, unknown>;
      return {
        id: row.id,
        userId: row.userId,
        createdAt: row.createdAt,
        ipAddress: row.ipAddress || null,
        userAgent: row.userAgent || null,
        method: typeof details.method === 'string' ? details.method : 'password',
        user: u
          ? {
              id: u.id,
              email: u.email,
              fullName: u.fullName,
              role: u.role,
              isActive: u.isActive,
            }
          : null,
        // Fallback snapshot stored on the event (survives user renames/deletes).
        email: typeof details.email === 'string' ? details.email : null,
        fullName: typeof details.fullName === 'string' ? details.fullName : null,
        role: typeof details.role === 'string' ? details.role : null,
      };
    });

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
        'Login records system me login hone par hi save hote hain. Tracking shuru hone se pehle ke logins ka data available nahi hai.',
    });
  } catch (err: any) {
    logger.error({ err: err?.message }, 'Failed to load login records');
    res.status(500).json({ error: 'Could not load login records. Please try again.' });
  }
});

export default router;
