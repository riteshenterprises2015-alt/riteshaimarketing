import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => {
  const dbMock: any = {
    contentTopic: {
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    contentItem: { updateMany: vi.fn() },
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

const TOPIC_ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.$transaction.mockImplementation(async (cb: any) => cb(dbMock));
  dbMock.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  dbMock.contentItem.updateMany.mockResolvedValue({ count: 2 });
  dbMock.contentTopic.delete.mockResolvedValue({ id: TOPIC_ID });
});

describe('PATCH /api/content/topics/:id', () => {
  it('updates editable topic fields and logs an audit entry', async () => {
    dbMock.contentTopic.findUnique.mockResolvedValue({ id: TOPIC_ID, title: 'Old title', createdBy: 'user-1' });
    dbMock.contentTopic.update.mockResolvedValue({
      id: TOPIC_ID,
      title: 'GST billing questions',
      category: 'customer_problem',
      isActive: false,
    });

    const res = await request(app)
      .patch(`/api/content/topics/${TOPIC_ID}`)
      .set('Authorization', `Bearer ${tokenFor('marketer')}`)
      .send({
        title: 'GST billing questions',
        category: 'customer_problem',
        description: 'Common GST billing doubts',
        keywords: ['GST', 'Billing'],
        is_active: false,
      });

    expect(res.status).toBe(200);
    expect(res.body.topic).toMatchObject({ id: TOPIC_ID, title: 'GST billing questions' });
    expect(dbMock.contentTopic.update).toHaveBeenCalledWith({
      where: { id: TOPIC_ID },
      data: {
        title: 'GST billing questions',
        category: 'customer_problem',
        description: 'Common GST billing doubts',
        keywords: ['GST', 'Billing'],
        isActive: false,
      },
    });
    expect(dbMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'content_topic_updated',
          resourceType: 'content_topic',
          resourceId: TOPIC_ID,
        }),
      })
    );
  });

  it('returns 404 for an unknown topic, 400 for an empty payload and 403 for viewers', async () => {
    dbMock.contentTopic.findUnique.mockResolvedValue(null);
    const missing = await request(app)
      .patch('/api/content/topics/22222222-2222-4222-8222-222222222222')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ title: 'Nope' });
    expect(missing.status).toBe(404);

    dbMock.contentTopic.findUnique.mockResolvedValue({ id: TOPIC_ID, title: 'Old title', createdBy: 'user-1' });
    const empty = await request(app)
      .patch(`/api/content/topics/${TOPIC_ID}`)
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({});
    expect(empty.status).toBe(400);
    expect(dbMock.contentTopic.update).not.toHaveBeenCalled();

    const forbidden = await request(app)
      .patch(`/api/content/topics/${TOPIC_ID}`)
      .set('Authorization', `Bearer ${tokenFor('viewer')}`)
      .send({ title: 'Blocked' });
    expect(forbidden.status).toBe(403);
  });
});

describe('DELETE /api/content/topics/:id', () => {
  it('unlinks linked content to Standalone, deletes the topic and reports the count', async () => {
    dbMock.contentTopic.findUnique.mockResolvedValue({ id: TOPIC_ID, title: 'GST billing', createdBy: 'user-1' });

    const res = await request(app)
      .delete(`/api/content/topics/${TOPIC_ID}`)
      .set('Authorization', `Bearer ${tokenFor('admin')}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      deleted: true,
      id: TOPIC_ID,
      unlinkedContent: 2,
    });
    expect(res.body.message).toContain('Standalone');
    expect(dbMock.$transaction).toHaveBeenCalledTimes(1);
    expect(dbMock.contentItem.updateMany).toHaveBeenCalledWith({
      where: { topicId: TOPIC_ID, createdBy: 'user-1' },
      data: { topicId: null },
    });
    expect(dbMock.contentTopic.delete).toHaveBeenCalledWith({ where: { id: TOPIC_ID } });
    expect(dbMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'content_topic_deleted',
          resourceId: TOPIC_ID,
          details: { title: 'GST billing', unlinkedContent: 2 },
        }),
      })
    );
  });

  it('returns 404 when the topic does not exist and never deletes', async () => {
    dbMock.contentTopic.findUnique.mockResolvedValue(null);
    const res = await request(app)
      .delete('/api/content/topics/33333333-3333-4333-8333-333333333333')
      .set('Authorization', `Bearer ${tokenFor()}`);
    expect(res.status).toBe(404);
    expect(dbMock.$transaction).not.toHaveBeenCalled();
    expect(dbMock.contentTopic.delete).not.toHaveBeenCalled();
  });

  it('rejects viewers with 403', async () => {
    const res = await request(app)
      .delete(`/api/content/topics/${TOPIC_ID}`)
      .set('Authorization', `Bearer ${tokenFor('viewer')}`);
    expect(res.status).toBe(403);
  });
});
