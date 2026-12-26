import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockEnv, store } = vi.hoisted(() => {
  const mockEnv: Record<string, string | undefined> = {
    NODE_ENV: 'test',
    API_URL: 'https://api.example.test',
  };
  const store = new Map<
    string,
    {
      id: string;
      provider: string;
      appId: string;
      appSecretEncrypted: string;
      updatedAt: Date;
      updatedBy: string | null;
    }
  >();
  return { mockEnv, store };
});

vi.mock('../src/config', () => ({ env: mockEnv }));

vi.mock('../src/lib/encryption', () => ({
  encrypt: (value: string) => `enc:${Buffer.from(value, 'utf8').toString('base64url')}`,
  decrypt: (value: string) => {
    if (!value.startsWith('enc:')) throw new Error('bad ciphertext');
    return Buffer.from(value.slice(4), 'base64url').toString('utf8');
  },
}));

vi.mock('../src/lib/db', () => ({
  db: {
    integrationConfig: {
      findUnique: vi.fn(async ({ where }: any) => store.get(where.provider) ?? null),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = store.get(where.provider);
        const row = existing
          ? { ...existing, ...update, updatedAt: new Date('2026-12-26T10:00:00.000Z') }
          : {
              id: `cfg-${where.provider}`,
              ...create,
              updatedAt: new Date('2026-12-26T10:00:00.000Z'),
            };
        store.set(where.provider, row);
        return row;
      }),
    },
  },
}));

import {
  LINKEDIN_INTEGRATION_PROVIDER,
  getLinkedInIntegrationSummary,
  resolveLinkedInOAuthConfig,
  saveLinkedInConfig,
} from '../src/services/integrations';
import { resolveOAuthCredentials } from '../src/services/social-publishing/oauth-config';

describe('LinkedIn OAuth client (owner-saved connect option)', () => {
  beforeEach(() => {
    store.clear();
    delete mockEnv.LINKEDIN_CLIENT_ID;
    delete mockEnv.LINKEDIN_CLIENT_SECRET;
    delete mockEnv.LINKEDIN_REDIRECT_URI;
  });

  it('reports Not configured with the exact redirect URI when neither env nor saved credentials exist', async () => {
    const summary = await getLinkedInIntegrationSummary();
    expect(summary).toMatchObject({
      provider: LINKEDIN_INTEGRATION_PROVIDER,
      configured: false,
      source: 'none',
      envManaged: false,
      clientId: null,
      clientSecretSaved: false,
      updatedAt: null,
      error: null,
    });
    expect(summary.redirectUri).toBe('https://api.example.test/api/social/oauth/linkedin/callback');
    expect(await resolveOAuthCredentials('linkedin')).toBeNull();
  });

  it('saves LinkedIn Client ID + Secret encrypted and activates LinkedIn OAuth without env vars', async () => {
    await saveLinkedInConfig('  78linkedinapp  ', '  super-secret-value  ', 'owner-1');

    const row = store.get(LINKEDIN_INTEGRATION_PROVIDER);
    expect(row?.appId).toBe('78linkedinapp');
    expect(row?.appSecretEncrypted).not.toContain('super-secret-value');
    expect(row?.appSecretEncrypted.startsWith('enc:')).toBe(true);

    const summary = await getLinkedInIntegrationSummary();
    expect(summary).toMatchObject({
      provider: 'linkedin',
      configured: true,
      source: 'database',
      envManaged: false,
      clientId: '78linkedinapp',
      clientSecretSaved: true,
    });
    expect(JSON.stringify(summary)).not.toContain('super-secret-value');
    expect('clientSecret' in (summary as any)).toBe(false);

    const resolved = await resolveLinkedInOAuthConfig();
    expect(resolved.configured).toBe(true);
    expect(resolved.source).toBe('database');
    expect(resolved.clientSecret).toBe('super-secret-value');

    const creds = await resolveOAuthCredentials('linkedin');
    expect(creds).toEqual({
      clientId: '78linkedinapp',
      clientSecret: 'super-secret-value',
      redirectUri: 'https://api.example.test/api/social/oauth/linkedin/callback',
    });
  });

  it('prefers server environment credentials over saved settings', async () => {
    await saveLinkedInConfig('78linkedinapp', 'saved-secret', 'owner-1');
    mockEnv.LINKEDIN_CLIENT_ID = 'env-client-id';
    mockEnv.LINKEDIN_CLIENT_SECRET = 'env-client-secret';
    mockEnv.LINKEDIN_REDIRECT_URI = 'https://api.example.test/api/social/oauth/linkedin/callback';

    const summary = await getLinkedInIntegrationSummary();
    expect(summary.configured).toBe(true);
    expect(summary.source).toBe('environment');
    expect(summary.envManaged).toBe(true);
    expect(summary.clientId).toBe('env-client-id');

    const creds = await resolveOAuthCredentials('linkedin');
    expect(creds?.clientId).toBe('env-client-id');
    expect(creds?.clientSecret).toBe('env-client-secret');
  });

  it('does not treat a partial env setup (only redirect URI) as configured', async () => {
    mockEnv.LINKEDIN_REDIRECT_URI = 'https://api.example.test/api/social/oauth/linkedin/callback';
    const summary = await getLinkedInIntegrationSummary();
    expect(summary.configured).toBe(false);
    expect(summary.source).toBe('none');
    expect(await resolveOAuthCredentials('linkedin')).toBeNull();
  });

  it('surfaces an honest error when saved credentials cannot be decrypted', async () => {
    store.set(LINKEDIN_INTEGRATION_PROVIDER, {
      id: 'cfg-linkedin',
      provider: LINKEDIN_INTEGRATION_PROVIDER,
      appId: '78linkedinapp',
      appSecretEncrypted: 'corrupt-ciphertext',
      updatedAt: new Date('2026-12-26T10:00:00.000Z'),
      updatedBy: 'owner-1',
    });

    const summary = await getLinkedInIntegrationSummary();
    expect(summary.configured).toBe(false);
    expect(summary.error).toContain('could not be decrypted');
    expect(await resolveOAuthCredentials('linkedin')).toBeNull();
  });
});
