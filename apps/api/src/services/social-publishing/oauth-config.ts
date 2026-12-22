/**
 * OAuth app credential resolution for social platforms.
 *
 * Precedence:
 *   1. Server environment variables (Vercel env / .env) — always win.
 *   2. Owner-managed Meta app credentials saved from Settings → Social setup,
 *      encrypted at rest, used for Facebook Page + Instagram (one Meta app).
 */
import { env } from '../../config';
import { db } from '../../lib/db';
import { decrypt } from '../../lib/encryption';
import { logger } from '../../lib/logger';

export type OAuthPlatform = 'youtube' | 'facebook' | 'instagram' | 'linkedin';

export const OAUTH_PLATFORMS: OAuthPlatform[] = ['youtube', 'facebook', 'instagram', 'linkedin'];

/** Provider key for the Meta app that powers both Facebook Page and Instagram. */
export const META_PROVIDER = 'meta';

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
 * Meta app config for Facebook/Instagram. Returns null when unavailable.
 */
export async function resolveOAuthCredentials(platform: OAuthPlatform): Promise<OAuthCredentials | null> {
  const envCreds = getEnvOAuthCredentials(platform);
  if (envCreds) return envCreds;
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
