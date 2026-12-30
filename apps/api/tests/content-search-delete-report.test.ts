import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => {
  const dbMock: any = {
    contentItem: {
      findMany: vi.fn(),
      count: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    contentTopic: { findMany: vi.fn() },
    approval: { deleteMany: vi.fn(), updateMany: vi.fn() },
    generatedMedia: { deleteMany: vi.fn() },
    contentVersion: { deleteMany: vi.fn() },
    socialAccount: { findMany: vi.fn() },
    lead: { findMany: vi.fn() },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  };
  dbMock.$transaction.mockImplementation(async (cb: any) => cb(dbMock));
  return { dbMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));

import { env } from '../src/config';
import contentRouter from '../src/modules/content/routes';

function tokenFor(role = 'owner') {
  return jwt.sign(
    { userId: 'user-1', email: 'owner@riteshenterprises.in', role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

const app = express();
app.use(express.json());
app.use('/api/content', contentRouter);

const ITEM_ID = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.$transaction.mockImplementation(async (cb: any) => cb(dbMock));
  dbMock.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  dbMock.approval.deleteMany.mockResolvedValue({ count: 1 });
  dbMock.approval.updateMany.mockResolvedValue({ count: 1 });
  dbMock.generatedMedia.deleteMany.mockResolvedValue({ count: 0 });
  dbMock.contentVersion.deleteMany.mockResolvedValue({ count: 1 });
  dbMock.contentItem.delete.mockResolvedValue({ id: ITEM_ID });
});

describe('GET /api/content/items search + topic filter', () => {
  it('adds a case-insensitive OR filter across title, topic and version text alongside existing filters', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([{ id: 'item-1', title: 'MargERP billing' }]);
    dbMock.contentItem.count.mockResolvedValue(1);

    const res = await request(app)
      .get('/api/content/items?search=Billing&status=draft&page=1')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    const args = dbMock.contentItem.findMany.mock.calls[0][0];
    expect(args.where.status).toBe('DRAFT');
    expect(Array.isArray(args.where.AND)).toBe(true);
    const or = args.where.AND[0].OR;
    expect(or[0]).toEqual({ title: { contains: 'Billing', mode: 'insensitive' } });
    expect(or.some((c: any) => c.topic?.title?.contains === 'Billing')).toBe(true);
    expect(or.some((c: any) => c.versions?.some?.caption?.contains === 'Billing')).toBe(true);
    expect(dbMock.contentItem.count).toHaveBeenCalledWith({ where: args.where });
  });

  it('supports q alias and topicId=none for standalone content', async () => {
    dbMock.contentItem.findMany.mockResolvedValue([]);
    dbMock.contentItem.count.mockResolvedValue(0);

    const res = await request(app)
      .get('/api/content/items?q=offer&topicId=none')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    const args = dbMock.contentItem.findMany.mock.calls[0][0];
    expect(args.where.topicId).toBeNull();
    expect(args.where.AND[0].OR[0]).toEqual({ title: { contains: 'offer', mode: 'insensitive' } });
  });
});

describe('DELETE /api/content/items/:id', () => {
  it('archives content that has publish history instead of deleting it', async () => {
    dbMock.contentItem.findUnique.mockResolvedValue({
      id: ITEM_ID,
      title: 'Live post',
      createdBy: 'user-1',
      status: 'PUBLISHED',
      publishedContent: [{ id: 'pc-1', status: 'PUBLISHED', externalPostId: 'fb_1' }],
    });
    dbMock.contentItem.update.mockResolvedValue({ id: ITEM_ID, status: 'ARCHIVED' });

    const res = await request(app)
      .delete(`/api/content/items/${ITEM_ID}`)
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(false);
    expect(res.body.archived).toBe(true);
    expect(res.body.item.status).toBe('ARCHIVED');
    expect(dbMock.contentItem.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ITEM_ID }, data: expect.objectContaining({ status: 'ARCHIVED' }) })
    );
    expect(dbMock.$transaction).not.toHaveBeenCalled();
    expect(dbMock.approval.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { contentItemId: ITEM_ID, decision: 'PENDING' } })
    );
    expect(dbMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'content_archive' }) })
    );
  });

  it('hard-deletes a draft that was never published (children first)', async () => {
    dbMock.contentItem.findUnique.mockResolvedValue({
      id: ITEM_ID,
      title: 'Draft post',
      createdBy: 'user-1',
      format: 'image_post',
      topicId: null,
      status: 'DRAFT',
      publishedContent: [],
    });

    const res = await request(app)
      .delete(`/api/content/items/${ITEM_ID}`)
      .set('Authorization', `Bearer ${tokenFor('marketer')}`);

    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(true);
    expect(res.body.archived).toBe(false);
    expect(dbMock.approval.deleteMany).toHaveBeenCalledWith({ where: { contentItemId: ITEM_ID } });
    expect(dbMock.generatedMedia.deleteMany).toHaveBeenCalledWith({ where: { contentItemId: ITEM_ID } });
    expect(dbMock.contentVersion.deleteMany).toHaveBeenCalledWith({ where: { contentItemId: ITEM_ID } });
    expect(dbMock.contentItem.delete).toHaveBeenCalledWith({ where: { id: ITEM_ID } });
    expect(dbMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'content_delete' }) })
    );
  });

  it('returns 404 when the item does not exist', async () => {
    dbMock.contentItem.findUnique.mockResolvedValue(null);
    const res = await request(app)
      .delete(`/api/content/items/${ITEM_ID}`)
      .set('Authorization', `Bearer ${tokenFor()}`);
    expect(res.status).toBe(404);
  });
});

describe('GET /api/content/schedule/report', () => {
  it('builds day-wise live/failed/views/leads report and summary counts', async () => {
    const future = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const publishedAt = new Date('2026-12-26T06:48:00.000Z');
    // Keep the overdue fixture in the past without landing on the same calendar
    // day as the fixed publishedAt fixture (which changes with the run date).
    const pastDue = new Date(publishedAt.getTime() - 2 * 24 * 60 * 60 * 1000);
    dbMock.contentItem.findMany.mockResolvedValue([
      {
        id: 'ci-live',
        title: 'Live post',
        status: 'PUBLISHED',
        scheduledFor: publishedAt,
        publishedAt,
        topic: { id: 't1', title: 'Topic A' },
        publishedContent: [
          {
            id: 'pc-fb',
            status: 'PUBLISHED',
            externalPostId: 'fb_1',
            metrics: [{ views: 120, reach: 100, engagement: 15, clicks: 5, metricDate: publishedAt }],
          },
          { id: 'pc-ig', status: 'FAILED', externalPostId: null, metrics: [] },
        ],
      },
      {
        id: 'ci-upcoming',
        title: 'Upcoming post',
        status: 'APPROVED',
        scheduledFor: future,
        publishedAt: null,
        topic: null,
        publishedContent: [],
      },
      {
        id: 'ci-due',
        title: 'Due post',
        status: 'DRAFT',
        scheduledFor: pastDue,
        publishedAt: null,
        topic: null,
        publishedContent: [],
      },
    ]);
    dbMock.contentItem.count.mockResolvedValue(7);
    dbMock.lead.findMany.mockResolvedValue([
      { id: 'lead-1', sourcePostId: 'fb_1', createdAt: publishedAt },
    ]);

    const res = await request(app)
      .get('/api/content/schedule/report')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({
      live: 1,
      upcoming: 1,
      duePending: 1,
      livePosts: 1,
      failedPosts: 1,
      unscheduled: 7,
    });
    const liveDay = res.body.days.find((d: any) => d.date === '2026-12-26');
    expect(liveDay).toMatchObject({
      scheduled: 1,
      published: 1,
      livePosts: 1,
      failedPosts: 1,
      views: 120,
      reach: 100,
      engagement: 15,
      clicks: 5,
      leads: 1,
    });
    const liveEntry = res.body.items.find((i: any) => i.id === 'ci-live');
    expect(liveEntry.bucket).toBe('live');
    expect(liveEntry.views).toBe(120);
    expect(liveEntry.leads).toBe(1);
    expect(res.body.items.find((i: any) => i.id === 'ci-upcoming').bucket).toBe('upcoming');
    expect(res.body.items.find((i: any) => i.id === 'ci-due').bucket).toBe('due');
  });
});
