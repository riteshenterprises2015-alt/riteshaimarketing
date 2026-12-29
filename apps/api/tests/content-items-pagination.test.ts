import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => {
  const dbMock: any = {
    contentItem: { findMany: vi.fn(), count: vi.fn() },
    auditLog: { create: vi.fn() },
  };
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

const TOPIC_ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.contentItem.findMany.mockResolvedValue([{ id: 'item-1', title: 'Test item' }]);
  dbMock.contentItem.count.mockResolvedValue(45);
});

describe('GET /api/content/items pagination', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/content/items');
    expect(res.status).toBe(401);
    expect(dbMock.contentItem.findMany).not.toHaveBeenCalled();
  });

  it('keeps legacy callers working: no page param => no skip, default 200 limit, metadata included', async () => {
    const res = await request(app)
      .get('/api/content/items')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body).toMatchObject({
      total: 45,
      page: 1,
      limit: 200,
      totalPages: 1,
      hasMore: false,
    });
    const args = dbMock.contentItem.findMany.mock.calls[0][0];
    expect(args.skip).toBe(0);
    expect(args.take).toBe(200);
    expect(dbMock.contentItem.count).toHaveBeenCalledWith({
      where: { status: { not: 'ARCHIVED' }, createdBy: 'user-1' },
    });
  });

  it('paginates and forwards filters', async () => {
    const res = await request(app)
      .get(
        `/api/content/items?page=2&limit=10&status=draft&segment=fmcg&format=image_post&topicId=${TOPIC_ID}`
      )
      .set('Authorization', `Bearer ${tokenFor('marketer')}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      total: 45,
      page: 2,
      limit: 10,
      totalPages: 5,
      hasMore: true,
    });
    const args = dbMock.contentItem.findMany.mock.calls[0][0];
    expect(args.skip).toBe(10);
    expect(args.take).toBe(10);
    expect(args.where).toEqual({
      createdBy: 'user-1',
      status: 'DRAFT',
      topicId: TOPIC_ID,
      businessSegment: 'fmcg',
      format: 'image_post',
    });
    expect(dbMock.contentItem.count).toHaveBeenCalledWith({ where: args.where });
  });

  it('defaults to 20 per page when page is requested without limit', async () => {
    const res = await request(app)
      .get('/api/content/items?page=3')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 3, limit: 20, total: 45, totalPages: 3, hasMore: false });
    const args = dbMock.contentItem.findMany.mock.calls[0][0];
    expect(args.skip).toBe(40);
    expect(args.take).toBe(20);
  });

  it('clamps invalid page/limit values', async () => {
    const res = await request(app)
      .get('/api/content/items?page=0&limit=99999')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, limit: 500, totalPages: 1, hasMore: false });
    const args = dbMock.contentItem.findMany.mock.calls[0][0];
    expect(args.skip).toBe(0);
    expect(args.take).toBe(500);
  });
});
