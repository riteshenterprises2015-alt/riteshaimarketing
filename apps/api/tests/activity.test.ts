import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => {
  const dbMock: any = {
    auditLog: {
      count: vi.fn(),
      findMany: vi.fn(),
      groupBy: vi.fn(),
      findFirst: vi.fn(),
    },
  };
  return { dbMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));

import { env } from '../src/config';
import activityRoutes, { summarizeActivity } from '../src/modules/activity/routes';

const app = express();
app.use(express.json());
app.use('/api', activityRoutes);

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function tokenFor(userId: string, role: 'OWNER' | 'ADMIN' | 'MARKETER' = 'MARKETER') {
  return jwt.sign({ userId, email: `${userId.slice(0, 4)}@shop.in`, role }, env.JWT_SECRET as jwt.Secret, { expiresIn: '5m' });
}

const ROWS = [
  {
    id: 'e1',
    userId: USER_B,
    action: 'product_master_updated',
    resourceType: 'business_profile',
    resourceId: 'p1',
    details: { items: 2, added: ['MargERP 9+', 'Tally Prime'], updated: [], removed: [] },
    ipAddress: '1.2.3.4',
    userAgent: 'Vitest',
    createdAt: new Date('2026-12-29T10:00:00.000Z'),
  },
  {
    id: 'e2',
    userId: USER_B,
    action: 'order_status_updated',
    resourceType: 'order',
    resourceId: 'o1',
    details: { orderNo: 'ORD-20261229-AB12CD', from: 'PENDING', to: 'ACCEPTED', remark: 'Stock confirmed' },
    ipAddress: null,
    userAgent: null,
    createdAt: new Date('2026-12-29T09:00:00.000Z'),
  },
  {
    id: 'e3',
    userId: USER_B,
    action: 'business_profile_asset_uploaded',
    resourceType: 'business_asset',
    resourceId: 'a1',
    details: { kind: 'item', originalName: 'photo.png' },
    ipAddress: null,
    userAgent: null,
    createdAt: new Date('2026-12-28T09:00:00.000Z'),
  },
];

beforeEach(() => {
  dbMock.auditLog.count.mockReset();
  dbMock.auditLog.findMany.mockReset();
  dbMock.auditLog.groupBy.mockReset();
  dbMock.auditLog.findFirst.mockReset();
  dbMock.auditLog.count.mockResolvedValue(3);
  dbMock.auditLog.findMany.mockResolvedValue(ROWS);
  dbMock.auditLog.groupBy.mockResolvedValue([
    { action: 'product_master_updated', _count: { _all: 1 } },
    { action: 'order_status_updated', _count: { _all: 1 } },
    { action: 'business_profile_asset_uploaded', _count: { _all: 1 } },
  ]);
  dbMock.auditLog.findFirst.mockResolvedValue({ createdAt: new Date('2026-12-29T09:00:00.000Z') });
});

describe('summarizeActivity', () => {
  it('describes catalog, order and upload events in plain English', () => {
    expect(
      summarizeActivity('product_master_updated', { items: 3, added: ['A', 'B'], updated: ['C'], removed: [] })
    ).toBe('3 product(s) in catalog — Added: A, B; Updated: C');
    expect(summarizeActivity('order_status_updated', { orderNo: 'ORD-1', from: 'PENDING', to: 'SALE', remark: 'Paid' })).toBe(
      'Order ORD-1: PENDING → SALE — Paid'
    );
    expect(summarizeActivity('business_profile_asset_uploaded', { kind: 'item', originalName: 'photo.png' })).toBe(
      'item uploaded: photo.png'
    );
    expect(summarizeActivity('order_placed', { orderNo: 'ORD-2', customerName: 'Aarav', totalQuantity: 4 })).toBe(
      'Order ORD-2 placed by Aarav (4 item(s))'
    );
  });

  it('never includes secret-looking fields in the generic summary', () => {
    const text = summarizeActivity('integration_config_updated', {
      provider: 'meta',
      apiKey: 'super-secret',
      appSecret: 'shh',
      accessToken: 'tok',
      note: 'ok',
    });
    expect(text).not.toContain('super-secret');
    expect(text).not.toContain('shh');
    expect(text).not.toContain('tok');
    expect(text).toBe('meta');
  });
});

describe('GET /api/activity', () => {
  it('requires authentication', async () => {
    expect((await request(app).get('/api/activity')).status).toBe(401);
    expect((await request(app).get('/api/activity/logins')).status).toBe(401);
  });

  it('returns only the signed-in user activity with labels, categories and counts', async () => {
    const res = await request(app).get('/api/activity').set('Authorization', `Bearer ${tokenFor(USER_B, 'OWNER')}`);
    expect(res.status).toBe(200);
    expect(dbMock.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_B },
        skip: 0,
        take: 20,
      })
    );
    expect(dbMock.auditLog.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: USER_B } })
    );
    expect(res.body.entries).toHaveLength(3);
    expect(res.body.entries[0]).toMatchObject({
      id: 'e1',
      action: 'product_master_updated',
      label: 'Products saved',
      category: 'catalog',
      categoryLabel: 'Catalog & Products',
      summary: '2 product(s) in catalog — Added: MargERP 9+, Tally Prime',
    });
    expect(res.body.entries[1]).toMatchObject({
      action: 'order_status_updated',
      category: 'orders',
      label: 'Order status updated',
    });
    expect(res.body.allCount).toBe(3);
    const catalog = res.body.categories.find((c: any) => c.id === 'catalog');
    expect(catalog.count).toBe(2);
    const orders = res.body.categories.find((c: any) => c.id === 'orders');
    expect(orders.count).toBe(1);
  });

  it('scopes category, action, date and search filters to the signed-in user', async () => {
    const res = await request(app)
      .get('/api/activity?category=orders&q=order&from=2026-12-01&to=2026-12-31&page=2&limit=10')
      .set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(res.status).toBe(200);
    const where = dbMock.auditLog.findMany.mock.calls[0][0].where;
    expect(where.userId).toBe(USER_B);
    expect(where.action).toEqual({
      in: [
        'order_placed',
        'order_status_updated',
        'orders_exported',
        'outlet_created',
        'outlet_updated',
        'outlet_deleted',
        'outlets_imported',
        'staff_created',
        'staff_updated',
        'staff_deleted',
        'task_master_created',
        'task_master_updated',
        'task_master_deleted',
        'complaint_master_created',
        'complaint_master_updated',
        'complaint_master_deleted',
        'deal_created',
        'deal_updated',
        'deal_deleted',
      ],
    });
    expect(where.createdAt.gte.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(where.createdAt.lte.toISOString()).toBe('2026-12-31T18:29:59.999Z');
    expect(where.OR).toEqual([
      { action: { contains: 'order', mode: 'insensitive' } },
      { resourceType: { contains: 'order', mode: 'insensitive' } },
    ]);
    expect(dbMock.auditLog.findMany.mock.calls[0][0]).toMatchObject({ skip: 10, take: 10 });

    const actionFilter = await request(app)
      .get('/api/activity?action=user_login')
      .set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(actionFilter.status).toBe(200);
    expect(dbMock.auditLog.findMany.mock.calls[1][0].where).toMatchObject({ userId: USER_B, action: 'user_login' });
  });

  it('rejects unknown categories and invalid dates', async () => {
    const badCat = await request(app).get('/api/activity?category=salaries').set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(badCat.status).toBe(400);
    const badDate = await request(app).get('/api/activity?from=nope').set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(badDate.status).toBe(400);
    expect(dbMock.auditLog.findMany).not.toHaveBeenCalled();
  });

  it('drops rows that do not belong to the signed-in user even if a query returns them', async () => {
    dbMock.auditLog.findMany.mockResolvedValueOnce([
      ...ROWS,
      { ...ROWS[0], id: 'foreign', userId: USER_A },
    ]);
    const res = await request(app).get('/api/activity').set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(res.status).toBe(200);
    expect(res.body.entries.map((e: any) => e.id)).toEqual(['e1', 'e2', 'e3']);
    expect(res.body.entries.some((e: any) => e.id === 'foreign')).toBe(false);
  });
});

describe('GET /api/activity/logins', () => {
  it("returns only the signed-in user's own login records with totals", async () => {
    dbMock.auditLog.count
      .mockResolvedValueOnce(5) // total
      .mockResolvedValueOnce(1) // today
      .mockResolvedValueOnce(3); // last 7 days
    dbMock.auditLog.findMany.mockResolvedValue([
      {
        id: 'l1',
        userId: USER_B,
        details: { method: 'password', email: 'komal@shop.in' },
        ipAddress: '1.2.3.4',
        userAgent: 'Chrome',
        createdAt: new Date('2026-12-29T08:00:00.000Z'),
      },
      {
        id: 'foreign',
        userId: USER_A,
        details: { method: 'password' },
        createdAt: new Date('2026-12-29T07:00:00.000Z'),
      },
    ]);

    const res = await request(app).get('/api/activity/logins?limit=10').set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(res.status).toBe(200);
    const where = dbMock.auditLog.findMany.mock.calls[0][0].where;
    expect(where).toEqual({ userId: USER_B, action: 'user_login' });
    expect(dbMock.auditLog.count.mock.calls[0][0]).toEqual({ where: { userId: USER_B, action: 'user_login' } });
    expect(res.body).toMatchObject({
      total: 5,
      todayLogins: 1,
      last7DaysLogins: 3,
      lastLoginAt: '2026-12-29T09:00:00.000Z',
    });
    expect(res.body.records).toHaveLength(1);
    expect(res.body.records[0]).toMatchObject({ id: 'l1', method: 'password', ipAddress: '1.2.3.4' });
  });

  it('returns honest zero totals when no sign-ins are recorded', async () => {
    dbMock.auditLog.count.mockReset();
    dbMock.auditLog.count.mockResolvedValue(0);
    dbMock.auditLog.findMany.mockResolvedValue([]);
    dbMock.auditLog.findFirst.mockResolvedValue(null);
    const res = await request(app).get('/api/activity/logins').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      records: [],
      total: 0,
      todayLogins: 0,
      last7DaysLogins: 0,
      lastLoginAt: null,
    });
    expect(res.body.trackingNote).toMatch(/No sign-ins/);
  });
});
