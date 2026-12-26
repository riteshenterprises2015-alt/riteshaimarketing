/**
 * OAuth app credential resolution for social platforms.
 *
 * Precedence:
 *   1. Server environment variables (Vercel env / .env) — always win.
 *   2. Owner-managed credentials saved from Settings, encrypted at rest:
 *      - "meta" app for Facebook Page + Instagram
 *      - "google" OAuth client shared by YouTube + Google Ads
 *      - "linkedin" app for LinkedIn profile posting
 */
import { env } from '../../config';
import { db } from '../../lib/db';
import { decrypt } from '../../lib/encryption';
import { logger } from '../../lib/logger';
import { META_GRAPH_VERSION } from '../../lib/meta-graph';
import {
  getGoogleRedirectUris,
  resolveGoogleOAuthConfig,
  resolveLinkedInOAuthConfig,
} from '../integrations';

export type OAuthPlatform = 'youtube' | 'facebook' | 'instagram' | 'linkedin';

export const OAUTH_PLATFORMS: OAuthPlatform[] = ['youtube', 'facebook', 'instagram', 'linkedin'];

/** Provider key for the Meta app that powers both Facebook Page and Instagram. */
export const META_PROVIDER = 'meta';

/**
 * Permissions requested from Meta (Facebook Login for Business) for Facebook Page
 * publishing + the Page-linked Instagram Professional account.
 * Kept to the minimal set so the login dialog does not fail with "Invalid Scopes".
 */
export const META_OAUTH_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
  // Required to see Pages owned by a Meta Business Portfolio. Without it
  // /me/accounts returns an empty list for business-managed Pages.
  'business_management',
] as const;

/** Extract Meta's own error message from a Graph API JSON error response (safe to show). */
export function metaErrorMessage(data: unknown, fallback: string): string {
  const err = (data as { error?: { message?: unknown } } | null)?.error;
  const message = typeof err?.message === 'string' ? err.message.trim() : '';
  return message || fallback;
}

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface MetaIntegrationSummary {
  provider: typeof META_PROVIDER;
  name: string;
  configured: boolean;
  source: 'environment' | 'database' | 'none';
  envManaged: boolean;
  appId: string | null;
  appSecretSaved: boolean;
  redirectUris: { facebook: string; instagram: string };
  platforms: { facebook: boolean; instagram: boolean };
  updatedAt: string | null;
  updatedBy: string | null;
}

function complete(clientId: string, clientSecret: string, redirectUri: string): OAuthCredentials | null {
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

/** Credentials supplied through server environment variables, if complete. */
export function getEnvOAuthCredentials(platform: OAuthPlatform): OAuthCredentials | null {
  switch (platform) {
    case 'youtube':
      return complete(
        env.YOUTUBE_CLIENT_ID || '',
        env.YOUTUBE_CLIENT_SECRET || '',
        env.YOUTUBE_REDIRECT_URI || ''
      );
    case 'facebook':
      return complete(
        env.FACEBOOK_APP_ID || '',
        env.FACEBOOK_APP_SECRET || '',
        env.FACEBOOK_REDIRECT_URI || ''
      );
    case 'instagram':
      // Instagram publishing uses Facebook Login for Business (same Meta app as the Page).
      return complete(
        env.INSTAGRAM_APP_ID || env.FACEBOOK_APP_ID || '',
        env.INSTAGRAM_APP_SECRET || env.FACEBOOK_APP_SECRET || '',
        env.INSTAGRAM_REDIRECT_URI || env.FACEBOOK_REDIRECT_URI || ''
      );
    case 'linkedin':
      return complete(
        env.LINKEDIN_CLIENT_ID || '',
        env.LINKEDIN_CLIENT_SECRET || '',
        env.LINKEDIN_REDIRECT_URI || ''
      );
    default:
      return null;
  }
}

/** Env-only client ID + redirect URI used to build an OAuth URL (the URL itself needs no secret). */
export function getEnvOAuthUrlParts(platform: OAuthPlatform): { clientId: string; redirectUri: string } | null {
  const pick = (clientId: string, redirectUri: string) =>
    clientId && redirectUri ? { clientId, redirectUri } : null;
  switch (platform) {
    case 'youtube':
      return pick(env.YOUTUBE_CLIENT_ID || '', env.YOUTUBE_REDIRECT_URI || '');
    case 'facebook':
      return pick(env.FACEBOOK_APP_ID || '', env.FACEBOOK_REDIRECT_URI || '');
    case 'instagram':
      return pick(
        env.INSTAGRAM_APP_ID || env.FACEBOOK_APP_ID || '',
        env.INSTAGRAM_REDIRECT_URI || env.FACEBOOK_REDIRECT_URI || ''
      );
    case 'linkedin':
      return pick(env.LINKEDIN_CLIENT_ID || '', env.LINKEDIN_REDIRECT_URI || '');
    default:
      return null;
  }
}

/** Redirect URIs the Meta app must whitelist (shown in the owner setup screen). */
export function getMetaRedirectUris(): { facebook: string; instagram: string } {
  const base = (env.API_URL || '').replace(/\/$/, '');
  return {
    facebook: env.FACEBOOK_REDIRECT_URI || `${base}/api/social/oauth/facebook/callback`,
    instagram: env.INSTAGRAM_REDIRECT_URI || `${base}/api/social/oauth/instagram/callback`,
  };
}

/** True when Meta app credentials are supplied by server env vars (not the DB). */
export function isMetaEnvManaged(): boolean {
  return !!(getEnvOAuthCredentials('facebook') || getEnvOAuthCredentials('instagram'));
}

async function resolveMetaFromDatabase(platform: 'facebook' | 'instagram'): Promise<OAuthCredentials | null> {
  try {
    const row = await db.integrationConfig.findUnique({ where: { provider: META_PROVIDER } });
    if (!row) return null;
    const redirectUris = getMetaRedirectUris();
    return {
      clientId: row.appId,
      clientSecret: decrypt(row.appSecretEncrypted),
      redirectUri: platform === 'facebook' ? redirectUris.facebook : redirectUris.instagram,
    };
  } catch (err: any) {
    logger.warn({ platform, error: err?.message }, 'Unable to load Meta OAuth credentials from database');
    return null;
  }
}

/**
 * Effective OAuth credentials for a platform: env first, then the owner-saved
 * encrypted config (Meta app for Facebook/Instagram, Google OAuth client for
 * YouTube, LinkedIn app for LinkedIn). Returns null when unavailable.
 */
export async function resolveOAuthCredentials(platform: OAuthPlatform): Promise<OAuthCredentials | null> {
  const envCreds = getEnvOAuthCredentials(platform);
  if (envCreds) return envCreds;
  if (platform === 'youtube') {
    const google = await resolveGoogleOAuthConfig();
    if (google.configured && google.clientId && google.clientSecret) {
      return {
        clientId: google.clientId,
        clientSecret: google.clientSecret,
        redirectUri: getGoogleRedirectUris().youtube,
      };
    }
    return null;
  }
  if (platform === 'linkedin') {
    const linkedin = await resolveLinkedInOAuthConfig();
    if (linkedin.configured && linkedin.clientId && linkedin.clientSecret) {
      return {
        clientId: linkedin.clientId,
        clientSecret: linkedin.clientSecret,
        redirectUri: linkedin.redirectUri,
      };
    }
    return null;
  }
  if (platform === 'facebook' || platform === 'instagram') {
    return resolveMetaFromDatabase(platform);
  }
  return null;
}

/** Real connection configuration status for each platform (env or saved Meta app). */
export async function getOAuthConfigStatus(): Promise<Record<OAuthPlatform, boolean>> {
  const entries = await Promise.all(
    OAUTH_PLATFORMS.map(async (platform) => [platform, !!(await resolveOAuthCredentials(platform))] as const)
  );
  return Object.fromEntries(entries) as Record<OAuthPlatform, boolean>;
}

/** Non-secret summary for the owner-only Settings screen (never returns the App Secret). */
export async function getMetaIntegrationSummary(): Promise<MetaIntegrationSummary> {
  const envManaged = isMetaEnvManaged();
  let row: { appId: string; appSecretEncrypted: string; updatedAt: Date; updatedBy: string | null } | null = null;
  let secretReadable = false;

  if (!envManaged) {
    try {
      row = await db.integrationConfig.findUnique({
        where: { provider: META_PROVIDER },
        select: { appId: true, appSecretEncrypted: true, updatedAt: true, updatedBy: true },
      });
      if (row) {
        try {
          decrypt(row.appSecretEncrypted);
          secretReadable = true;
        } catch {
          secretReadable = false;
        }
      }
    } catch (err: any) {
      logger.warn({ error: err?.message }, 'Unable to read Meta integration config from database');
    }
  }

  const [facebook, instagram] = await Promise.all([
    resolveOAuthCredentials('facebook').then(Boolean),
    resolveOAuthCredentials('instagram').then(Boolean),
  ]);

  const source: MetaIntegrationSummary['source'] = envManaged
    ? 'environment'
    : row && secretReadable
      ? 'database'
      : 'none';

  return {
    provider: META_PROVIDER,
    name: 'Facebook Page + Instagram (Meta App)',
    configured: facebook && instagram,
    source,
    envManaged,
    appId: envManaged ? env.FACEBOOK_APP_ID || env.INSTAGRAM_APP_ID || null : row?.appId ?? null,
    appSecretSaved: envManaged || !!row,
    redirectUris: getMetaRedirectUris(),
    platforms: { facebook, instagram },
    updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
    updatedBy: row?.updatedBy ?? null,
  };
}

export interface MetaSetupCheck {
  id: 'credentials' | 'facebook_redirect' | 'instagram_redirect';
  label: string;
  ok: boolean;
  message: string;
}

export interface MetaSetupVerifyResult {
  ok: boolean;
  appName: string | null;
  checks: MetaSetupCheck[];
}

/**
 * Live diagnostic against Meta (used by the owner-only "Check Meta setup" button):
 *  1. Verifies the App ID + App Secret by loading the app with an app access token.
 *  2. Verifies each OAuth redirect URI with a dummy code exchange: Meta validates the
 *     redirect URI / App Domain first and reports the real error when it is not
 *     whitelisted, or rejects the dummy code when the URI is accepted.
 * Never returns or logs the App Secret.
 */
export async function verifyMetaSetup(): Promise<MetaSetupVerifyResult> {
  const creds = await resolveOAuthCredentials('facebook');
  if (!creds) {
    return {
      ok: false,
      appName: null,
      checks: [
        {
          id: 'credentials',
          label: 'App ID & App Secret',
          ok: false,
          message: 'Meta App ID & App Secret are not configured yet. Save them first.',
        },
      ],
    };
  }

  const checks: MetaSetupCheck[] = [];
  let appName: string | null = null;

  try {
    const appToken = `${creds.clientId}|${creds.clientSecret}`;
    const url =
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(creds.clientId)}` +
      `?fields=id,name&locale=en_US&access_token=${encodeURIComponent(appToken)}`;
    const resp = await fetch(url);
    const data = (await resp.json().catch(() => null)) as { id?: string; name?: string } | null;
    if (resp.ok && data?.id) {
      appName = typeof data.name === 'string' ? data.name : null;
      checks.push({
        id: 'credentials',
        label: 'App ID & App Secret',
        ok: true,
        message: `Meta accepted the App ID & App Secret${appName ? ` (app: ${appName})` : ''}.`,
      });
    } else {
      checks.push({
        id: 'credentials',
        label: 'App ID & App Secret',
        ok: false,
        message: `Meta rejected the App ID / App Secret: ${metaErrorMessage(data, `HTTP ${resp.status}`)}`,
      });
    }
  } catch (err: any) {
    checks.push({
      id: 'credentials',
      label: 'App ID & App Secret',
      ok: false,
      message: `Could not reach Meta to verify the credentials (${err?.message || 'network error'}).`,
    });
  }

  const redirectUris = getMetaRedirectUris();
  for (const platform of ['facebook', 'instagram'] as const) {
    const uri = redirectUris[platform];
    const label = platform === 'facebook' ? 'Facebook redirect URI' : 'Instagram redirect URI';
    const checkId = `${platform}_redirect` as const;
    try {
      const params = new URLSearchParams({
        client_id: creds.clientId,
        redirect_uri: uri,
        client_secret: creds.clientSecret,
        code: 'riteshe-setup-check-invalid-code',
        locale: 'en_US',
      });
      const resp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token?${params.toString()}`
      );
      const data = await resp.json().catch(() => null);
      if (resp.ok) {
        checks.push({ id: checkId, label, ok: true, message: 'Redirect URI is accepted by Meta.' });
        continue;
      }
      const message = metaErrorMessage(data, `HTTP ${resp.status}`);
      const codeError =
        /verification code|authorization code|invalid oauth access token|missing.*code|code.*(invalid|expired|format)/i.test(
          message
        );
      const urlError =
        /can'?t load url|cannot load url|domain|url blocked|not included|whitelist|redirect_uri/i.test(message);
      if (codeError) {
        checks.push({
          id: checkId,
          label,
          ok: true,
          message: 'Redirect URI is accepted by Meta (only the dummy test code was rejected, as expected).',
        });
      } else if (urlError) {
        let host = '';
        try {
          host = new URL(uri).host;
        } catch {
          /* ignore */
        }
        checks.push({
          id: checkId,
          label,
          ok: false,
          message:
            `Not whitelisted in your Meta app yet. Add App Domain${host ? ` "${host}"` : ''} in App Settings → Basic, ` +
            'and add this exact URI in Facebook Login for Business → Settings → Valid OAuth Redirect URIs. ' +
            `Meta says: ${message}`,
        });
      } else {
        checks.push({
          id: checkId,
          label,
          ok: false,
          message: `Meta returned an unexpected response for this redirect URI: ${message}`,
        });
      }
    } catch (err: any) {
      checks.push({
        id: checkId,
        label,
        ok: false,
        message: `Could not reach Meta to verify this redirect URI (${err?.message || 'network error'}).`,
      });
    }
  }

  return { ok: checks.every((check) => check.ok), appName, checks };
}

export interface GoogleSetupCheck {
  id: 'youtube_redirect' | 'google_ads_redirect';
  label: string;
  ok: boolean;
  message: string;
}

export interface GoogleSetupVerifyResult {
  ok: boolean;
  clientId: string | null;
  checks: GoogleSetupCheck[];
}

/**
 * Live diagnostic for the saved Google OAuth client (owner-only "Check Google
 * setup" button). Sends a dummy authorization-code exchange to Google's token
 * endpoint for each redirect URI we use:
 *  - `invalid_grant`  => client id/secret AND redirect URI are accepted (only the dummy code is rejected).
 *  - `redirect_uri_mismatch` => that exact URI is missing from Authorized redirect URIs.
 *  - `invalid_client` => Client ID / Client Secret are wrong.
 * Never returns or logs the Client Secret.
 */
export async function verifyGoogleSetup(): Promise<GoogleSetupVerifyResult> {
  const cfg = await resolveGoogleOAuthConfig();
  if (!cfg.configured || !cfg.clientId || !cfg.clientSecret) {
    return {
      ok: false,
      clientId: cfg.clientId ?? null,
      checks: [
        {
          id: 'youtube_redirect',
          label: 'Google OAuth credentials',
          ok: false,
          message:
            cfg.error ||
            'Google OAuth Client ID & Client Secret are not configured yet. Save them first.',
        },
      ],
    };
  }

  const redirectUris = getGoogleRedirectUris();
  const targets: Array<{ id: GoogleSetupCheck['id']; label: string; uri: string }> = [
    { id: 'youtube_redirect', label: 'YouTube redirect URI', uri: redirectUris.youtube },
    { id: 'google_ads_redirect', label: 'Google Ads redirect URI', uri: redirectUris.googleAds },
  ];
  const checks: GoogleSetupCheck[] = [];

  for (const target of targets) {
    try {
      const resp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: 'riteshe-setup-check-invalid-code',
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          redirect_uri: target.uri,
          grant_type: 'authorization_code',
        }),
      });
      const data = (await resp.json().catch(() => null)) as {
        error?: string;
        error_description?: string;
      } | null;
      const error = String(data?.error || '');
      const desc = String(data?.error_description || '');

      if (resp.ok) {
        checks.push({
          id: target.id,
          label: target.label,
          ok: true,
          message: 'Google accepted the OAuth client and redirect URI.',
        });
      } else if (error === 'invalid_grant') {
        checks.push({
          id: target.id,
          label: target.label,
          ok: true,
          message:
            'Client ID, Client Secret and this redirect URI are accepted by Google (only the dummy test code was rejected, as expected).',
        });
      } else if (error === 'redirect_uri_mismatch') {
        checks.push({
          id: target.id,
          label: target.label,
          ok: false,
          message:
            `Not whitelisted in your Google Cloud OAuth client yet. Add this exact URI under "Authorized redirect URIs": ${target.uri}` +
            (desc ? ` (Google says: ${desc})` : ''),
        });
      } else if (error === 'invalid_client') {
        checks.push({
          id: target.id,
          label: target.label,
          ok: false,
          message: `Google rejected the OAuth Client ID / Client Secret: ${desc || error}`,
        });
      } else {
        checks.push({
          id: target.id,
          label: target.label,
          ok: false,
          message: `Google returned an unexpected response for this redirect URI: ${desc || error || `HTTP ${resp.status}`}`,
        });
      }
    } catch (err: any) {
      checks.push({
        id: target.id,
        label: target.label,
        ok: false,
        message: `Could not reach Google to verify this redirect URI (${err?.message || 'network error'}).`,
      });
    }
  }

  return { ok: checks.every((check) => check.ok), clientId: cfg.clientId, checks };
}
