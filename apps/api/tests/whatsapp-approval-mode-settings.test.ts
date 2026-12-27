import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => ({
  dbMock: {
    integrationConfig: { findUnique: vi.fn(), upsert: vi.fn(), delete: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock('../src/lib/db', () => ({ db: dbMock }));

import { env } from '../src/config';
import { decrypt } from '../src/lib/encryption';
import {
  WHATSAPP_APPROVAL_MODE_PROVIDER,
  WHATSAPP_INTEGRATION_PROVIDER,
  getWhatsAppIntegrationSummary,
  readWhatsAppApprovalMode,
  saveWhatsAppConfig,
} from '../src/services/integrations';
import settingsRouter from '../src/modules/settings';

const WHATSAPP_ROW_ID = '11111111-1111-4111-8111-111111111111';
const MODE_ROW_ID = '22222222-2222-4222-8222-222222222222';
const META_ROW_ID = '33333333-3333-4333-8333-333333333333';
const UPDATED_AT = new Date('2026-12-27T10:00:00.000Z');

const app = express();
app.use(express.json());
app.use('/api', settingsRouter);

function tokenFor(role: 'OWNER' | 'ADMIN' | 'MARKETER' | 'VIEWER') {
  return jwt.sign(
    { userId: 'user-1', email: 'owner@riteshenterprises.in', role },
    env.JWT_SECRET as jwt.Secret,
    { expiresIn: '5m' }
  );
}

let rows: Map<string, any>;

beforeEach(() => {
  rows = new Map();
  vi.clearAllMocks();

  dbMock.integrationConfig.findUnique.mockImplementation(async ({ where }: any) => {
    return rows.get(where.provider) || null;
  });
  dbMock.integrationConfig.upsert.mockImplementation(async ({ where, create, update }: any) => {
    const existing = rows.get(where.provider);
    const base = existing || create;
    const row = {
      id: existing?.id || (where.provider === WHATSAPP_APPROVAL_MODE_PROVIDER ? MODE_ROW_ID : META_ROW_ID),
      provider: where.provider,
      appId: update?.appId ?? base.appId,
      appSecretEncrypted: update?.appSecretEncrypted ?? base.appSecretEncrypted,
      updatedBy: update?.updatedBy ?? base.updatedBy,
      updatedAt: UPDATED_AT,
    };
    rows.set(where.provider, row);
    return row;
  });
  dbMock.auditLog.create.mockResolvedValue({ id: 'audit-1' });
});

async function seedSavedMetaCredentials(ownerWhatsAppNumber = '+15559128705') {
  const saved = await saveWhatsAppConfig(
    {
      provider: 'meta-whatsapp-business',
      metaPhoneNumberId: '1477892298749016',
      metaAccessToken: 'EAAG_saved_meta_token_value_123456',
      metaBusinessAccountId: '1491684799072892',
      ownerWhatsAppNumber,
    },
    'user-1'
  );
  return saved;
}

describe('PUT /api/settings/integrations/whatsapp/approval-mode', () => {
  it('saves manual mode via a separate row and returns a valid owner-only summary', async () => {
    await seedSavedMetaCredentials();
    const metaRowBefore = rows.get(WHATSAPP_INTEGRATION_PROVIDER);

    const res = await request(app)
      .put('/api/settings/integrations/whatsapp/approval-mode')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ approvalMode: 'manual' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      approvalMode: 'manual',
      manual: true,
      whatsapp: {
        provider: 'meta-whatsapp-business',
        approvalMode: 'manual',
        manual: true,
        configured: true,
        mock: false,
        ownerWhatsAppNumber: '+15559128705',
        metaAccessTokenSaved: true,
      },
    });
    expect(JSON.stringify(res.body)).not.toContain('EAAG_saved_meta_token_value_123456');

    // Audit rows must point at the real IntegrationConfig UUID (AuditLog.resourceId is @db.Uuid).
    const audit = dbMock.auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      action: 'whatsapp_approval_mode_updated',
      resourceType: 'integration_config',
      resourceId: MODE_ROW_ID,
      details: { provider: WHATSAPP_APPROVAL_MODE_PROVIDER, from: 'auto', to: 'manual' },
    });
    expect(audit.resourceId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

    // Saved Twilio/Meta credentials row is untouched by the mode switch.
    expect(rows.get(WHATSAPP_INTEGRATION_PROVIDER)).toEqual(metaRowBefore);
    const decrypted = JSON.parse(decrypt(metaRowBefore!.appSecretEncrypted));
    expect(decrypted.provider).toBe('meta-whatsapp-business');
    expect(decrypted.metaAccessToken).toBe('EAAG_saved_meta_token_value_123456');
    expect(decrypted.ownerWhatsAppNumber).toBe('+15559128705');
    expect(await readWhatsAppApprovalMode()).toBe('manual');

    const summary = await getWhatsAppIntegrationSummary();
    expect(summary.manual).toBe(true);
    expect(summary.configured).toBe(true);
  });

  it('switches back to automatic without deleting the saved approval-mode row or provider credentials', async () => {
    await seedSavedMetaCredentials();
    await request(app)
      .put('/api/settings/integrations/whatsapp/approval-mode')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ approvalMode: 'manual' });

    const res = await request(app)
      .put('/api/settings/integrations/whatsapp/approval-mode')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ approvalMode: 'auto' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ approvalMode: 'auto', manual: false });
    expect(res.body.whatsapp).toMatchObject({
      provider: 'meta-whatsapp-business',
      approvalMode: 'auto',
      manual: false,
      configured: true,
    });
    expect(rows.has(WHATSAPP_INTEGRATION_PROVIDER)).toBe(true);
    expect(rows.has(WHATSAPP_APPROVAL_MODE_PROVIDER)).toBe(true);
    expect(dbMock.auditLog.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        action: 'whatsapp_approval_mode_updated',
        resourceId: MODE_ROW_ID,
        details: { provider: WHATSAPP_APPROVAL_MODE_PROVIDER, from: 'manual', to: 'auto' },
      }),
    });
  });

  it('is owner-only', async () => {
    const res = await request(app)
      .put('/api/settings/integrations/whatsapp/approval-mode')
      .set('Authorization', `Bearer ${tokenFor('ADMIN')}`)
      .send({ approvalMode: 'manual' });

    expect(res.status).toBe(403);
    expect(rows.has(WHATSAPP_APPROVAL_MODE_PROVIDER)).toBe(false);
    expect(dbMock.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects invalid approvalMode values without touching stored rows', async () => {
    const res = await request(app)
      .put('/api/settings/integrations/whatsapp/approval-mode')
      .set('Authorization', `Bearer ${tokenFor('OWNER')}`)
      .send({ approvalMode: 'off' });

    expect(res.status).toBe(400);
    expect(rows.size).toBe(0);
    expect(dbMock.auditLog.create).not.toHaveBeenCalled();
  });
});
