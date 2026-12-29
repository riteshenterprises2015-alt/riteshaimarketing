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

/**
 * Extra Meta permissions the owner can opt into from the Social page:
 *  - pages_read_user_content: read Facebook Page feed/comments (Graph error (#10) without it)
 *  - instagram_manage_insights: read Instagram post insights (Graph error (#10) without it)
 *
 * Only requested when the owner explicitly clicks "Reconnect with insights
 * permissions", so the default Connect flow keeps the minimal scope set and
 * cannot fail with "Invalid Scopes" if these are not enabled in the Meta App.
 */
export const META_INSIGHTS_SCOPES = [
  'pages_read_user_content',
  'instagram_manage_insights',
] as const;

/** Scopes sent to Meta's OAuth dialog; opt-in extended set when includeInsights is true. */
export function getMetaOAuthScopes(includeInsights = false): string[] {
  return includeInsights
    ? [...META_OAUTH_SCOPES, ...META_INSIGHTS_SCOPES]
    : [...META_OAUTH_SCOPES];
}

/**
 * Requested scopes that Meta did not actually grant (case-insensitive), in the
 * same order as `requested`. Used after token exchange to detect permissions
 * the owner unticked or declined on Meta's login screen.
 */
export function missingMetaScopes(requested: string[], granted: string[] | null | undefined): string[] {
  const have = new Set((granted || []).map((scope) => String(scope).toLowerCase()));
  return requested.filter((scope) => !have.has(scope.toLowerCase()));
}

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

interface GoogleAuthError {
  code: string;
  description: string;
}

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_YOUTUBE_SCOPES =
  'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly';
const GOOGLE_ADS_SCOPES = 'https://www.googleapis.com/auth/adwords';
const GOOGLE_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/**
 * Decode Google's OAuth error redirect. When the authorization endpoint rejects
 * a request (e.g. redirect_uri_mismatch) it redirects to
 * accounts.google.com/signin/oauth/error?authError=<base64url protobuf>; the
 * payload contains the error code + a human message, not always the plain
 * `error` query parameter. Falls back to the standard OAuth error params.
 */
export function decodeGoogleAuthError(location: string): GoogleAuthError | null {
  try {
    const url = new URL(location);
    const raw = url.searchParams.get('authError');
    if (raw) {
      const decoded = Buffer.from(raw, 'base64url').toString('utf8');
      const printable = decoded.replace(/[^\x20-\x7E\n]+/g, '\n');
      const codeMatch = decoded.match(
        /\b(redirect_uri_mismatch|invalid_client|deleted_client|invalid_scope|access_denied|admin_policy_enforced|org_internal|disallowed_useragent|invalid_request|interaction_required|login_required|consent_required)\b/
      );
      const sentences = printable
        .split(/\n+/)
        .map((s) => s.trim())
        .filter((s) => /[a-z]{3,}\s+[a-z]{2,}/i.test(s) && !/^https?:\/\//i.test(s) && !/^www\./i.test(s));
      const description = (sentences.sort((a, b) => b.length - a.length)[0] || '').slice(0, 300);
      if (codeMatch) return { code: codeMatch[1], description };
      return { code: 'unknown_error', description: description || printable.replace(/\s+/g, ' ').trim().slice(0, 240) };
    }
    const err = url.searchParams.get('error');
    if (err) {
      return {
        code: err,
        description: (url.searchParams.get('error_description') || '').replace(/\s+/g, ' ').trim().slice(0, 300),
      };
    }
  } catch {
    /* not a URL */
  }
  return null;
}

/** Confirm the Client Secret through the token endpoint (dummy code only). */
async function checkGoogleClientSecret(
  clientId: string,
  clientSecret: string,
  redirectUri: string
): Promise<{ ok: boolean; code?: string; description?: string; networkError?: string }> {
  try {
    const resp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: 'riteshe-setup-check-invalid-code',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const data = (await resp.json().catch(() => null)) as {
      error?: string;
      error_description?: string;
    } | null;
    const code = String(data?.error || '');
    const description = String(data?.error_description || '');
    // Only an explicit credential rejection is treated as a failure; any
    // complaint about the dummy authorization code means the secret was accepted.
    if (!resp.ok && (code === 'invalid_client' || code === 'deleted_client' || code === 'unauthorized_client')) {
      return { ok: false, code, description };
    }
    return { ok: true, code: code || undefined, description: description || undefined };
  } catch (err: any) {
    return { ok: false, networkError: err?.message || 'network error' };
  }
}

/**
 * Live diagnostic for the saved Google OAuth client (owner-only "Check Google
 * setup" button). The token endpoint accepts any redirect URI (it only checks
 * the dummy code), so this asks Google's real AUTHORIZATION endpoint with the
 * same parameters the Connect button uses. Google answers with an error
 * redirect (authError payload) when the redirect URI is not whitelisted, the
 * client is wrong/deleted, or the OAuth client is not a "Web application"
 * client — exactly what the owner hits in the browser. If the redirect URI is
 * accepted, the Client Secret is additionally confirmed through the token
 * endpoint with a dummy code.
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
  const targets: Array<{
    id: GoogleSetupCheck['id'];
    label: string;
    uri: string;
    scope: string;
  }> = [
    {
      id: 'youtube_redirect',
      label: 'YouTube redirect URI',
      uri: redirectUris.youtube,
      scope: GOOGLE_YOUTUBE_SCOPES,
    },
    {
      id: 'google_ads_redirect',
      label: 'Google Ads redirect URI',
      uri: redirectUris.googleAds,
      scope: GOOGLE_ADS_SCOPES,
    },
  ];
  const checks: GoogleSetupCheck[] = [];

  for (const target of targets) {
    try {
      const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
      authUrl.searchParams.set('client_id', cfg.clientId);
      authUrl.searchParams.set('redirect_uri', target.uri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', target.scope);
      authUrl.searchParams.set('access_type', 'offline');
      authUrl.searchParams.set('prompt', 'consent');
      authUrl.searchParams.set('state', 'riteshe-setup-check');

      const resp = await fetch(authUrl.toString(), {
        redirect: 'manual',
        headers: { 'User-Agent': GOOGLE_BROWSER_UA },
      });
      const location = resp.headers.get('location') || '';

      let authError: GoogleAuthError | null = null;
      if (location) {
        authError = decodeGoogleAuthError(location);
      }
      if (!authError && resp.status >= 400) {
        const bodyText = await resp.text().catch(() => '');
        try {
          const parsed = JSON.parse(bodyText) as { error?: string; error_description?: string };
          if (parsed?.error) {
            authError = {
              code: String(parsed.error),
              description: String(parsed.error_description || ''),
            };
          }
        } catch {
          const m = bodyText.match(
            /\b(redirect_uri_mismatch|invalid_client|deleted_client|invalid_scope|access_denied)\b/
          );
          if (m) authError = { code: m[1], description: bodyText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) };
        }
      }

      const isErrorRedirect =
        resp.status >= 300 && resp.status < 400 && /\/signin\/oauth\/error|\/oauth\/error/i.test(location);
      const accepted =
        !authError &&
        !isErrorRedirect &&
        ((resp.status >= 300 && resp.status < 400 && !!location) || resp.ok);

      if (!accepted) {
        const code = authError?.code || '';
        const desc = authError?.description || '';
        if (code === 'redirect_uri_mismatch') {
          checks.push({
            id: target.id,
            label: target.label,
            ok: false,
            message:
              `Not whitelisted in Google Cloud Console yet — Google returned "redirect_uri_mismatch". ` +
              `Open APIs & Services → Credentials → your OAuth 2.0 Client ID → Authorized redirect URIs and add this exact URI: ${target.uri} ` +
              `(check for typos, http vs https, trailing slash). The client must be a "Web application" client — if it is Desktop/Android/iOS, create a new "Web application" OAuth client and save its Client ID + Client Secret in Social → Setup & Keys → Google OAuth Setup.` +
              (desc ? ` Google says: ${desc}` : '')
          });
        } else if (
          code === 'invalid_client' ||
          code === 'deleted_client' ||
          code === 'unauthorized_client'
        ) {
          checks.push({
            id: target.id,
            label: target.label,
            ok: false,
            message: `Google rejected the OAuth client (${code})${desc ? `: ${desc}` : ''}. Copy the Client ID and Client Secret again from Google Cloud Console → Credentials → OAuth 2.0 Client IDs (Web application) and save them in Social → Setup & Keys → Google OAuth Setup.`,
          });
        } else if (code === 'invalid_scope') {
          checks.push({
            id: target.id,
            label: target.label,
            ok: false,
            message: `Google rejected the requested scope: ${desc || code}. Enable the required API (YouTube Data API v3 for YouTube${target.id === 'google_ads_redirect' ? '; Google Ads API for Google Ads' : ''}) in the same Google Cloud project.`,
          });
        } else if (
          code === 'interaction_required' ||
          code === 'login_required' ||
          code === 'consent_required' ||
          code === 'access_denied'
        ) {
          // Redirect URI accepted; Google wants the user to sign in / consent.
          checks.push({
            id: target.id,
            label: target.label,
            ok: true,
            message:
              'Google accepts this redirect URI (it would show the Google sign-in / consent screen).',
          });
        } else {
          checks.push({
            id: target.id,
            label: target.label,
            ok: false,
            message: `Google returned an unexpected response for this redirect URI: ${desc || code || `HTTP ${resp.status}`}`,
          });
        }
        continue;
      }

      // Redirect URI accepted by the authorization endpoint. Confirm the secret
      // too (the authorization endpoint only checks the Client ID + redirect URI).
      const secret = await checkGoogleClientSecret(cfg.clientId, cfg.clientSecret, target.uri);
      if (!secret.ok) {
        checks.push({
          id: target.id,
          label: target.label,
          ok: false,
          message: secret.networkError
            ? `Could not reach Google's token endpoint to verify the Client Secret (${secret.networkError}).`
            : `Google rejected the OAuth Client Secret (${secret.code || 'invalid_client'})${secret.description ? `: ${secret.description}` : ''}. Copy the Client Secret again from Google Cloud Console → Credentials and save it in Social → Setup & Keys → Google OAuth Setup.`,
        });
        continue;
      }
      checks.push({
        id: target.id,
        label: target.label,
        ok: true,
        message:
          'Google accepts the OAuth client, Client Secret and this redirect URI (only the dummy test code was rejected, as expected).',
      });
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

/* -------------------------------------------------------------------------- */
/* LinkedIn setup verification                                                */
/* -------------------------------------------------------------------------- */

export interface LinkedInSetupCheck {
  id: 'credentials' | 'redirect_uri' | 'scopes' | 'token_credentials';
  label: string;
  ok: boolean;
  message: string;
}

export interface LinkedInSetupVerifyResult {
  ok: boolean;
  clientId: string | null;
  redirectUri: string;
  checks: LinkedInSetupCheck[];
}

const LINKEDIN_AUTH_ENDPOINT = 'https://www.linkedin.com/oauth/v2/authorization';
const LINKEDIN_TOKEN_ENDPOINT = 'https://www.linkedin.com/oauth/v2/accessToken';
const LINKEDIN_OAUTH_SCOPES = 'openid profile w_member_social';

function linkedInHtmlErrorMessage(html: string): string {
  const m =
    html.match(/class=["'][^"']*error__message-text[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) ||
    html.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
  return (m?.[1] || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

/**
 * Live diagnostic for the saved LinkedIn OAuth client (owner-only "Check
 * LinkedIn setup" button):
 *  1. Loads the real LinkedIn authorization URL with the scopes the Connect
 *     button requests. LinkedIn renders "The redirect_uri does not match the
 *     registered value" on the page when the redirect URL is not whitelisted in
 *     the app's Auth tab, and scope/product errors are reported there too.
 *  2. Confirms Client ID + Client Secret with a dummy code at the token
 *     endpoint ("authorization code not found" = credentials accepted).
 * Never returns or logs the Client Secret.
 */
export async function verifyLinkedInSetup(): Promise<LinkedInSetupVerifyResult> {
  const cfg = await resolveLinkedInOAuthConfig();
  if (!cfg.configured || !cfg.clientId || !cfg.clientSecret) {
    return {
      ok: false,
      clientId: cfg.clientId ?? null,
      redirectUri: cfg.redirectUri,
      checks: [
        {
          id: 'credentials',
          label: 'LinkedIn OAuth credentials',
          ok: false,
          message:
            cfg.error ||
            'LinkedIn Client ID & Client Secret are not configured yet. Save them first.',
        },
      ],
    };
  }

  const checks: LinkedInSetupCheck[] = [];
  let authPageOk = false;

  // 1) Real authorization page check (redirect URL + Client ID + products/scopes).
  try {
    const authUrl = new URL(LINKEDIN_AUTH_ENDPOINT);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', cfg.clientId);
    authUrl.searchParams.set('redirect_uri', cfg.redirectUri);
    authUrl.searchParams.set('state', 'riteshe-setup-check');
    authUrl.searchParams.set('scope', LINKEDIN_OAUTH_SCOPES);

    const resp = await fetch(authUrl.toString(), {
      redirect: 'manual',
      headers: {
        'User-Agent': GOOGLE_BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    const location = resp.headers.get('location') || '';
    const html = resp.status >= 200 && resp.status < 300 ? await resp.text().catch(() => '') : '';
    const htmlError = linkedInHtmlErrorMessage(html);
    const htmlHasErrorClass = /class=["'][^"']*error__message-text/i.test(html);
    const pageIsError =
      (!!htmlError && /bummer|went wrong|error|invalid|unauthorized|does not match|not found/i.test(htmlError)) ||
      (htmlHasErrorClass && !!htmlError);

    if (resp.status >= 300 && resp.status < 400 && location) {
      const locError = new URL(location, 'https://www.linkedin.com').searchParams.get('error');
      if (locError) {
        checks.push({
          id: 'redirect_uri',
          label: 'LinkedIn redirect URL',
          ok: false,
          message: `LinkedIn redirected with error="${locError}" for this redirect URL. Add exactly ${cfg.redirectUri} in LinkedIn Developers → your app → Auth tab → Authorized redirect URLs for your app.`,
        });
      } else {
        authPageOk = true;
      }
    } else if (pageIsError) {
      const lower = htmlError.toLowerCase();
      if (/redirect_uri|redirect url|redirect uri/.test(lower)) {
        checks.push({
          id: 'redirect_uri',
          label: 'LinkedIn redirect URL',
          ok: false,
          message:
            `Not whitelisted in your LinkedIn app yet — LinkedIn says: "${htmlError}". ` +
            `Open LinkedIn Developers → your app → Auth tab → OAuth 2.0 settings → "Authorized redirect URLs for your app" and add exactly: ${cfg.redirectUri} (then click Update/Save). It must match character-for-character (https, no trailing slash).`,
        });
      } else if (/scope|permission|product|not authorized/.test(lower)) {
        checks.push({
          id: 'scopes',
          label: 'LinkedIn products & scopes',
          ok: false,
          message:
            `LinkedIn rejected the requested scopes — LinkedIn says: "${htmlError}". ` +
            `In LinkedIn Developers → your app → Products tab add "Share on LinkedIn" (w_member_social) and "Sign In with LinkedIn using OpenID Connect" (openid, profile), then try again.`,
        });
      } else if (/client|application/.test(lower)) {
        checks.push({
          id: 'credentials',
          label: 'LinkedIn Client ID',
          ok: false,
          message: `LinkedIn did not accept the Client ID — LinkedIn says: "${htmlError}". Copy the Client ID again from LinkedIn Developers → your app → Auth tab and save it in Social → Setup & Keys → LinkedIn OAuth Setup.`,
        });
      } else {
        checks.push({
          id: 'redirect_uri',
          label: 'LinkedIn redirect URL',
          ok: false,
          message: `LinkedIn returned an authorization error: "${htmlError}". Check the redirect URL and app products in LinkedIn Developers → your app.`,
        });
      }
    } else if (resp.ok) {
      // Sign-in / authorize page rendered without an error block.
      authPageOk = true;
    } else if (resp.status >= 500) {
      checks.push({
        id: 'redirect_uri',
        label: 'LinkedIn redirect URL',
        ok: false,
        message: `LinkedIn's authorization page is temporarily unavailable (HTTP ${resp.status}). Try again in a moment.`,
      });
    } else {
      const htmlSnippet = (htmlError || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 200);
      checks.push({
        id: 'redirect_uri',
        label: 'LinkedIn redirect URL',
        ok: false,
        message: `LinkedIn returned an unexpected response for this redirect URL (HTTP ${resp.status})${htmlSnippet ? `: ${htmlSnippet}` : ''}.`,
      });
    }
  } catch (err: any) {
    checks.push({
      id: 'credentials',
      label: 'LinkedIn OAuth credentials',
      ok: false,
      message: `Could not reach LinkedIn to verify the authorization page (${err?.message || 'network error'}).`,
    });
  }

  if (authPageOk) {
    checks.unshift({
      id: 'redirect_uri',
      label: 'LinkedIn redirect URL & scopes',
      ok: true,
      message:
        'LinkedIn accepts this Client ID, redirect URL and scopes (it would show the LinkedIn sign-in / authorize page).',
    });
  }

  // 2) Token endpoint check: validates Client ID + Client Secret.
  try {
    const resp = await fetch(LINKEDIN_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: 'riteshe-setup-check-invalid-code',
        redirect_uri: cfg.redirectUri,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
      }),
    });
    const data = (await resp.json().catch(() => null)) as {
      error?: string;
      error_description?: string;
    } | null;
    const err = String(data?.error || '');
    const desc = String(data?.error_description || '');
    if (resp.ok) {
      checks.push({
        id: 'token_credentials',
        label: 'LinkedIn Client ID & Secret',
        ok: true,
        message: 'LinkedIn accepted the Client ID and Client Secret.',
      });
    } else if (
      /authorization code not found|invalid_grant|unable to retrieve access token|invalid authorization code/i.test(
        desc
      )
    ) {
      checks.push({
        id: 'token_credentials',
        label: 'LinkedIn Client ID & Secret',
        ok: true,
        message:
          'LinkedIn accepted the Client ID and Client Secret (only the dummy test code was rejected, as expected).',
      });
    } else if (/redirect_uri|redirect url/i.test(desc)) {
      checks.push({
        id: 'token_credentials',
        label: 'LinkedIn redirect URL',
        ok: false,
        message: `LinkedIn rejected the redirect URL at token exchange: ${desc || err}. Add exactly ${cfg.redirectUri} in the LinkedIn app Auth tab.`,
      });
    } else if (
      err === 'invalid_client' ||
      /client authentication failed|missing.*client_secret|invalid client|client_secret/i.test(desc)
    ) {
      checks.push({
        id: 'token_credentials',
        label: 'LinkedIn Client ID & Secret',
        ok: false,
        message: `LinkedIn rejected the Client ID / Client Secret: ${desc || err}. Copy the Primary Client Secret again from LinkedIn Developers → your app → Auth tab and save it in Social → Setup & Keys → LinkedIn OAuth Setup.`,
      });
    } else {
      checks.push({
        id: 'token_credentials',
        label: 'LinkedIn Client ID & Secret',
        ok: false,
        message: `LinkedIn returned an unexpected response at token exchange: ${desc || err || `HTTP ${resp.status}`}`,
      });
    }
  } catch (err: any) {
    checks.push({
      id: 'token_credentials',
      label: 'LinkedIn Client ID & Secret',
      ok: false,
      message: `Could not reach LinkedIn's token endpoint to verify the Client Secret (${err?.message || 'network error'}).`,
    });
  }

  return {
    ok: checks.length > 0 && checks.every((check) => check.ok),
    clientId: cfg.clientId,
    redirectUri: cfg.redirectUri,
    checks,
  };
}
