import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => ({
  dbMock: {
    auditLog: {
      count: vi.fn(),
      findMany: vi.fn(),
      groupBy: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
    user: { findMany: vi.fn(), count: vi.fn() },
    contentItem: { findMany: vi.fn(), groupBy: vi.fn(), count: vi.fn(), findFirst: vi.fn() },
    publishedContent: { findMany: vi.fn() },
    order: { findMany: vi.fn(), groupBy: vi.fn() },
    businessProfile: { findMany: vi.fn() },
    socialAccount: { findMany: vi.fn() },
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
    { userId: 'user-owner', email: 'owner@riteshenterprises.in', role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

const OWNER_ID = 'user-owner';
const MARKETER_ID = 'user-komal';

beforeEach(() => {
  vi.clearAllMocks();

  dbMock.user.findMany.mockResolvedValue([
    { id: OWNER_ID, email: 'owner@riteshenterprises.in', fullName: 'Ritesh', role: 'OWNER', isActive: true, phone: null, createdAt: new Date('2026-12-22T00:00:00Z') },
    { id: MARKETER_ID, email: 'komal@example.com', fullName: 'Komal', role: 'MARKETER', isActive: true, phone: null, createdAt: new Date('2026-12-23T00:00:00Z') },
  ]);
  dbMock.user.count.mockResolvedValue(2);

  dbMock.auditLog.groupBy.mockResolvedValue([
    { userId: OWNER_ID, _count: { _all: 6 }, _max: { createdAt: new Date('2026-12-29T09:00:00Z') } },
  ]);
  dbMock.auditLog.findMany.mockResolvedValue([
    {
      id: 'login-1',
      userId: OWNER_ID,
      details: { method: 'password', email: 'owner@riteshenterprises.in', fullName: 'Ritesh', role: 'OWNER' },
      ipAddress: '203.0.113.5',
      userAgent: 'Mozilla/5.0 Test',
      createdAt: new Date('2026-12-29T09:00:00Z'),
    },
  ]);
  dbMock.auditLog.count
    .mockResolvedValueOnce(7) // total logins
    .mockResolvedValueOnce(2) // today
    .mockResolvedValueOnce(5); // last 7 days
  dbMock.auditLog.findFirst.mockResolvedValue({ createdAt: new Date('2026-12-28T07:00:00Z') });
  dbMock.auditLog.findUnique.mockResolvedValue({
    createdAt: new Date(),
    details: {
      ranAt: new Date(Date.now() - 60_000).toISOString(),
      finishedAt: new Date(Date.now() - 60_000).toISOString(),
      trigger: 'cron',
      durationMs: 120,
      due: 1,
      repairedVersions: 0,
      counts: { published: 1, failed: 0, alreadyPublished: 0, skipped: 0 },
      published: [],
      skipped: [],
      error: null,
    },
  });
  dbMock.auditLog.findMany.mockImplementation(async (args: any) => {
    if (args?.where?.action === 'scheduled_publish_run') {
      return [
        {
          createdAt: new Date(),
          details: { trigger: 'app', due: 1, counts: { published: 1, failed: 0, skipped: 0 }, published: [], skipped: [], error: null },
        },
      ];
    }
    return [
      {
        id: 'login-1',
        userId: OWNER_ID,
        details: { method: 'password', email: 'owner@riteshenterprises.in', fullName: 'Ritesh', role: 'OWNER' },
        ipAddress: '203.0.113.5',
        userAgent: 'Mozilla/5.0 Test',
        createdAt: new Date('2026-12-29T09:00:00Z'),
      },
    ];
  });
  dbMock.auditLog.deleteMany.mockResolvedValue({ count: 7 });
  dbMock.auditLog.create.mockResolvedValue({});

  dbMock.contentItem.findMany.mockResolvedValue([
    {
      id: 'item-1',
      title: 'Scheduled image post',
      format: 'IMAGE',
      status: 'DRAFT',
      targetPlatforms: ['facebook', 'instagram'],
      targetUrl: null,
      scheduledFor: new Date(Date.now() - 10 * 60_000),
      publishedAt: null,
      createdAt: new Date('2026-12-29T08:00:00Z'),
      updatedAt: new Date('2026-12-29T08:30:00Z'),
      createdBy: OWNER_ID,
      creator: { id: OWNER_ID, email: 'owner@riteshenterprises.in', fullName: 'Ritesh', role: 'OWNER' },
      versions: [],
      media: [{ id: 'media-1', mediaType: 'IMAGE', fileUrl: 'https://riteshe-api.vercel.app/api/media/public/media-1', createdAt: new Date() }],
      publishedContent: [],
      _count: { versions: 0, media: 1, publishedContent: 0 },
    },
    {
      id: 'item-2',
      title: 'Instagram without media',
      format: 'TEXT',
      status: 'APPROVED',
      targetPlatforms: ['instagram'],
      targetUrl: null,
      scheduledFor: new Date(Date.now() + 60 * 60_000),
      publishedAt: null,
      createdAt: new Date('2026-12-29T08:00:00Z'),
      updatedAt: new Date('2026-12-29T08:10:00Z'),
      createdBy: MARKETER_ID,
      creator: { id: MARKETER_ID, email: 'komal@example.com', fullName: 'Komal', role: 'MARKETER' },
      versions: [{ id: 'ver-k1', versionNumber: 1, caption: 'Only text', createdAt: new Date() }],
      media: [],
      publishedContent: [],
      _count: { versions: 1, media: 0, publishedContent: 0 },
    },
  ]);
  dbMock.contentItem.groupBy.mockImplementation(async (args: any) => {
    if (args?.by?.includes('createdBy')) {
      return [
        { createdBy: OWNER_ID, status: 'PUBLISHED', _count: { _all: 2 } },
        { createdBy: OWNER_ID, status: 'DRAFT', _count: { _all: 1 } },
      ];
    }
    return [
      { status: 'PUBLISHED', _count: { _all: 3 } },
      { status: 'DRAFT', _count: { _all: 1 } },
    ];
  });
  dbMock.contentItem.count.mockResolvedValueOnce(1).mockResolvedValueOnce(1);
  dbMock.contentItem.findFirst.mockResolvedValue({
    id: 'item-2',
    title: 'Instagram without media',
    scheduledFor: new Date(Date.now() + 60 * 60_000),
  });

  dbMock.publishedContent.findMany.mockResolvedValue([
    {
      id: 'pub-1',
      platform: 'facebook',
      publishedAt: new Date('2026-12-29T08:47:00Z'),
      externalUrl: 'https://facebook.com/post/1',
      contentItemId: 'item-pub',
      contentItem: { title: 'Published post' },
    },
  ]);

  dbMock.order.findMany.mockImplementation(async (args: any) => {
    if (args?.select) {
      return [
        {
          orderNo: 'ORD-20261229-FB9905',
          customerName: 'mahavir kirana',
          customerPhone: '12345678',
          customerEmail: null,
          subtotal: 500,
          status: 'PENDING',
          createdAt: new Date('2026-12-29T10:54:21Z'),
        },
      ];
    }
    return [
      {
        id: 'order-1',
        orderNo: 'ORD-20261229-FB9905',
        ownerId: OWNER_ID,
        profileSlug: 'ritesh-enterprises',
        status: 'PENDING',
        statusDate: null,
        remark: '',
        customerName: 'mahavir kirana',
        customerPhone: '12345678',
        customerEmail: null,
        customerAddress: 'Main market',
        note: 'Deliver in evening',
        orderDate: new Date('2026-12-29T10:54:21Z'),
        createdAt: new Date('2026-12-29T10:54:21Z'),
        updatedAt: new Date('2026-12-29T10:54:21Z'),
        subtotal: 500,
        totalItems: 1,
        totalQuantity: 2,
        items: [
          {
            id: 'oi-1',
            productIndex: 0,
            name: 'Margerp Pharmacy Software',
            company: 'Marg',
            category: 'Software',
            details: 'Billing',
            priceLabel: '₹250',
            mrpLabel: '₹300',
            unitPrice: 250,
            quantity: 2,
            lineTotal: 500,
            photoUrl: '',
          },
        ],
      },
    ];
  });
  dbMock.order.groupBy.mockResolvedValueOnce([
    { status: 'PENDING', _count: { _all: 1 }, _sum: { subtotal: 500 } },
  ]).mockResolvedValueOnce([
    { ownerId: OWNER_ID, _count: { _all: 1 }, _sum: { subtotal: 500 } },
  ]);

  dbMock.businessProfile.findMany.mockResolvedValue([
    {
      id: 'profile-1',
      userId: null,
      businessName: 'Ritesh Enterprises',
      businessType: 'Software',
      address: 'Indore',
      location: 'Indore',
      phone: '9876543210',
      email: null,
      website: null,
      description: null,
      logoUrl: null,
      items: JSON.stringify([
        { name: 'Margerp Pharmacy Software', company: 'Marg', category: 'Software', price: '₹250', mrp: '₹300', photoUrl: '' },
      ]),
      publicProfile: JSON.stringify({ slug: 'ritesh-enterprises', catalog: { theme: 'gadget-neon', acceptOrders: true } }),
      updatedAt: new Date('2026-12-29T10:00:00Z'),
    },
  ]);
  // In case the serializer expects a raw `items` array instead of JSON text.
  dbMock.businessProfile.findMany.mockResolvedValue([
    {
      id: 'profile-1',
      userId: null,
      businessName: 'Ritesh Enterprises',
      items: [{ name: 'Margerp Pharmacy Software', company: 'Marg', category: 'Software', price: '₹250', mrp: '₹300', photoUrl: '' }],
      publicProfile: { slug: 'ritesh-enterprises', catalog: { theme: 'gadget-neon', acceptOrders: true } },
      updatedAt: new Date('2026-12-29T10:00:00Z'),
    },
  ]);

  dbMock.socialAccount.findMany.mockResolvedValue([
    { id: 'acc-fb', userId: OWNER_ID, platform: 'facebook', accountName: 'Ritesh Enterprises', isActive: true, updatedAt: new Date() },
    { id: 'acc-ig', userId: OWNER_ID, platform: 'instagram', accountName: 'ritesh.enterprises', isActive: true, updatedAt: new Date() },
  ]);
});

describe('GET /api/admin/overview', () => {
  it('requires authentication and blocks non-admin roles', async () => {
    const unauth = await request(app).get('/api/admin/overview');
    expect(unauth.status).toBe(401);

    for (const role of ['MARKETER', 'VIEWER'] as const) {
      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${tokenFor(role)}`);
      expect(res.status).toBe(403);
    }
    expect(dbMock.user.findMany).not.toHaveBeenCalled();
  });

  it('returns the all-in-one owner payload with honest auto-publish diagnosis and no-store cache', async () => {
    const res = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');

    expect(res.body.users).toMatchObject({ total: 2, active: 2 });
    expect(res.body.users.list[0]).toMatchObject({
      id: OWNER_ID,
      role: 'OWNER',
      loginCount: 6,
      orderCount: 1,
      contentCount: 3,
      publishedContentCount: 2,
      scheduledContentCount: 1,
      connectedPlatforms: ['facebook', 'instagram'],
    });
    expect(res.body.customers).toMatchObject({ registeredUsers: 2, orderCustomersCount: 1 });
    expect(res.body.customers.list[0]).toMatchObject({ name: 'mahavir kirana', phone: '12345678', ordersCount: 1 });

    expect(res.body.orders.summary).toMatchObject({ total: 1, totalValue: 500, pending: 1, pendingValue: 500 });
    expect(res.body.orders.list[0]).toMatchObject({
      orderNo: 'ORD-20261229-FB9905',
      customerName: 'mahavir kirana',
      customerPhone: '12345678',
      customerAddress: 'Main market',
      note: 'Deliver in evening',
    });
    expect(res.body.orders.list[0].items[0]).toMatchObject({ name: 'Margerp Pharmacy Software', quantity: 2 });

    expect(res.body.products.total).toBe(1);
    expect(res.body.products.list[0]).toMatchObject({
      name: 'Margerp Pharmacy Software',
      profileSlug: 'ritesh-enterprises',
      catalogPath: '/business/ritesh-enterprises/catalog',
    });

    // Content waiting to publish, with real blockers.
    expect(res.body.content.summary).toMatchObject({
      published: 3,
      unpublished: 2,
      dueNow: 1,
      scheduledUpcoming: 1,
      blocked: 1,
    });
    const dueItem = res.body.content.unpublished.find((c: any) => c.id === 'item-1');
    expect(dueItem).toMatchObject({ due: true, willAutoPublish: true, stage: 'due' });
    expect(dueItem.hardBlockers).toEqual([]);
    expect(dueItem.warnings.join(' ')).toContain('No content version yet');
    const igItem = res.body.content.unpublished.find((c: any) => c.id === 'item-2');
    expect(igItem.willAutoPublish).toBe(false);
    expect(igItem.stage).toBe('blocked');
    expect(igItem.hardBlockers.join(' ')).toContain('Instagram needs an uploaded image or video');
    expect(igItem.hardBlockers.join(' ')).toContain('No active Instagram account is connected');

    // Scheduler heartbeat + history are surfaced, not hidden.
    expect(res.body.autoPublish.status).toBe('healthy');
    expect(res.body.autoPublish.lastRun).toMatchObject({ trigger: 'cron', due: 1 });
    expect(res.body.autoPublish.recentRuns[0]).toMatchObject({ trigger: 'app', due: 1 });
    expect(res.body.autoPublish.nextScheduled).toMatchObject({ id: 'item-2' });
    expect(res.body.autoPublish.triggers.length).toBeGreaterThanOrEqual(3);

    // Login records summary (English note, same tracking semantics).
    expect(res.body.logins.summary).toMatchObject({ totalLogins: 7, uniqueUsers: 1, todayLogins: 2, last7DaysLogins: 5 });
    expect(res.body.logins.note).toContain('Tracking');
    expect(res.body.logins.recent[0]).toMatchObject({ id: 'login-1', ipAddress: '203.0.113.5' });
    expect(res.body.permissions).toEqual({ canClearLoginRecords: true });
  });

  it('marks admins as unable to clear login records but still shows the overview', async () => {
    const res = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${tokenFor('ADMIN')}`);
    expect(res.status).toBe(200);
    expect(res.body.permissions).toEqual({ canClearLoginRecords: false });
  });
});

describe('DELETE /api/admin/login-records', () => {
  it('requires an explicit confirm flag', async () => {
    const res = await request(app)
      .delete('/api/admin/login-records')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({});
    expect(res.status).toBe(400);
    expect(dbMock.auditLog.deleteMany).not.toHaveBeenCalled();

    const resFalse = await request(app)
      .delete('/api/admin/login-records')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ confirm: false });
    expect(resFalse.status).toBe(400);
    expect(dbMock.auditLog.deleteMany).not.toHaveBeenCalled();
  });

  it('is Owner-only (admins and marketers are blocked)', async () => {
    for (const role of ['ADMIN', 'MARKETER'] as const) {
      const res = await request(app)
        .delete('/api/admin/login-records')
        .set('Authorization', `Bearer ${tokenFor(role)}`)
        .send({ confirm: true });
      expect(res.status).toBe(403);
    }
    expect(dbMock.auditLog.deleteMany).not.toHaveBeenCalled();
  });

  it('clears every user_login row and records the clear action in the audit log', async () => {
    const res = await request(app)
      .delete('/api/admin/login-records')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ confirm: true });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, cleared: 7 });
    expect(dbMock.auditLog.deleteMany).toHaveBeenCalledWith({ where: { action: 'user_login' } });
    const auditCall = dbMock.auditLog.create.mock.calls[0][0];
    expect(auditCall.data).toMatchObject({
      userId: 'user-owner',
      action: 'login_records_cleared',
      details: { cleared: 7 },
    });
  });
});
