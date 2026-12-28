import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock, geminiMock } = vi.hoisted(() => {
  const dbMock: any = {
    integrationConfig: { findUnique: vi.fn(), upsert: vi.fn(), delete: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  const geminiMock = {
    generateGeminiText: vi.fn(),
    verifyGeminiConnection: vi.fn(),
  };
  return { dbMock, geminiMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/services/gemini', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/gemini')>();
  return {
    ...actual,
    generateGeminiText: geminiMock.generateGeminiText,
    verifyGeminiConnection: geminiMock.verifyGeminiConnection,
  };
});

import { env } from '../src/config';
import { decrypt, encrypt } from '../src/lib/encryption';
import { aiService } from '../src/services/ai';
import {
  GEMINI_INTEGRATION_PROVIDER,
  getGeminiIntegrationSummary,
  resolveGeminiConfig,
  saveGeminiConfig,
} from '../src/services/integrations';
import { GeminiApiError } from '../src/services/gemini';
import settingsRouter from '../src/modules/settings';

const DB_KEY = 'AIzaSyDB_SAVED_KEY_1234567890';
const ENV_KEY = 'AIzaSyENV_FALLBACK_KEY_0987654321';
const NEW_KEY = 'AIzaSyNEW_PASTED_KEY_abcdefghij12345';
const UPDATE_AT = new Date('2026-12-27T10:00:00.000Z');

let store: any = null;
const savedEnv: Record<string, any> = {};

function makeRow(apiKey: string, updatedAt = UPDATE_AT) {
  return {
    id: 'ic-gemini',
    provider: GEMINI_INTEGRATION_PROVIDER,
    appId: 'gemini',
    appSecretEncrypted: encrypt(JSON.stringify({ apiKey, savedAt: updatedAt.toISOString() })),
    updatedAt,
  };
}

function tokenFor(role: 'OWNER' | 'ADMIN' | 'MARKETER' | 'VIEWER') {
  return jwt.sign(
    { userId: 'user-1', email: 'user@riteshenterprises.in', role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

const app = express();
app.use(express.json());
app.use('/api', settingsRouter);

beforeEach(() => {
  store = null;
  vi.clearAllMocks();
  for (const k of ['GEMINI_API_KEY', 'GEMINI_TEXT_MODEL', 'GEMINI_IMAGE_MODEL', 'MOCK_AI']) {
    savedEnv[k] = (env as any)[k];
  }
  (env as any).GEMINI_API_KEY = '';
  (env as any).GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';
  (env as any).GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-image';
  (env as any).MOCK_AI = true;

  dbMock.integrationConfig.findUnique.mockImplementation(async ({ where }: any) =>
    where.provider === GEMINI_INTEGRATION_PROVIDER ? store : null
  );
  dbMock.integrationConfig.upsert.mockImplementation(async ({ where, create, update }: any) => {
    store = {
      id: 'ic-gemini',
      provider: where.provider,
      appId: create?.appId ?? update?.appId,
      appSecretEncrypted: create?.appSecretEncrypted ?? update?.appSecretEncrypted,
      updatedAt: UPDATE_AT,
    };
    return store;
  });
  dbMock.integrationConfig.delete.mockImplementation(async () => {
    const old = store;
    store = null;
    return old;
  });
  dbMock.auditLog.create.mockResolvedValue({ id: 'audit-1' });
});

afterEach(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    (env as any)[k] = v;
  }
});

describe('resolveGeminiConfig (encrypted DB key over env fallback)', () => {
  it('reports not configured when neither DB nor env has a key', async () => {
    const cfg = await resolveGeminiConfig();
    expect(cfg).toEqual({ configured: false, source: 'none', updatedAt: null });
    expect(cfg.apiKey).toBeUndefined();
  });

  it('falls back to the GEMINI_API_KEY env when no DB row exists', async () => {
    (env as any).GEMINI_API_KEY = `  ${ENV_KEY}  `;
    const cfg = await resolveGeminiConfig();
    expect(cfg).toEqual({ configured: true, source: 'environment', apiKey: ENV_KEY, updatedAt: null });
  });

  it('prefers the owner-saved encrypted DB key over the env key', async () => {
    store = makeRow(DB_KEY);
    (env as any).GEMINI_API_KEY = ENV_KEY;
    const cfg = await resolveGeminiConfig();
    expect(cfg).toEqual({
      configured: true,
      source: 'database',
      apiKey: DB_KEY,
      updatedAt: UPDATE_AT.toISOString(),
    });
  });

  it('reports a decrypt error honestly when no env fallback exists', async () => {
    store = {
      id: 'ic-gemini',
      provider: GEMINI_INTEGRATION_PROVIDER,
      appId: 'gemini',
      appSecretEncrypted: 'not-a-valid-ciphertext',
      updatedAt: UPDATE_AT,
    };
    const cfg = await resolveGeminiConfig();
    expect(cfg.configured).toBe(false);
    expect(cfg.source).toBe('database');
    expect(cfg.error).toMatch(/could not be decrypted/i);
    expect(cfg.updatedAt).toBe(UPDATE_AT.toISOString());
  });

  it('still uses the env key when the saved row cannot be decrypted', async () => {
    store = {
      id: 'ic-gemini',
      provider: GEMINI_INTEGRATION_PROVIDER,
      appId: 'gemini',
      appSecretEncrypted: 'broken',
      updatedAt: UPDATE_AT,
    };
    (env as any).GEMINI_API_KEY = ENV_KEY;
    const cfg = await resolveGeminiConfig();
    expect(cfg.configured).toBe(true);
    expect(cfg.source).toBe('environment');
    expect(cfg.apiKey).toBe(ENV_KEY);
  });
});

describe('saveGeminiConfig + summary', () => {
  it('stores the key encrypted (never plaintext) under provider "gemini"', async () => {
    const saved = await saveGeminiConfig(`  ${DB_KEY}  `, 'owner-1');
    expect(saved.provider).toBe('gemini');
    const call = dbMock.integrationConfig.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ provider: 'gemini' });
    expect(call.create.appId).toBe('gemini');
    expect(call.create.updatedBy).toBe('owner-1');
    expect(call.create.appSecretEncrypted).not.toContain(DB_KEY);
    const payload = JSON.parse(decrypt(call.create.appSecretEncrypted));
    expect(payload.apiKey).toBe(DB_KEY);
    expect(typeof payload.savedAt).toBe('string');

    store = saved;
    const cfg = await resolveGeminiConfig();
    expect(cfg.apiKey).toBe(DB_KEY);
  });

  it('summary never contains the API key and exposes models + key URL', async () => {
    store = makeRow(DB_KEY);
    const summary = await getGeminiIntegrationSummary();
    expect(summary).toMatchObject({
      provider: 'gemini',
      configured: true,
      source: 'database',
      envManaged: false,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
      apiKeyUrl: 'https://aistudio.google.com/app/apikey',
      updatedAt: UPDATE_AT.toISOString(),
      error: null,
    });
    expect(summary.textModels.map((m) => m.id)).toEqual(
      expect.arrayContaining(['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-helium'])
    );
    expect(summary.imageModels).toEqual(
      expect.arrayContaining(['gemini-3.1-flash-image', 'gemini-nano-banana-3', 'gemini-2.5-flash-image'])
    );
    expect(JSON.stringify(summary)).not.toContain(DB_KEY);
    expect(JSON.stringify(summary)).not.toContain('apiKey"');
  });
});

describe('AIService provider resolution (Gemini first, honest errors)', () => {
  it('isMock() checks env only and flips false when GEMINI_API_KEY env is set', () => {
    expect(aiService.isMock()).toBe(true);
    (env as any).GEMINI_API_KEY = ENV_KEY;
    expect(aiService.isMock()).toBe(false);
  });

  it('resolves the DB-saved Gemini key as the text provider over mock', async () => {
    store = makeRow(DB_KEY);
    const resolved = await aiService.resolveProvider();
    expect(resolved).toMatchObject({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: DB_KEY,
      geminiSource: 'database',
    });
  });

  it('resolves the env Gemini key when no DB key is saved', async () => {
    (env as any).GEMINI_API_KEY = ENV_KEY;
    const resolved = await aiService.resolveProvider();
    expect(resolved).toMatchObject({ provider: 'gemini', apiKey: ENV_KEY, geminiSource: 'environment' });
  });

  it('falls back to labeled mock when no Gemini key exists', async () => {
    const resolved = await aiService.resolveProvider();
    expect(resolved).toMatchObject({ provider: 'mock', model: 'mock-ai-v1' });
  });

  it('generate() calls Gemini with the decrypted key and returns a non-mock result', async () => {
    store = makeRow(DB_KEY);
    geminiMock.generateGeminiText.mockResolvedValue({
      text: '1. GST billing ka jhanjhat khatam',
      model: 'gemini-3.5-flash-lite',
    });

    const out = await aiService.generate({
      contentType: 'hook',
      topic: 'MargERP GST billing',
      businessSegment: 'retail_trader',
      cta: 'Book a free demo',
    });

    expect(out).toMatchObject({
      contentType: 'hook',
      result: '1. GST billing ka jhanjhat khatam',
      mock: false,
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
    });
    expect(typeof out.generatedAt).toBe('string');
    expect(geminiMock.generateGeminiText).toHaveBeenCalledTimes(1);
    const arg = geminiMock.generateGeminiText.mock.calls[0][0];
    expect(arg.apiKey).toBe(DB_KEY);
    expect(arg.model).toBe('gemini-3.5-flash-lite');
    expect(arg.prompt).toContain('MargERP GST billing');
    expect(arg.systemInstruction).toContain('Ritesh Enterprises');
    // Key must never be embedded in the prompt.
    expect(arg.prompt).not.toContain(DB_KEY);
  });

  it('propagates Gemini errors instead of silently falling back to mock', async () => {
    store = makeRow(DB_KEY);
    const err = new GeminiApiError('Gemini API key is invalid, expired or not authorized.', 502, 'GEMINI_AUTH', 400);
    geminiMock.generateGeminiText.mockRejectedValue(err);

    await expect(aiService.generate({ contentType: 'caption', topic: 'GST billing' })).rejects.toBe(err);
    expect(geminiMock.generateGeminiText).toHaveBeenCalledTimes(1);
  });

  it('getStatus() reports Gemini model metadata and messages per provider', async () => {
    store = makeRow(DB_KEY);
    const status = await aiService.getStatus();
    expect(status).toMatchObject({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      mock: false,
      configured: true,
    });
    expect(status.message).toMatch(/Connected to Google Gemini/i);
    expect(status.gemini).toMatchObject({
      configured: true,
      source: 'database',
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
    expect(status.gemini.updatedAt).toBe(UPDATE_AT.toISOString());
    expect(status.gemini.textModels).toHaveLength(3);
    expect(JSON.stringify(status)).not.toContain(DB_KEY);

    store = null;
    const mockStatus = await aiService.getStatus();
    expect(mockStatus.provider).toBe('mock');
    expect(mockStatus.mock).toBe(true);
    expect(mockStatus.gemini.configured).toBe(false);
    expect(mockStatus.message).toMatch(/MOCK mode/i);
    expect(mockStatus.message).toMatch(/Gemini/i);
  });
});

describe('Gemini settings routes (/api/settings/integrations/gemini)', () => {
  it('requires an owner token', async () => {
    await request(app).put('/api/settings/integrations/gemini').send({ apiKey: NEW_KEY }).expect(401);
    await request(app)
      .put('/api/settings/integrations/gemini')
      .set('Authorization', `Bearer ${tokenFor('MARKETER')}`)
      .send({ apiKey: NEW_KEY })
      .expect(403);
    await request(app)
      .post('/api/settings/integrations/gemini/verify')
      .set('Authorization', `Bearer ${tokenFor('ADMIN')}`)
      .expect(403);
    await request(app)
      .delete('/api/settings/integrations/gemini')
      .set('Authorization', `Bearer ${tokenFor('VIEWER')}`)
      .expect(403);
    expect(dbMock.integrationConfig.upsert).not.toHaveBeenCalled();
    expect(geminiMock.verifyGeminiConnection).not.toHaveBeenCalled();
  });

  it('rejects short or whitespace keys without saving', async () => {
    const owner = tokenFor('OWNER');
    await request(app)
      .put('/api/settings/integrations/gemini')
      .set('Authorization', `Bearer ${owner}`)
      .send({ apiKey: 'short' })
      .expect(400);
    await request(app)
      .put('/api/settings/integrations/gemini')
      .set('Authorization', `Bearer ${owner}`)
      .send({ apiKey: 'AIzaSy key with spaces inside' })
      .expect(400);
    expect(dbMock.integrationConfig.upsert).not.toHaveBeenCalled();
  });

  it('saves the key encrypted, strips surrounding quotes, audits without the key, and never echoes it', async () => {
    const res = await request(app)
      .put('/api/settings/integrations/gemini')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ apiKey: `  "${NEW_KEY}"  ` });

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/saved \(encrypted\)/i);
    expect(res.body.gemini).toMatchObject({
      provider: 'gemini',
      configured: true,
      source: 'database',
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
    expect(JSON.stringify(res.body)).not.toContain(NEW_KEY);

    const upsertCall = dbMock.integrationConfig.upsert.mock.calls[0][0];
    expect(upsertCall.update.updatedBy).toBe('user-1');
    expect(upsertCall.update.appSecretEncrypted).not.toContain(NEW_KEY);
    expect(JSON.parse(decrypt(store.appSecretEncrypted)).apiKey).toBe(NEW_KEY);

    expect(dbMock.auditLog.create).toHaveBeenCalledTimes(1);
    const audit = dbMock.auditLog.create.mock.calls[0][0].data;
    expect(audit.action).toBe('integration_config_updated');
    expect(audit.details).toEqual({ provider: 'gemini', keySaved: true });
    expect(JSON.stringify(audit)).not.toContain(NEW_KEY);
  });

  it('verify route checks the resolved key + models, audits the result, and never returns the key', async () => {
    store = makeRow(DB_KEY);
    geminiMock.verifyGeminiConnection.mockResolvedValue({
      ok: true,
      keyValid: true,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
      checks: [
        { id: 'key', label: 'Gemini API key', ok: true, detail: 'API key accepted by Google Gemini.' },
        { id: 'text_model', label: 'Text model (gemini-3.5-flash-lite)', ok: true, detail: 'Available for this API key.' },
        { id: 'image_model', label: 'Image model (gemini-3.1-flash-image)', ok: true, detail: 'Available for this API key.' },
      ],
    });

    const res = await request(app)
      .post('/api/settings/integrations/gemini/verify')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.keyValid).toBe(true);
    expect(res.body.source).toBe('database');
    expect(res.body.configured).toBe(true);
    expect(res.body.message).toMatch(/verified/i);
    expect(res.body.checks).toHaveLength(3);
    expect(JSON.stringify(res.body)).not.toContain(DB_KEY);
    expect(geminiMock.verifyGeminiConnection).toHaveBeenCalledWith({
      apiKey: DB_KEY,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
    const audit = dbMock.auditLog.create.mock.calls.find((c: any[]) => c[0].data.action === 'integration_config_verified');
    expect(audit).toBeTruthy();
    expect(audit![0].data.details).toMatchObject({
      provider: 'gemini',
      ok: true,
      keyValid: true,
      textOk: true,
      imageOk: true,
      source: 'database',
    });
    // AuditLog.resourceId is a UUID column: must be the saved row id, not "gemini".
    expect(audit![0].data.resourceId).toBe('ic-gemini');
    expect(JSON.stringify(audit)).not.toContain(DB_KEY);
  });

  it('verify route reports a failed check honestly (200 with ok:false) and a crash as 502', async () => {
    store = makeRow(DB_KEY);
    geminiMock.verifyGeminiConnection.mockResolvedValueOnce({
      ok: false,
      keyValid: false,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
      checks: [{ id: 'key', label: 'Gemini API key', ok: false, detail: 'Gemini API key is invalid.' }],
      error: 'Gemini API key is invalid.',
    });
    const res = await request(app)
      .post('/api/settings/integrations/gemini/verify')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(false);
    expect(res.body.message).toBe('Gemini API key is invalid.');

    geminiMock.verifyGeminiConnection.mockRejectedValueOnce(new Error('boom'));
    const crash = await request(app)
      .post('/api/settings/integrations/gemini/verify')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`);
    expect(crash.status).toBe(502);
    expect(crash.body.ok).toBe(false);
    expect(crash.body.error).toMatch(/boom/);
  });

  it('verify without any saved or env key calls verification with an empty key (honest not-configured)', async () => {
    geminiMock.verifyGeminiConnection.mockResolvedValue({
      ok: false,
      keyValid: false,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
      checks: [],
      error: 'No Gemini API key is configured. Save a key first.',
    });
    const res = await request(app)
      .post('/api/settings/integrations/gemini/verify')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(false);
    expect(res.body.configured).toBe(false);
    expect(res.body.source).toBe('none');
    expect(geminiMock.verifyGeminiConnection).toHaveBeenCalledWith({
      apiKey: '',
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
  });

  it('DELETE removes the saved row, audits, and reports env fallback status honestly', async () => {
    const owner = tokenFor('OWNER');
    await request(app).put('/api/settings/integrations/gemini').set('Authorization', `Bearer ${owner}`).send({ apiKey: NEW_KEY }).expect(200);
    dbMock.auditLog.create.mockClear();

    const res = await request(app).delete('/api/settings/integrations/gemini').set('Authorization', `Bearer ${owner}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/removed/i);
    expect(res.body.message).not.toMatch(/env is still active/i);
    expect(res.body.gemini.configured).toBe(false);
    expect(res.body.gemini.source).toBe('none');
    expect(JSON.stringify(res.body)).not.toContain(NEW_KEY);
    expect(store).toBeNull();
    expect(dbMock.auditLog.create).toHaveBeenCalledTimes(1);
    expect(dbMock.auditLog.create.mock.calls[0][0].data.action).toBe('integration_config_deleted');
    expect(dbMock.auditLog.create.mock.calls[0][0].data.details).toEqual({ provider: 'gemini' });

    const again = await request(app).delete('/api/settings/integrations/gemini').set('Authorization', `Bearer ${owner}`);
    expect(again.status).toBe(200);
    expect(again.body.message).toMatch(/No saved Gemini API key was found/i);
    expect(dbMock.integrationConfig.delete).toHaveBeenCalledTimes(1);

    // With an env key active, removing the DB row keeps Gemini configured through env.
    store = makeRow(DB_KEY);
    (env as any).GEMINI_API_KEY = ENV_KEY;
    const withEnv = await request(app).delete('/api/settings/integrations/gemini').set('Authorization', `Bearer ${owner}`);
    expect(withEnv.body.message).toMatch(/server GEMINI_API_KEY env is still active/i);
    expect(withEnv.body.gemini).toMatchObject({ configured: true, source: 'environment' });
    expect(JSON.stringify(withEnv.body)).not.toContain(ENV_KEY);
  });
});
