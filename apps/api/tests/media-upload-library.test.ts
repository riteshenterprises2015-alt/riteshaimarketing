import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';

const { dbMock, contentApprovalMock } = vi.hoisted(() => {
  const dbMock: any = {
    integrationConfig: { findUnique: vi.fn() },
    generatedMedia: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    mediaBlob: { create: vi.fn() },
    auditLog: { create: vi.fn() },
    contentItem: { findUnique: vi.fn(), findFirst: vi.fn() },
    contentVersion: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  };
  const contentApprovalMock = {
    ensureDraftRevisionForEdit: vi.fn(),
    invalidateContentApproval: vi.fn(),
  };
  return { dbMock, contentApprovalMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/services/content-approval', () => contentApprovalMock);

import { env } from '../src/config';
import mediaRouter from '../src/modules/media/routes';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 5, 6, 7, 8]);
const ITEM_ID = '33333333-3333-4333-8333-333333333333';
const VERSION_ID = '44444444-4444-4444-8444-444444444444';

function tokenFor(role: 'OWNER' | 'MARKETER' | 'VIEWER' = 'MARKETER') {
  return jwt.sign(
    { userId: 'user-1', email: 'marketer@riteshenterprises.in', role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

const app = express();
app.use(express.json());
app.use('/api/media', mediaRouter);

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.integrationConfig.findUnique.mockResolvedValue(null);
  dbMock.generatedMedia.create.mockImplementation(async ({ data }: any) => ({
    ...data,
    createdAt: new Date('2026-12-27T10:00:00.000Z'),
  }));
  dbMock.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  contentApprovalMock.invalidateContentApproval.mockResolvedValue(undefined);
  contentApprovalMock.ensureDraftRevisionForEdit.mockResolvedValue({ createdRevision: false, versionId: VERSION_ID });
});

describe('POST /api/media/upload (Media Library)', () => {
  it('stores uploads in the Media Library when content_item_id is omitted', async () => {
    const res = await request(app)
      .post('/api/media/upload')
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`)
      .attach('file', PNG_BYTES, { filename: 'shop-photo.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatch(/Media Library/i);
    expect(res.body.media).toMatchObject({
      contentItemId: null,
      contentVersionId: null,
      mediaType: 'IMAGE',
      provider: 'upload',
      status: 'READY',
      isUploaded: true,
      mimeType: 'image/png',
      originalName: 'shop-photo.png',
    });
    expect(res.body.url).toContain(`/api/media/public/${res.body.media.id}`);

    const createArg = dbMock.generatedMedia.create.mock.calls[0][0].data;
    expect(createArg.contentItemId).toBeNull();
    expect(createArg.contentVersionId).toBeNull();
    expect(createArg.blob.create.data.equals(PNG_BYTES)).toBe(true);

    // No content item → no revision, no approval invalidation.
    expect(dbMock.contentItem.findUnique).not.toHaveBeenCalled();
    expect(dbMock.contentItem.findFirst).not.toHaveBeenCalled();
    expect(contentApprovalMock.ensureDraftRevisionForEdit).not.toHaveBeenCalled();
    expect(contentApprovalMock.invalidateContentApproval).not.toHaveBeenCalled();

    const audit = dbMock.auditLog.create.mock.calls[0][0].data;
    expect(audit.action).toBe('media_upload');
    expect(audit.details.contentItemId).toBeNull();
  });

  it('accepts an empty content_item_id field as Media Library upload', async () => {
    const res = await request(app)
      .post('/api/media/upload')
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`)
      .field('content_item_id', '')
      .attach('file', PNG_BYTES, { filename: 'shop-photo.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(dbMock.generatedMedia.create.mock.calls[0][0].data.contentItemId).toBeNull();
  });

  it('still attaches and invalidates approval when content_item_id is provided', async () => {
    dbMock.contentItem.findFirst.mockResolvedValue({ id: ITEM_ID, title: 'Post', createdBy: 'user-1' });

    const res = await request(app)
      .post('/api/media/upload')
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`)
      .field('content_item_id', ITEM_ID)
      .attach('file', PNG_BYTES, { filename: 'post.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatch(/attached/i);
    const createArg = dbMock.generatedMedia.create.mock.calls[0][0].data;
    expect(createArg.contentItemId).toBe(ITEM_ID);
    expect(createArg.contentVersionId).toBe(VERSION_ID);
    expect(contentApprovalMock.ensureDraftRevisionForEdit).toHaveBeenCalledWith(ITEM_ID, 'user-1', 'media uploaded');
    expect(contentApprovalMock.invalidateContentApproval).toHaveBeenCalledWith(ITEM_ID, 'media uploaded', 'user-1');
  });

  it('rejects an invalid content_item_id', async () => {
    const res = await request(app)
      .post('/api/media/upload')
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`)
      .field('content_item_id', 'not-a-uuid')
      .attach('file', PNG_BYTES, { filename: 'post.png', contentType: 'image/png' });

    expect(res.status).toBe(400);
    expect(dbMock.generatedMedia.create).not.toHaveBeenCalled();
  });
});

describe('Media Library attach flow', () => {
  it('GET /api/media/library lists unlinked media', async () => {
    dbMock.generatedMedia.findMany.mockResolvedValue([
      {
        id: 'med-1',
        contentItemId: null,
        mediaType: 'IMAGE',
        provider: 'upload',
        status: 'READY',
        fileUrl: 'https://api.example/api/media/public/med-1',
        contentItem: null,
      },
    ]);

    const res = await request(app)
      .get('/api/media/library')
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`);

    expect(res.status).toBe(200);
    expect(res.body.media).toHaveLength(1);
    expect(res.body.media[0]).toMatchObject({ id: 'med-1', contentItemId: null });
  });

  it('POST /api/media/:id/attach links a library upload to a content item and clears approval', async () => {
    dbMock.generatedMedia.findUnique.mockResolvedValue({
      id: 'med-1',
      contentItemId: null,
      mediaType: 'IMAGE',
      provider: 'upload',
      status: 'READY',
      fileUrl: 'https://api.example/api/media/public/med-1',
      createdBy: 'user-1',
    });
    dbMock.contentItem.findFirst.mockResolvedValue({ id: ITEM_ID, title: 'Post', createdBy: 'user-1' });
    dbMock.generatedMedia.update.mockResolvedValue({
      id: 'med-1',
      contentItemId: ITEM_ID,
      contentItem: { id: ITEM_ID, title: 'Post', status: 'DRAFT' },
    });

    const res = await request(app)
      .post('/api/media/med-1/attach')
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`)
      .send({ content_item_id: ITEM_ID });

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/attached/i);
    expect(dbMock.generatedMedia.update).toHaveBeenCalledWith({
      where: { id: 'med-1' },
      data: { contentItemId: ITEM_ID, contentVersionId: VERSION_ID },
      include: { contentItem: { select: { id: true, title: true, status: true } } },
    });
    expect(contentApprovalMock.invalidateContentApproval).toHaveBeenCalledWith(ITEM_ID, 'new media attached', 'user-1');
  });

  it('returns 404 when attaching a missing media id', async () => {
    dbMock.generatedMedia.findUnique.mockResolvedValue(null);
    const res = await request(app)
      .post(`/api/media/${randomUUID()}/attach`)
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`)
      .send({ content_item_id: ITEM_ID });
    expect(res.status).toBe(404);
  });
});
