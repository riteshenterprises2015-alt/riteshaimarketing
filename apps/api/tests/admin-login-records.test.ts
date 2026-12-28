import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => ({
  dbMock: {
    auditLog: { count: vi.fn(), findMany: vi.fn(), groupBy: vi.fn(), findFirst: vi.fn() },
    user: { findMany: vi.fn(), count: vi.fn() },
  },
}));

vi.mock('../src/lib/db', () => ({ db: dbMock }));

import { env } from '../src/config';
import adminRoutes from '../src/modules/admin/routes';

const app = express();
app.use(express.json());
app.use('/api/admin', adminRoutes);

function tokenFor(role: 'OWNER' | 'ADMIN' | 'MARKETER' | 'VIEWER') {
  return jwt.sign(
    { userId: 'user-1', email: 'owner@riteshenterprises.in', role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

const NOW = new Date('2026-12-28T08:30:00.000Z');

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.auditLog.count
    .mockResolvedValueOnce(42)
    .mockResolvedValueOnce(3)
    .mockResolvedValueOnce(10);
  dbMock.auditLog.findMany.mockResolvedValue([
    {
      id: 'evt-1',
      userId: 'user-1',
      details: { method: 'password', email: 'owner@riteshenterprises.in', fullName: 'Ritesh', role: 'OWNER' },
      ipAddress: '203.0.113.5',
      userAgent: 'Mozilla/5.0 Test',
      createdAt: NOW,
    },
  ]);
  dbMock.auditLog.groupBy.mockResolvedValue([
    { userId: 'user-1', _count: { _all: 5 }, _max: { createdAt: NOW } },
  ]);
  dbMock.auditLog.findFirst.mockResolvedValue({
    createdAt: new Date('2026-12-28T07:00:00.000Z'),
  });
  dbMock.user.findMany.mockResolvedValue([
    {
      id: 'user-1',
      email: 'owner@riteshenterprises.in',
      fullName: 'Ritesh',
      role: 'OWNER',
      isActive: true,
      createdAt: new Date('2026-12-22T20:13:11.138Z'),
    },
    {
      id: 'user-2',
      email: 'customer@example.com',
      fullName: 'Customer',
      role: 'MARKETER',
      isActive: true,
      createdAt: new Date('2026-12-23T10:00:00.000Z'),
    },
  ]);
  dbMock.user.count.mockResolvedValue(2);
});

describe('GET /api/admin/login-records', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/admin/login-records');
    expect(res.status).toBe(401);
    expect(dbMock.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('blocks marketer and viewer roles', async () => {
    for (const role of ['MARKETER', 'VIEWER'] as const) {
      const res = await request(app)
        .get('/api/admin/login-records')
        .set('Authorization', `Bearer ${tokenFor(role)}`);
      expect(res.status).toBe(403);
    }
    expect(dbMock.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('returns real login totals, per-user counts and recent events for admins', async () => {
    for (const role of ['OWNER', 'ADMIN'] as const) {
      vi.clearAllMocks();
      dbMock.auditLog.count
        .mockResolvedValueOnce(42)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(10);
      dbMock.auditLog.findMany.mockResolvedValue([
        {
          id: 'evt-1',
          userId: 'user-1',
          details: { method: 'password', email: 'owner@riteshenterprises.in', fullName: 'Ritesh', role: 'OWNER' },
          ipAddress: '203.0.113.5',
          userAgent: 'Mozilla/5.0 Test',
          createdAt: NOW,
        },
      ]);
      dbMock.auditLog.groupBy.mockResolvedValue([
        { userId: 'user-1', _count: { _all: 5 }, _max: { createdAt: NOW } },
      ]);
      dbMock.user.findMany.mockResolvedValue([
        {
          id: 'user-1',
          email: 'owner@riteshenterprises.in',
          fullName: 'Ritesh',
          role: 'OWNER',
          isActive: true,
          createdAt: new Date('2026-12-22T20:13:11.138Z'),
        },
        {
          id: 'user-2',
          email: 'customer@example.com',
          fullName: 'Customer',
          role: 'MARKETER',
          isActive: true,
          createdAt: new Date('2026-12-23T10:00:00.000Z'),
        },
      ]);
      dbMock.user.count.mockResolvedValue(2);

      const res = await request(app)
        .get('/api/admin/login-records')
        .set('Authorization', `Bearer ${tokenFor(role)}`);

      expect(res.status).toBe(200);
      expect(res.body.summary).toMatchObject({
        totalLogins: 42,
        uniqueUsers: 1,
        todayLogins: 3,
        last7DaysLogins: 10,
        totalAccounts: 2,
        activeAccounts: 2,
      });
      expect(res.body.summary.trackingSince).toBe('2026-12-28T07:00:00.000Z');
      expect(res.body.users[0]).toMatchObject({
        id: 'user-1',
        loginCount: 5,
        lastLoginAt: NOW.toISOString(),
      });
      expect(res.body.users[1]).toMatchObject({ id: 'user-2', loginCount: 0, lastLoginAt: null });
      expect(res.body.recent[0]).toMatchObject({
        id: 'evt-1',
        ipAddress: '203.0.113.5',
        method: 'password',
        email: 'owner@riteshenterprises.in',
        user: { email: 'owner@riteshenterprises.in', role: 'OWNER' },
      });
      expect(res.body.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 42,
        totalPages: 3,
        hasMore: true,
      });
      expect(res.body.note).toContain('Tracking');
    }
  });

  it('paginates recent login events', async () => {
    const res = await request(app)
      .get('/api/admin/login-records?page=2&limit=10')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`);
    expect(res.status).toBe(200);
    const args = dbMock.auditLog.findMany.mock.calls[0][0];
    expect(args.skip).toBe(10);
    expect(args.take).toBe(10);
    expect(args.where).toEqual({ action: 'user_login' });
    expect(res.body.pagination).toMatchObject({ page: 2, limit: 10, totalPages: 5, hasMore: true });
  });

  it('returns zero totals honestly when no login events exist yet', async () => {
    dbMock.auditLog.count
      .mockReset()
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);
    dbMock.auditLog.findMany.mockResolvedValue([]);
    dbMock.auditLog.groupBy.mockResolvedValue([]);
    dbMock.auditLog.findFirst.mockResolvedValue(null);
    dbMock.user.findMany.mockResolvedValue([]);
    dbMock.user.count.mockResolvedValue(0);

    const res = await request(app)
      .get('/api/admin/login-records')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`);
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({
      totalLogins: 0,
      uniqueUsers: 0,
      todayLogins: 0,
      last7DaysLogins: 0,
    });
    expect(res.body.summary.trackingSince).toBeNull();
    expect(res.body.recent).toEqual([]);
  });
});
