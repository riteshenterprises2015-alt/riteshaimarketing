import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock, expireMock } = vi.hoisted(() => {
  const dbMock: any = {
    approval: {
      findMany: vi.fn(),
      groupBy: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  };
  return { dbMock, expireMock: vi.fn() };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/services/whatsapp', () => ({
  whatsAppService: { expireStaleApprovals: expireMock },
}));
vi.mock('../src/services/content-approval', () => ({
  computeApprovalAuthorizationExpiry: vi.fn(),
}));

import { env } from '../src/config';
import approvalsRouter from '../src/modules/approvals/routes';

function tokenFor(role = 'owner') {
  return jwt.sign(
    { userId: 'user-1', email: 'owner@riteshenterprises.in', role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

const app = express();
app.use(express.json());
app.use('/api/approvals', approvalsRouter);

beforeEach(() => {
  vi.clearAllMocks();
  expireMock.mockResolvedValue(0);
});

describe('GET /api/approvals/pending counts', () => {
  it('returns pending approvals plus decision counts across the approval history', async () => {
    dbMock.approval.findMany.mockResolvedValue([
      { id: 'ap-1', decision: 'PENDING', contentItem: { id: 'ci-1', title: 'Post 1' } },
      { id: 'ap-2', decision: 'PENDING', contentItem: { id: 'ci-2', title: 'Post 2' } },
    ]);
    dbMock.approval.groupBy.mockResolvedValue([
      { decision: 'APPROVED', _count: { _all: 5 } },
      { decision: 'REJECTED', _count: { _all: 2 } },
      { decision: 'MODIFICATION_REQUESTED', _count: { _all: 1 } },
      { decision: 'EXPIRED', _count: { _all: 3 } },
    ]);

    const res = await request(app)
      .get('/api/approvals/pending')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body.approvals).toHaveLength(2);
    expect(res.body.counts).toEqual({
      pending: 2,
      approved: 5,
      rejected: 2,
      modificationRequested: 1,
      expired: 3,
    });
    expect(expireMock).toHaveBeenCalledTimes(1);
    // Decision counts are scoped to the signed-in user's own content.
    expect(dbMock.approval.groupBy).toHaveBeenCalledWith({
      by: ['decision'],
      where: { contentItem: { createdBy: 'user-1' } },
      _count: { _all: true },
    });
    // Pending list is scoped to the signed-in user's own content too.
    const findArg = dbMock.approval.findMany.mock.calls[0][0];
    expect(findArg.where.contentItem).toEqual({ createdBy: 'user-1' });
  });

  it('keeps counts at zero when no approval history exists yet', async () => {
    dbMock.approval.findMany.mockResolvedValue([]);
    dbMock.approval.groupBy.mockResolvedValue([]);

    const res = await request(app)
      .get('/api/approvals/pending')
      .set('Authorization', `Bearer ${tokenFor('marketer')}`);

    expect(res.status).toBe(200);
    expect(res.body.approvals).toEqual([]);
    expect(res.body.counts).toEqual({
      pending: 0,
      approved: 0,
      rejected: 0,
      modificationRequested: 0,
      expired: 0,
    });
  });
});
