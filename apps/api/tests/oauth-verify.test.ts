import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockEnv } = vi.hoisted(() => {
  const mockEnv: Record<string, string | undefined> = {
    NODE_ENV: 'test',
    API_URL: 'https://api.example.test',
  };
  return { mockEnv };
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
      findUnique: vi.fn(async () => null),
    },
  },
}));

import {
  decodeGoogleAuthError,
  verifyGoogleSetup,
  verifyLinkedInSetup,
} from '../src/services/social-publishing/oauth-config';

function googleAuthErrorRedirect(code: string, message: string): string {
  const payload = Buffer.from(`\n\u0015${code}\n${message}`, 'utf8').toString('base64url');
  return `https://accounts.google.com/signin/oauth/error?authError=${payload}&flowName=GeneralOAuthFlow`;
}

function htmlResponse(html: string, status = 200) {
  return new Response(html, { status, headers: { 'Content-Type': 'text/html' } });
}

beforeEach(() => {
  mockEnv.API_URL = 'https://api.example.test';
  mockEnv.YOUTUBE_CLIENT_ID = 'google-client-id.apps.googleusercontent.com';
  mockEnv.YOUTUBE_CLIENT_SECRET = 'google-client-secret';
  mockEnv.YOUTUBE_REDIRECT_URI = 'https://api.example.test/api/social/oauth/youtube/callback';
  mockEnv.GOOGLE_ADS_REDIRECT_URI = 'https://api.example.test/api/ads/google/oauth/callback';
  mockEnv.LINKEDIN_CLIENT_ID = '78linkedinapp';
  mockEnv.LINKEDIN_CLIENT_SECRET = 'linkedin-secret';
  mockEnv.LINKEDIN_REDIRECT_URI = 'https://api.example.test/api/social/oauth/linkedin/callback';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('decodeGoogleAuthError', () => {
  it('decodes redirect_uri_mismatch from the authError payload', () => {
    const decoded = decodeGoogleAuthError(
      googleAuthErrorRedirect(
        'redirect_uri_mismatch',
        "You can't sign in to this app because it doesn't comply with Google's OAuth 2.0 policy."
      )
    );
    expect(decoded?.code).toBe('redirect_uri_mismatch');
    expect(decoded?.description).toContain("You can't sign in");
  });

  it('decodes invalid_client from the authError payload', () => {
    const decoded = decodeGoogleAuthError(googleAuthErrorRedirect('invalid_client', 'The OAuth client was not found.'));
    expect(decoded?.code).toBe('invalid_client');
    expect(decoded?.description).toBe('The OAuth client was not found.');
  });
});

describe('verifyGoogleSetup (real authorization endpoint check)', () => {
  it('reports redirect_uri_mismatch with the exact redirect URI to whitelist', async () => {
    const fetchMock = vi.fn(async (input: any) => {
      const url = String(input);
      if (url.startsWith('https://accounts.google.com/o/oauth2/v2/auth')) {
        return new Response(null, {
          status: 302,
          headers: {
            location: googleAuthErrorRedirect(
              'redirect_uri_mismatch',
              "You can't sign in to this app because it doesn't comply with Google's OAuth 2.0 policy."
            ),
          },
        });
      }
      return Response.json({ error: 'invalid_grant', error_description: 'Malformed auth code.' }, { status: 400 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await verifyGoogleSetup();
    expect(result.ok).toBe(false);
    expect(result.clientId).toBe('google-client-id.apps.googleusercontent.com');
    expect(result.checks).toHaveLength(2);
    for (const check of result.checks) {
      expect(check.ok).toBe(false);
      expect(check.message).toContain('redirect_uri_mismatch');
      expect(check.message).toContain('Web application');
    }
    expect(result.checks[0].message).toContain(
      'https://api.example.test/api/social/oauth/youtube/callback'
    );
    expect(result.checks[1].message).toContain(
      'https://api.example.test/api/ads/google/oauth/callback'
    );
    // It must hit the authorization endpoint (not rely on the token endpoint).
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/o/oauth2/v2/auth'))).toBe(true);
    // Redirect mismatch is decisive; no secret check request is needed.
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('oauth2.googleapis.com/token'))).toBe(false);
  });

  it('reports ok when Google accepts both redirect URIs and the dummy-code exchange rejects only the test code', async () => {
    const fetchMock = vi.fn(async (input: any) => {
      const url = String(input);
      if (url.startsWith('https://accounts.google.com/o/oauth2/v2/auth')) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://accounts.google.com/v3/signin/identifier?continue=abc' },
        });
      }
      return Response.json({ error: 'invalid_grant', error_description: 'Malformed auth code.' }, { status: 400 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await verifyGoogleSetup();
    expect(result.ok).toBe(true);
    expect(result.checks.every((c) => c.ok)).toBe(true);
    expect(result.checks[0].message).toContain('Google accepts the OAuth client');
    expect(JSON.stringify(result)).not.toContain('google-client-secret');
  });

  it('reports a wrong Client Secret even when the redirect URI is accepted', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: any) => {
        const url = String(input);
        if (url.startsWith('https://accounts.google.com/o/oauth2/v2/auth')) {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://accounts.google.com/v3/signin/identifier?continue=abc' },
          });
        }
        return Response.json(
          { error: 'invalid_client', error_description: 'Unauthorized' },
          { status: 401 }
        );
      })
    );

    const result = await verifyGoogleSetup();
    expect(result.ok).toBe(false);
    expect(result.checks.every((c) => !c.ok)).toBe(true);
    expect(result.checks[0].message).toContain('Client Secret');
    expect(JSON.stringify(result)).not.toContain('google-client-secret');
  });
});

describe('verifyLinkedInSetup (authorization page + token endpoint)', () => {
  it('reports the redirect_uri mismatch with the exact URL to whitelist, while confirming credentials', async () => {
    const fetchMock = vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      if (url.startsWith('https://www.linkedin.com/oauth/v2/authorization')) {
        return htmlResponse(
          '<html><body><h3>Bummer, something went wrong.</h3><p class="error__message-text"> The redirect_uri does not match the registered value</p></body></html>'
        );
      }
      expect(url).toBe('https://www.linkedin.com/oauth/v2/accessToken');
      expect(String(init?.body || '')).toContain('client_secret=linkedin-secret');
      return Response.json(
        { error: 'invalid_request', error_description: 'Unable to retrieve access token: authorization code not found' },
        { status: 401 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await verifyLinkedInSetup();
    expect(result.ok).toBe(false);
    const redirectCheck = result.checks.find((c) => c.id === 'redirect_uri');
    expect(redirectCheck?.ok).toBe(false);
    expect(redirectCheck?.message).toContain('The redirect_uri does not match the registered value');
    expect(redirectCheck?.message).toContain('https://api.example.test/api/social/oauth/linkedin/callback');
    const tokenCheck = result.checks.find((c) => c.id === 'token_credentials');
    expect(tokenCheck?.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain('linkedin-secret');
  });

  it('reports ok when the authorization page loads and the token endpoint only rejects the dummy code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: any) => {
        const url = String(input);
        if (url.startsWith('https://www.linkedin.com/oauth/v2/authorization')) {
          return htmlResponse(
            '<html><head><title>Authorize | LinkedIn</title></head><body><form>Sign in</form></body></html>'
          );
        }
        return Response.json(
          { error: 'invalid_request', error_description: 'Unable to retrieve access token: authorization code not found' },
          { status: 401 }
        );
      })
    );

    const result = await verifyLinkedInSetup();
    expect(result.ok).toBe(true);
    expect(result.checks.every((c) => c.ok)).toBe(true);
    expect(result.checks.some((c) => c.message.includes('sign-in / authorize page'))).toBe(true);
  });

  it('reports a wrong Client Secret from the token endpoint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: any) => {
        const url = String(input);
        if (url.startsWith('https://www.linkedin.com/oauth/v2/authorization')) {
          return htmlResponse('<html><head><title>Authorize | LinkedIn</title></head><body>Sign in</body></html>');
        }
        return Response.json(
          { error: 'invalid_client', error_description: 'Client authentication failed' },
          { status: 401 }
        );
      })
    );

    const result = await verifyLinkedInSetup();
    expect(result.ok).toBe(false);
    const tokenCheck = result.checks.find((c) => c.id === 'token_credentials');
    expect(tokenCheck?.ok).toBe(false);
    expect(tokenCheck?.message).toContain('Client ID / Client Secret');
    expect(JSON.stringify(result)).not.toContain('linkedin-secret');
  });
});
