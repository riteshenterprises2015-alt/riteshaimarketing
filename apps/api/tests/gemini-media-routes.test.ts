import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';

const { dbMock, contentApprovalMock } = vi.hoisted(() => {
  const dbMock: any = {
    integrationConfig: { findUnique: vi.fn() },
    generatedMedia: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    mediaBlob: { create: vi.fn() },
    auditLog: { create: vi.fn() },
    contentItem: { findUnique: vi.fn(), findFirst: vi.fn() },
    contentVersion: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  };
  const contentApprovalMock = { invalidateContentApproval: vi.fn() };
  return { dbMock, contentApprovalMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/services/content-approval', () => ({
  invalidateContentApproval: contentApprovalMock.invalidateContentApproval,
}));

import { env } from '../src/config';
import { encrypt } from '../src/lib/encryption';
import { FAL_MODELS } from '../src/services/fal';
import {
  GEMINI_IMAGE_MODELS,
  GEMINI_DEFAULT_IMAGE_MODEL,
  GEMINI_DEFAULT_TEXT_MODEL,
} from '../src/services/gemini';
import aiMediaRouter from '../src/modules/media/ai-routes';

const GEMINI_KEY = 'AIzaSyMEDIA_SECRET_KEY_1234567890';
const FAL_KEY = 'fal_test_secret_key_123456';
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7, 6, 5]);
const PNG_B64 = PNG_BYTES.toString('base64');
const UPDATED_AT = new Date('2026-12-27T10:00:00.000Z');

let integrationRows: Map<string, any>;
let mediaRows: any[];
let blobRows: any[];
let auditRows: any[];
let contentItems: Map<string, any>;
const savedEnv: Record<string, any> = {};

function setIntegrationKey(provider: 'gemini' | 'fal', apiKey: string) {
  integrationRows.set(provider, {
    id: `ic-${provider}`,
    provider,
    appId: provider,
    appSecretEncrypted: encrypt(JSON.stringify({ apiKey, savedAt: UPDATED_AT.toISOString() })),
    updatedAt: UPDATED_AT,
  });
}

function tokenFor(role: 'OWNER' | 'MARKETER' | 'VIEWER' = 'MARKETER') {
  return jwt.sign(
    { userId: 'user-1', email: 'user@riteshenterprises.in', role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function geminiImageOk(text = 'Poster ready.') {
  return jsonResponse({
    candidates: [
      {
        finishReason: 'STOP',
        content: {
          parts: [
            { text: 'internal thought', thought: true },
            { text },
            { inlineData: { mimeType: 'image/png', data: PNG_B64 } },
          ],
        },
      },
    ],
  });
}

function geminiError(message: string, status: string, reason: string, httpStatus: number) {
  return jsonResponse(
    { error: { code: httpStatus, message, status, details: [{ reason }] } },
    httpStatus
  );
}

const app = express();
app.use(express.json());
app.use('/api/media/ai', aiMediaRouter);

beforeEach(() => {
  integrationRows = new Map();
  mediaRows = [];
  blobRows = [];
  auditRows = [];
  contentItems = new Map();
  vi.clearAllMocks();

  for (const k of ['GEMINI_API_KEY', 'FAL_KEY']) {
    savedEnv[k] = (env as any)[k];
    (env as any)[k] = '';
  }

  dbMock.integrationConfig.findUnique.mockImplementation(async ({ where }: any) => {
    return integrationRows.get(where.provider) || null;
  });

  dbMock.generatedMedia.create.mockImplementation(async ({ data }: any) => {
    const now = new Date();
    const row = {
      id: randomUUID(),
      contentItemId: data.contentItemId ?? null,
      contentVersionId: data.contentVersionId ?? null,
      mediaType: data.mediaType,
      provider: data.provider,
      providerJobId: data.providerJobId ?? null,
      fileUrl: data.fileUrl,
      filePath: data.filePath ?? null,
      fileSize: data.fileSize ?? null,
      mimeType: data.mimeType ?? null,
      durationSeconds: null,
      width: null,
      height: null,
      status: data.status,
      errorMessage: null,
      metadata: data.metadata ?? null,
      createdAt: now,
      updatedAt: now,
      readyAt: null,
      createdBy: data.createdBy ?? null,
    };
    mediaRows.push(row);
    return { ...row, contentItem: null };
  });

  dbMock.generatedMedia.findUnique.mockImplementation(async ({ where }: any) => {
    const row = mediaRows.find((r) => r.id === where.id);
    if (!row) return null;
    const item = row.contentItemId ? contentItems.get(row.contentItemId) : null;
    return { ...row, contentItem: item ? { id: item.id, title: item.title, status: item.status } : null };
  });

  dbMock.generatedMedia.findMany.mockImplementation(async ({ where }: any) => {
    return mediaRows
      .filter((r) => {
        if (where?.provider?.in && !where.provider.in.includes(r.provider)) return false;
        if (where?.contentItemId && r.contentItemId !== where.contentItemId) return false;
        return true;
      })
      .map((r) => ({ ...r, contentItem: null }));
  });

  dbMock.generatedMedia.updateMany.mockImplementation(async ({ where, data }: any) => {
    let count = 0;
    for (const row of mediaRows) {
      if (row.id !== where.id) continue;
      if (where.status?.in && !where.status.in.includes(row.status)) continue;
      Object.assign(row, data, { updatedAt: new Date() });
      count++;
    }
    return { count };
  });

  dbMock.mediaBlob.create.mockImplementation(async ({ data }: any) => {
    const blob = { id: randomUUID(), mediaId: data.mediaId, data: data.data };
    blobRows.push(blob);
    return blob;
  });

  dbMock.auditLog.create.mockImplementation(async ({ data }: any) => {
    auditRows.push(data);
    return { id: `audit-${auditRows.length}`, ...data };
  });

  dbMock.contentItem.findUnique.mockImplementation(async ({ where }: any) => {
    return contentItems.get(where.id) || null;
  });
  dbMock.contentItem.findFirst.mockImplementation(async ({ where }: any) => {
    const item = contentItems.get(where.id) || null;
    if (!item) return null;
    if (where.createdBy && item.createdBy !== where.createdBy) return null;
    return item;
  });
  dbMock.contentVersion.findFirst.mockResolvedValue(null);

  dbMock.$transaction.mockImplementation(async (fn: any) => fn(dbMock));
  contentApprovalMock.invalidateContentApproval.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const [k, v] of Object.entries(savedEnv)) {
    (env as any)[k] = v;
  }
});

describe('GET /api/media/ai/models (fal + Gemini)', () => {
  it('reports both providers as not configured when no keys exist, and lists all models', async () => {
    const res = await request(app)
      .get('/api/media/ai/models')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(false);
    expect(res.body.source).toBe('none');
    expect(res.body.providers.fal).toMatchObject({ configured: false, source: 'none', updatedAt: null });
    expect(res.body.providers.gemini).toMatchObject({
      configured: false,
      source: 'none',
      updatedAt: null,
      textModel: GEMINI_DEFAULT_TEXT_MODEL,
      imageModel: GEMINI_DEFAULT_IMAGE_MODEL,
    });
    expect(res.body.providers.gemini.message).toMatch(/Social → Setup & Keys/i);
    expect(res.body.providers.fal.message).toMatch(/not configured/i);
    expect(res.body.messages.gemini).toMatch(/Google Gemini API key is not configured/i);

    const modelIds = res.body.models.map((m: any) => m.id);
    expect(modelIds).toEqual([...FAL_MODELS, ...GEMINI_IMAGE_MODELS].map((m) => m.id));
    const geminiModels = res.body.models.filter((m: any) => m.provider === 'gemini');
    expect(geminiModels).toHaveLength(GEMINI_IMAGE_MODELS.length);
    expect(geminiModels.every((m: any) => m.kind === 'image')).toBe(true);
    expect(geminiModels.find((m: any) => m.id === 'gemini-3.1-flash-image')).toMatchObject({
      defaultAspectRatio: '1:1',
      defaultResolution: '1K',
    });
    expect(JSON.stringify(res.body)).not.toContain(GEMINI_KEY);
  });

  it('reports Gemini-only as configured (DB key) while fal stays disconnected', async () => {
    setIntegrationKey('gemini', GEMINI_KEY);
    const res = await request(app)
      .get('/api/media/ai/models')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(true);
    expect(res.body.source).toBe('database');
    expect(res.body.providers.gemini).toMatchObject({
      configured: true,
      source: 'database',
      updatedAt: UPDATED_AT.toISOString(),
      imageModel: GEMINI_DEFAULT_IMAGE_MODEL,
    });
    expect(res.body.providers.fal.configured).toBe(false);
    expect(res.body.messages.gemini).toContain(GEMINI_DEFAULT_IMAGE_MODEL);
    expect(res.body.messages.gemini).toMatch(/verify connection/i);
    expect(res.body.message).toContain('Google Gemini API key is configured');
    expect(res.body.message).not.toContain('Google Gemini image generation is ready.');
    expect(res.body.message).not.toContain('fal.ai image & video generation is ready.');
    expect(JSON.stringify(res.body)).not.toContain(GEMINI_KEY);
  });

  it('reports fal-only as configured while Gemini stays disconnected', async () => {
    setIntegrationKey('fal', FAL_KEY);
    const res = await request(app)
      .get('/api/media/ai/models')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.body.configured).toBe(true);
    expect(res.body.providers.fal).toMatchObject({ configured: true, source: 'database' });
    expect(res.body.providers.gemini.configured).toBe(false);
    expect(res.body.messages.fal).toMatch(/ready/i);
    expect(res.body.messages.gemini).toMatch(/not configured/i);
    expect(JSON.stringify(res.body)).not.toContain(FAL_KEY);
  });

  it('reports both providers configured with an env Gemini key', async () => {
    setIntegrationKey('fal', FAL_KEY);
    (env as any).GEMINI_API_KEY = GEMINI_KEY;
    const res = await request(app)
      .get('/api/media/ai/models')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.body.providers.fal.configured).toBe(true);
    expect(res.body.providers.gemini).toMatchObject({ configured: true, source: 'environment' });
    expect(res.body.source).toBe('database'); // fal summary first when both configured
    expect(res.body.message).toContain('fal.ai image & video generation is ready.');
    expect(res.body.message).toContain('Google Gemini API key is configured');
    expect(res.body.message).not.toContain('Google Gemini image generation is ready.');
    expect(JSON.stringify(res.body)).not.toContain(GEMINI_KEY);
  });
});

describe('POST /api/media/ai/generate — Gemini native image', () => {
  it('generates synchronously, stores MediaBlob bytes, returns READY media (HTTP 201) and audits', async () => {
    setIntegrationKey('gemini', GEMINI_KEY);
    const fetchMock = vi.fn(async () => geminiImageOk('Diwali poster ready.'));
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({
        model: 'gemini-3.1-flash-image',
        prompt: 'MargERP Diwali offer poster with diyas',
        aspect_ratio: '4:5',
        resolution: '2K',
      });

    expect(res.status).toBe(201);
    expect(res.body.message).toContain('Google Gemini');
    expect(res.body.media).toMatchObject({
      provider: 'gemini',
      mediaType: 'IMAGE',
      status: 'READY',
      filePath: expect.stringMatching(/^db:/),
      fileSize: PNG_BYTES.length,
      mimeType: 'image/png',
      errorMessage: null,
    });
    const mediaId = res.body.media.id;
    expect(res.body.media.fileUrl).toMatch(new RegExp(`/api/media/public/${mediaId}$`));
    expect(res.body.media.metadata).toMatchObject({
      model: 'gemini-3.1-flash-image',
      modelLabel: 'Nano Banana 2 (Gemini 3.1 Flash Image)',
      kind: 'image',
      prompt: 'MargERP Diwali offer poster with diyas',
      aspectRatio: '4:5',
      resolution: '2K',
      providerStatus: 'COMPLETED',
      mirrored: true,
      queuePosition: 0,
      providerNote: 'Diwali poster ready.',
    });
    expect(typeof res.body.media.metadata.completedAt).toBe('string');
    expect(res.body.job.id).toBe(mediaId);

    // MediaBlob contains the exact PNG bytes from Gemini.
    expect(blobRows).toHaveLength(1);
    expect(blobRows[0].mediaId).toBe(mediaId);
    expect(Buffer.from(blobRows[0].data).equals(PNG_BYTES)).toBe(true);

    // Request shape: generateContent + header key + JSON body.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as any[];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent'
    );
    expect(init.method).toBe('POST');
    expect(init.headers['x-goog-api-key']).toBe(GEMINI_KEY);
    const sent = JSON.parse(init.body);
    expect(sent.contents).toEqual([{ role: 'user', parts: [{ text: 'MargERP Diwali offer poster with diyas' }] }]);
    expect(sent.generationConfig).toEqual({
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio: '4:5', imageSize: '2K' },
    });

    const readyAudit = auditRows.find((a) => a.action === 'media_ai_generate_ready');
    expect(readyAudit).toBeTruthy();
    expect(readyAudit.details).toMatchObject({
      provider: 'gemini',
      model: 'gemini-3.1-flash-image',
      kind: 'image',
      fileUrl: res.body.media.fileUrl,
      fileSize: PNG_BYTES.length,
      mimeType: 'image/png',
    });
    expect(readyAudit.userId).toBe('user-1');
    expect(JSON.stringify(res.body)).not.toContain(GEMINI_KEY);
  });

  it('links the generated image to a content item and invalidates earlier approval', async () => {
    setIntegrationKey('gemini', GEMINI_KEY);
    const itemId = randomUUID();
    contentItems.set(itemId, { id: itemId, title: 'Diwali Offer', status: 'APPROVED', createdBy: 'user-1' });
    // No text part in this response: only the image is returned (no providerNote).
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          candidates: [
            { finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: PNG_B64 } }] } },
          ],
        })
      )
    );

    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ model: 'gemini-nano-banana-3', prompt: 'Festive creative for the shop', content_item_id: itemId });

    expect(res.status).toBe(201);
    expect(res.body.media.contentItemId).toBe(itemId);
    expect(res.body.media.metadata.mimeType).toBeUndefined();
    expect(res.body.media.mimeType).toBe('image/jpeg');
    expect(res.body.media.metadata.providerNote).toBeUndefined();
    expect(res.body.media.metadata.aspectRatio).toBe('1:1');
    expect(res.body.media.metadata.resolution).toBe('1K');
    expect(contentApprovalMock.invalidateContentApproval).toHaveBeenCalledWith(
      itemId,
      'new AI image generated',
      'user-1'
    );
    const readyAudit = auditRows.find((a) => a.action === 'media_ai_generate_ready');
    expect(readyAudit.details.contentItemId).toBe(itemId);
  });

  it('surfaces a Google 403 (API disabled) honestly as 502 GEMINI_AUTH, marks the row FAILED, and never leaks the key', async () => {
    setIntegrationKey('gemini', GEMINI_KEY);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        geminiError(
          'Generative Language API has not been used in project 123 before or it is disabled.',
          'PERMISSION_DENIED',
          'SERVICE_DISABLED',
          403
        )
      )
    );

    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ model: 'gemini-3.1-flash-image', prompt: 'Poster test' });

    expect(res.status).toBe(502);
    expect(res.body.code).toBe('GEMINI_AUTH');
    expect(res.body.error).toMatch(/not enabled|restricted/i);
    expect(res.body.media.status).toBe('FAILED');
    expect(res.body.media.errorMessage).toMatch(/not enabled|restricted/i);
    expect(res.body.media.metadata.providerStatus).toBe('FAILED');
    expect(blobRows).toHaveLength(0);
    expect(contentApprovalMock.invalidateContentApproval).not.toHaveBeenCalled();
    const failedAudit = auditRows.find((a) => a.action === 'media_ai_generate_failed');
    expect(failedAudit).toBeTruthy();
    expect(failedAudit.resourceId).toBe(res.body.media.id);
    expect(JSON.stringify(res.body)).not.toContain(GEMINI_KEY);
    expect(JSON.stringify(auditRows)).not.toContain(GEMINI_KEY);
  });

  it('maps an invalid API key (Google 400 API_KEY_INVALID) to 502 GEMINI_AUTH and FAILED row', async () => {
    setIntegrationKey('gemini', GEMINI_KEY);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        geminiError('API key not valid. Please pass a valid API key.', 'INVALID_ARGUMENT', 'API_KEY_INVALID', 400)
      )
    );

    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ model: 'gemini-nano-banana-3', prompt: 'Poster test' });

    expect(res.status).toBe(502);
    expect(res.body.code).toBe('GEMINI_AUTH');
    expect(res.body.error).toMatch(/invalid, expired or not authorized/i);
    expect(res.body.media.status).toBe('FAILED');
    expect(JSON.stringify(res.body)).not.toContain(GEMINI_KEY);
  });

  it('reports a blocked prompt honestly (422 GEMINI_BLOCKED) and marks the row FAILED', async () => {
    setIntegrationKey('gemini', GEMINI_KEY);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ promptFeedback: { blockReason: 'SAFETY' } }))
    );

    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ model: 'gemini-3.1-flash-image', prompt: 'Something unsafe' });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('GEMINI_BLOCKED');
    expect(res.body.error).toMatch(/blocked/i);
    expect(res.body.media.status).toBe('FAILED');
  });

  it('returns 503 GEMINI_NOT_CONFIGURED without creating a row when no Gemini key exists', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ model: 'gemini-3.1-flash-image', prompt: 'Poster test' });

    expect(res.status).toBe(503);
    expect(res.body.code).toBe('GEMINI_NOT_CONFIGURED');
    expect(res.body.error).toMatch(/not configured/i);
    expect(mediaRows).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an unsupported aspect ratio for the chosen Gemini model before creating a row', async () => {
    setIntegrationKey('gemini', GEMINI_KEY);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ model: 'gemini-3-pro-image', prompt: 'Poster test', aspect_ratio: '1:4' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/supports aspect ratio/i);
    expect(mediaRows).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an unknown model with the combined fal + Gemini model list', async () => {
    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor()}`)
      .send({ model: 'not-a-real-model', prompt: 'Poster test' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Unknown model "not-a-real-model"');
    expect(res.body.error).toContain('gemini-3.1-flash-image');
    expect(res.body.error).toContain('gemini-nano-banana-3');
    expect(res.body.error).toContain('wan-2.2');
  });

  it('forbids viewers from generating', async () => {
    setIntegrationKey('gemini', GEMINI_KEY);
    const res = await request(app)
      .post('/api/media/ai/generate')
      .set('Authorization', `Bearer ${tokenFor('VIEWER')}`)
      .send({ model: 'gemini-3.1-flash-image', prompt: 'Poster test' });
    expect(res.status).toBe(403);
    expect(mediaRows).toHaveLength(0);
  });
});

describe('GET /api/media/ai/jobs — Gemini rows', () => {
  function insertGeminiRow(overrides: Record<string, any> = {}) {
    const now = new Date();
    const row = {
      id: randomUUID(),
      contentItemId: null,
      contentVersionId: null,
      mediaType: 'IMAGE',
      provider: 'gemini',
      providerJobId: null,
      fileUrl: '',
      filePath: null,
      fileSize: null,
      mimeType: null,
      durationSeconds: null,
      width: null,
      height: null,
      status: 'PROCESSING',
      errorMessage: null,
      metadata: { model: 'gemini-3.1-flash-image', kind: 'image', providerStatus: 'GENERATING' },
      createdAt: now,
      updatedAt: now,
      readyAt: null,
      createdBy: 'user-1',
      ...overrides,
    };
    mediaRows.push(row);
    return row;
  }

  it('marks an orphaned Gemini PROCESSING row (>5 min) FAILED and audits it', async () => {
    const old = insertGeminiRow({ createdAt: new Date(Date.now() - 6 * 60 * 1000) });

    const res = await request(app)
      .get(`/api/media/ai/jobs/${old.id}`)
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body.media.status).toBe('FAILED');
    expect(res.body.media.errorMessage).toMatch(/did not finish|interrupted/i);
    expect(res.body.media.metadata.providerStatus).toBe('FAILED');
    const failedAudit = auditRows.find((a) => a.action === 'media_ai_generate_failed');
    expect(failedAudit).toBeTruthy();
    expect(failedAudit.resourceId).toBe(old.id);
  });

  it('returns a fresh Gemini PROCESSING row as PROCESSING and a READY row as READY', async () => {
    const fresh = insertGeminiRow();
    const freshRes = await request(app)
      .get(`/api/media/ai/jobs/${fresh.id}`)
      .set('Authorization', `Bearer ${tokenFor()}`);
    expect(freshRes.status).toBe(200);
    expect(freshRes.body.media.status).toBe('PROCESSING');

    const ready = insertGeminiRow({
      status: 'READY',
      fileUrl: 'http://localhost:4000/api/media/public/x',
      metadata: { providerStatus: 'COMPLETED' },
    });
    const readyRes = await request(app)
      .get(`/api/media/ai/jobs/${ready.id}`)
      .set('Authorization', `Bearer ${tokenFor()}`);
    expect(readyRes.body.media.status).toBe('READY');
    expect(auditRows.filter((a) => a.action === 'media_ai_generate_failed')).toHaveLength(0);
  });

  it('lists recent generations for both providers (fal + gemini) and filters out others', async () => {
    insertGeminiRow({ status: 'READY' });
    mediaRows.push({
      id: randomUUID(),
      provider: 'other',
      status: 'READY',
      createdAt: new Date(),
    });
    const res = await request(app)
      .get('/api/media/ai/jobs')
      .set('Authorization', `Bearer ${tokenFor()}`);

    expect(res.status).toBe(200);
    expect(res.body.jobs).toHaveLength(1);
    expect(res.body.jobs[0].provider).toBe('gemini');
    expect(dbMock.generatedMedia.findMany.mock.calls[0][0].where.provider).toEqual({ in: ['fal', 'gemini'] });
  });

  it('returns 404 for non-UUID or non-ai-media ids', async () => {
    const res = await request(app)
      .get('/api/media/ai/jobs/not-a-uuid')
      .set('Authorization', `Bearer ${tokenFor()}`);
    expect(res.status).toBe(404);

    const other = randomUUID();
    mediaRows.push({ id: other, provider: 'upload', status: 'READY', createdAt: new Date() });
    const res2 = await request(app)
      .get(`/api/media/ai/jobs/${other}`)
      .set('Authorization', `Bearer ${tokenFor()}`);
    expect(res2.status).toBe(404);
  });
});
