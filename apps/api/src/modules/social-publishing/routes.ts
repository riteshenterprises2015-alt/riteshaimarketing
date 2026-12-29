import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { SocialPublishSchema } from '../../shared';
import {
  getOAuthUrl,
  getOAuthConfigStatus,
  getMetaOAuthScopes,
  missingMetaScopes,
  resolveOAuthCredentials,
  exchangeOAuthCode,
  socialPublishingService,
  SocialPlatform,
} from '../../services/social-publishing';
import { logger } from '../../lib/logger';

const router = Router();

const PLATFORMS: SocialPlatform[] = ['youtube', 'facebook', 'instagram', 'linkedin'];

function isPlatform(value: any): value is SocialPlatform {
  return PLATFORMS.includes(value);
}

function webBaseUrl(): string {
  const cors = (env.CORS_ORIGIN || '').split(',')[0].trim();
  return (cors || env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
}

function redirectToWeb(res: Response, pathname: string, params: Record<string, string> = {}) {
  const qs = new URLSearchParams(params).toString();
  return res.redirect(`${webBaseUrl()}${pathname}${qs ? `?${qs}` : ''}`);
}

/**
 * Make an OAuth failure detail safe + short enough to show on /social.
 * Never lets tokens or secrets leak into the URL/log message.
 */
function safeOAuthDetail(message: unknown): string | null {
  if (typeof message !== 'string') return null;
  const cleaned = message
    .replace(/access_token=[^&\s]+/gi, 'access_token=[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 280) : null;
}

/**
 * Persist OAuth start/failure diagnostics so the owner can see why a Connect
 * attempt failed even after Vercel runtime logs have rolled off.
 */
async function logOAuthAudit(
  action: 'social_oauth_started' | 'social_oauth_failed' | 'social_oauth_retry',
  details: Record<string, unknown>,
  userId?: string | null
) {
  try {
    await db.auditLog.create({
      data: {
        ...(userId ? { userId } : {}),
        action,
        resourceType: 'social_account',
        resourceId: userId || randomUUID(),
        details: details as any,
      },
    });
  } catch (err: any) {
    logger.warn({ error: err?.message, action }, 'Could not write OAuth audit log');
  }
}

interface OAuthStatePayload {
  typ: 'social_oauth';
  userId: string;
  platform: SocialPlatform;
  /** True when the owner opted into the extra Meta insights/feed permissions. */
  includeInsights?: boolean;
  /**
   * Advanced Permissions flow: request the full Meta scope set with
   * `auth_type=rerequest` and automatically retry once for missing scopes.
   */
  advanced?: boolean;
  /** Set on the single automatic retry so the callback can never loop. */
  retry?: boolean;
}

function isMetaPlatform(platform: SocialPlatform): boolean {
  return platform === 'facebook' || platform === 'instagram';
}

/** Requested OAuth scopes for a Meta platform (facebook/instagram). */
function requestedMetaScopes(platform: SocialPlatform, includeInsights: boolean): string[] {
  if (!isMetaPlatform(platform)) return [];
  return getMetaOAuthScopes(includeInsights);
}

/**
 * Permission outcome passed back to /social after a Meta callback so the UI
 * can show exactly which permissions were granted or are still missing.
 */
function metaPermissionParams(
  platform: SocialPlatform,
  includeInsights: boolean,
  grantedScopes: string[] | undefined,
  retried: boolean
): Record<string, string> {
  if (!isMetaPlatform(platform)) return {};
  const requested = requestedMetaScopes(platform, includeInsights);
  // When Meta's debug_token lookup is unavailable we cannot verify the grant;
  // treat the requested scopes as granted rather than showing false warnings.
  const effectiveGranted = grantedScopes ?? requested;
  const missing = missingMetaScopes(requested, effectiveGranted);
  return {
    permissions: missing.length === 0 ? 'complete' : 'incomplete',
    granted_scopes: effectiveGranted.join(','),
    ...(missing.length > 0 ? { missing_scopes: missing.join(',') } : {}),
    ...(retried ? { retried: '1' } : {}),
  };
}

/**
 * Build the one automatic Meta re-request when a permission was unticked or
 * declined. Returns null when nothing is missing, the flow is not an
 * advanced/insights flow, or this callback is already the retry.
 */
async function buildMetaAutoRetryUrl(
  platform: SocialPlatform,
  userId: string,
  statePayload: OAuthStatePayload,
  grantedScopes: string[] | undefined
): Promise<string | null> {
  if (!isMetaPlatform(platform)) return null;
  if (!(statePayload.advanced || statePayload.includeInsights)) return null;
  if (statePayload.retry) return null;
  const requested = requestedMetaScopes(platform, Boolean(statePayload.includeInsights));
  // Without debug_token data we cannot know what is missing; do not loop.
  if (!grantedScopes) return null;
  const missing = missingMetaScopes(requested, grantedScopes);
  if (missing.length === 0) return null;

  const credentials = await resolveOAuthCredentials(platform);
  if (!credentials) return null;

  const retryState = jwt.sign(
    {
      typ: 'social_oauth',
      userId,
      platform,
      includeInsights: Boolean(statePayload.includeInsights),
      advanced: Boolean(statePayload.advanced),
      retry: true,
    } as OAuthStatePayload,
    env.JWT_SECRET,
    { expiresIn: '15m' }
  );
  const authUrl = getOAuthUrl(platform, retryState, credentials, {
    includeInsights: Boolean(statePayload.includeInsights),
    authType: 'rerequest',
  });
  await logOAuthAudit(
    'social_oauth_retry',
    {
      platform,
      missingScopes: missing,
      grantedScopes,
      advanced: Boolean(statePayload.advanced),
    },
    userId
  );
  return authUrl;
}

// ============================================================================
// GET /api/social/oauth/:platform — initiate OAuth flow
// Returns { authUrl } (with a signed state token bound to the current user).
// Requires a Bearer token because the frontend calls this via fetch().
// ============================================================================
router.get(
  '/oauth/:platform',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const { platform } = req.params;
    if (!isPlatform(platform)) {
      return res.status(400).json({ error: `Unsupported platform: ${platform}` });
    }
    const credentials = await resolveOAuthCredentials(platform);
    if (!credentials) {
      await logOAuthAudit(
        'social_oauth_failed',
        { platform, stage: 'start', error: 'not_configured' },
        req.user!.id
      );
      const envNames: Record<SocialPlatform, string> = {
        facebook: 'FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, FACEBOOK_REDIRECT_URI',
        instagram: 'INSTAGRAM_APP_ID (or FACEBOOK_APP_ID), INSTAGRAM_APP_SECRET (or FACEBOOK_APP_SECRET), INSTAGRAM_REDIRECT_URI',
        youtube: 'YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REDIRECT_URI',
        linkedin: 'LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, LINKEDIN_REDIRECT_URI',
      };
      return res.status(400).json({
        error:
          platform === 'facebook' || platform === 'instagram'
            ? `${platform} OAuth is not configured yet. The owner can add the Meta App ID and App Secret in Social → Setup & Keys → Meta App Setup (or set ${envNames[platform]} in the server environment).`
            : platform === 'youtube'
              ? `youtube OAuth is not configured yet. The owner can add the Google OAuth Client ID and Client Secret in Social → Setup & Keys → Google OAuth Setup (or set ${envNames[platform]} in the server environment).`
              : platform === 'linkedin'
                ? `linkedin OAuth is not configured yet. The owner can add the LinkedIn Client ID and Client Secret in Social → Setup & Keys → LinkedIn OAuth Setup (or set ${envNames[platform]} in the server environment).`
                : `${platform} OAuth is not configured on the server. Set ${envNames[platform]} in .env and restart the API.`,
        platform,
        configured: false,
      });
    }

    // Opt-in extra Meta permissions (feed/insights). Default stays minimal.
    // `advanced=1` requests the full Meta permission set with auth_type=rerequest
    // so previously declined permissions are asked again, and the callback
    // automatically retries once if any permission is still missing.
    const metaPlatform = isMetaPlatform(platform);
    const insightsQuery = req.query.insights === '1' || req.query.insights === 'true';
    const advancedQuery = req.query.advanced === '1' || req.query.advanced === 'true';
    const advanced = metaPlatform && advancedQuery;
    const includeInsights = metaPlatform && (insightsQuery || advanced);
    const rerequest = metaPlatform && (advanced || insightsQuery);

    try {
      const state = jwt.sign(
        {
          typ: 'social_oauth',
          userId: req.user!.id,
          platform,
          ...(includeInsights ? { includeInsights: true } : {}),
          ...(advanced ? { advanced: true } : {}),
        } as OAuthStatePayload,
        env.JWT_SECRET,
        { expiresIn: '15m' }
      );
      const authUrl = getOAuthUrl(platform, state, credentials, {
        includeInsights,
        ...(rerequest ? { authType: 'rerequest' as const } : {}),
      });
      await logOAuthAudit(
        'social_oauth_started',
        {
          platform,
          redirectUri: credentials.redirectUri,
          includeInsights: Boolean(includeInsights),
          advanced: Boolean(advanced),
          rerequest: Boolean(rerequest),
        },
        req.user!.id
      );
      res.json({
        authUrl,
        platform,
        ...(metaPlatform
          ? {
              mode: advanced ? 'advanced' : includeInsights ? 'insights' : 'standard',
              scopes: requestedMetaScopes(platform, includeInsights),
            }
          : {}),
      });
    } catch (err: any) {
      await logOAuthAudit(
        'social_oauth_failed',
        { platform, stage: 'start', error: 'auth_url_failed', detail: safeOAuthDetail(err?.message) },
        req.user!.id
      );
      res.status(400).json({ error: err.message || 'OAuth not configured for this platform' });
    }
  }
);

// ============================================================================
// GET /api/social/oauth/:platform/callback — OAuth callback
// No Bearer auth here: the provider redirects the browser. Identity comes from
// the signed `state` token created by GET /oauth/:platform.
// ============================================================================
router.get(
  '/oauth/:platform/callback',
  async (req: Request, res: Response) => {
    const { platform } = req.params;
    const { code, error, state, error_description: errorDescription } = req.query as {
      code?: string;
      error?: string;
      state?: string;
      error_description?: string;
    };

    if (!isPlatform(platform)) {
      return redirectToWeb(res, '/social', { error: 'unsupported_platform' });
    }
    if (error) {
      // Facebook reports denials / permission problems as error=access_denied with
      // a human-readable error_description that tells the owner what to fix.
      const detail = safeOAuthDetail(errorDescription);
      let stateUserId: string | null = null;
      let errorState: OAuthStatePayload | null = null;
      if (state) {
        try {
          const decoded = jwt.verify(state, env.JWT_SECRET) as OAuthStatePayload;
          if (decoded.typ === 'social_oauth' && decoded.platform === platform) {
            errorState = decoded;
            stateUserId = decoded.userId;
          }
        } catch {
          /* state may be absent/invalid on provider errors */
        }
      }
      const requested = errorState
        ? requestedMetaScopes(platform, Boolean(errorState.includeInsights))
        : [];
      await logOAuthAudit(
        'social_oauth_failed',
        {
          platform,
          stage: 'provider_denied',
          error: String(error),
          detail,
          ...(errorState?.advanced ? { advanced: true } : {}),
          ...(errorState?.retry ? { retry: true } : {}),
        },
        stateUserId
      );
      return redirectToWeb(res, '/social', {
        error: `oauth_${error}`,
        platform,
        ...(detail ? { detail } : {}),
        // For Meta, tell the UI which permissions are still missing so the help
        // panel can list them and offer the Advanced Permissions retry.
        ...(requested.length > 0
          ? {
              permissions: 'incomplete',
              missing_scopes: requested.join(','),
              ...(errorState?.advanced ? { advanced: '1' } : {}),
              ...(errorState?.retry ? { retried: '1' } : {}),
            }
          : {}),
      });
    }
    if (!code) {
      await logOAuthAudit('social_oauth_failed', { platform, stage: 'callback', error: 'no_code' }, null);
      return redirectToWeb(res, '/social', { error: 'no_code', platform });
    }
    if (!state) {
      await logOAuthAudit('social_oauth_failed', { platform, stage: 'callback', error: 'missing_state' }, null);
      return redirectToWeb(res, '/social', { error: 'missing_state', platform });
    }

    let statePayload: OAuthStatePayload;
    try {
      const decoded = jwt.verify(state, env.JWT_SECRET) as OAuthStatePayload;
      if (decoded.typ !== 'social_oauth' || decoded.platform !== platform || !decoded.userId) {
        throw new Error('state mismatch');
      }
      statePayload = decoded;
    } catch {
      await logOAuthAudit('social_oauth_failed', { platform, stage: 'callback', error: 'invalid_state' }, null);
      return redirectToWeb(res, '/social', { error: 'invalid_state', platform });
    }

    const user = await db.user.findUnique({ where: { id: statePayload.userId } });
    if (!user || !user.isActive || user.deletedAt) {
      await logOAuthAudit('social_oauth_failed', { platform, stage: 'callback', error: 'invalid_user' }, null);
      return redirectToWeb(res, '/social', { error: 'invalid_user', platform });
    }
    const userId = user.id;

    try {
      const tokens = await exchangeOAuthCode(platform, code);
      if (!tokens.accessToken) {
        throw new Error('Token exchange returned no access token');
      }

      // Record what Meta actually granted when debug_token returned it,
      // otherwise fall back to the scopes requested for this OAuth flow.
      const includeInsights = Boolean(statePayload.includeInsights);
      const requestedScopes = requestedMetaScopes(platform, includeInsights);
      const metaGrantedScopes =
        tokens.grantedScopes && tokens.grantedScopes.length > 0
          ? tokens.grantedScopes
          : requestedScopes;

      if (platform === 'facebook') {
        const stored = await socialPublishingService.storeTokens(
          userId,
          'facebook',
          tokens.accountName || 'Facebook Page',
          tokens.accountId || '',
          {
            accessToken: tokens.pageAccessToken || tokens.accessToken,
            refreshToken: tokens.refreshToken,
            // Page tokens do not expire (debug_token expires_at=0), so do NOT
            // copy the short-lived user token's expires_in into tokenExpiresAt.
            pageId: tokens.pageId || tokens.accountId,
            profilePictureUrl: tokens.accountPictureUrl,
            pageCategory: tokens.accountCategory,
            scopes: metaGrantedScopes,
          }
        );

        const igAccounts = tokens.instagramAccounts || [];
        for (const ig of igAccounts) {
          await socialPublishingService.storeTokens(
            userId,
            'instagram',
            ig.instagramUsername || 'Instagram Account',
            ig.instagramAccountId,
            {
              accessToken: ig.accessToken || tokens.pageAccessToken || tokens.accessToken,
              pageId: ig.instagramAccountId,
              profilePictureUrl: ig.instagramProfilePictureUrl,
              scopes: metaGrantedScopes,
            }
          );
        }
        if (igAccounts.length > 0) {
          await db.socialAccount.update({
            where: { id: stored.id },
            data: {
              instagramAccountId: igAccounts[0].instagramAccountId,
              instagramAccountUsername: igAccounts[0].instagramUsername,
            },
          });
        }

        await db.auditLog.create({
          data: {
            userId,
            action: 'social_oauth_connect',
            resourceType: 'social_account',
            resourceId: stored.id,
            details: {
              platform,
              accountName: tokens.accountName,
              accountId: tokens.accountId,
              instagramAccounts: igAccounts.length,
              ...(tokens.grantedScopes ? { grantedScopes: tokens.grantedScopes } : {}),
            },
          },
        });

        // Advanced/insights flows: if Meta did not grant every requested
        // permission, re-open Meta's dialog once automatically with
        // auth_type=rerequest before reporting the final result.
        const retryUrl = await buildMetaAutoRetryUrl(platform, userId, statePayload, tokens.grantedScopes);
        if (retryUrl) return res.redirect(retryUrl);

        const permissionParams = metaPermissionParams(
          platform,
          includeInsights,
          tokens.grantedScopes,
          Boolean(statePayload.retry)
        );
        return redirectToWeb(res, '/social', {
          connected: 'facebook',
          instagram: igAccounts.length > 0 ? 'true' : 'false',
          ...permissionParams,
        });
      }

      if (platform === 'instagram') {
        const stored = await socialPublishingService.storeTokens(
          userId,
          'instagram',
          tokens.accountName || 'Instagram Account',
          tokens.accountId || '',
          {
            accessToken: tokens.pageAccessToken || tokens.accessToken,
            pageId: tokens.pageId || tokens.accountId,
            profilePictureUrl: tokens.accountPictureUrl,
            scopes: metaGrantedScopes,
          }
        );
        await db.auditLog.create({
          data: {
            userId,
            action: 'social_oauth_connect',
            resourceType: 'social_account',
            resourceId: stored.id,
            details: {
              platform,
              accountName: tokens.accountName,
              accountId: tokens.accountId,
              ...(tokens.grantedScopes ? { grantedScopes: tokens.grantedScopes } : {}),
            },
          },
        });

        const retryUrl = await buildMetaAutoRetryUrl(platform, userId, statePayload, tokens.grantedScopes);
        if (retryUrl) return res.redirect(retryUrl);

        const permissionParams = metaPermissionParams(
          platform,
          includeInsights,
          tokens.grantedScopes,
          Boolean(statePayload.retry)
        );
        return redirectToWeb(res, '/social', { connected: 'instagram', ...permissionParams });
      }

      const stored = await socialPublishingService.storeTokens(
        userId,
        platform,
        tokens.accountName || platform,
        tokens.accountId || '',
        {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresIn: tokens.expiresIn,
          pageId: tokens.pageId,
          profilePictureUrl: tokens.accountPictureUrl,
        }
      );

      await db.auditLog.create({
        data: {
          userId,
          action: 'social_oauth_connect',
          resourceType: 'social_account',
          resourceId: stored.id,
          details: { platform, accountName: tokens.accountName, accountId: tokens.accountId },
        },
      });

      logger.info({ userId, platform, accountName: tokens.accountName }, 'Social OAuth connected');
      return redirectToWeb(res, '/social', { connected: platform });
    } catch (err: any) {
      logger.error({ platform, userId, error: err.message }, 'OAuth callback failed');
      const detail = safeOAuthDetail(err?.message);
      await logOAuthAudit(
        'social_oauth_failed',
        { platform, stage: 'token_exchange', error: 'exchange_failed', detail },
        userId
      );
      return redirectToWeb(res, '/social', {
        error: 'exchange_failed',
        platform,
        ...(detail ? { detail } : {}),
      });
    }
  }
);

// ============================================================================
// GET /api/social/accounts — list connected accounts for the CURRENT user only
// ============================================================================
router.get(
  '/accounts',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const accounts = await socialPublishingService.getAccounts(req.user!.id);
    res.json({
      accounts,
      configured: await getOAuthConfigStatus(),
    });
  }
);

// ============================================================================
// GET /api/social/published — publishing history for the current user's accounts
// ============================================================================
router.get(
  '/published',
  authenticate,
  async (req: AuthenticatedRequest, res: Response) => {
    const published = await db.publishedContent.findMany({
      where: { socialAccount: { userId: req.user!.id } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        contentItem: { select: { id: true, title: true, format: true, status: true } },
      },
    });
    res.json({ published });
  }
);

// ============================================================================
// POST /api/social/accounts/:id/test — test a connected account (owner-scoped)
// ============================================================================
router.post(
  '/accounts/:id/test',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  async (req: AuthenticatedRequest, res: Response) => {
    const account = await db.socialAccount.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!account) return res.status(404).json({ success: false, error: 'Social account not found' });

    const result = await socialPublishingService.testConnection(account.id);

    await db.socialAccount.update({
      where: { id: account.id },
      data: result.success
        ? {
            isVerified: true,
            lastSyncAt: new Date(),
            ...(result.accountInfo?.name ? { accountName: result.accountInfo.name } : {}),
            ...(result.accountInfo?.category ? { pageCategory: result.accountInfo.category } : {}),
            ...(result.accountInfo?.picture ? { profilePictureUrl: result.accountInfo.picture } : {}),
          }
        : { isVerified: false },
    });

    res.json(result);
  }
);

// ============================================================================
// POST /api/social/publish — publish the user's own content to their own account
// ============================================================================
router.post(
  '/publish',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(SocialPublishSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const { content_item_id, platform, social_account_id, scheduled_for } = req.body;

    // Strict per-user ownership: you can only publish through YOUR OWN connected account.
    const account = await db.socialAccount.findFirst({
      where: { id: social_account_id, userId: req.user!.id },
    });
    if (!account) {
      return res.status(403).json({
        success: false,
        error: 'Social account not found for your user. Connect your own account first.',
      });
    }
    if (account.platform !== platform) {
      return res.status(400).json({
        success: false,
        error: `Account platform (${account.platform}) does not match requested platform (${platform})`,
      });
    }

    // Strict per-user ownership: you can only publish YOUR OWN content.
    const item = await db.contentItem.findFirst({
      where: { id: content_item_id, createdBy: req.user!.id },
      select: { id: true },
    });
    if (!item) {
      return res.status(404).json({ success: false, error: 'Content item not found' });
    }

    // Scheduled posts publish automatically at their scheduled time via the
    // scheduler (no approval step). This endpoint publishes immediately.
    if (scheduled_for && new Date(scheduled_for).getTime() > Date.now() + 60_000) {
      return res.status(400).json({
        success: false,
        error:
          'Future scheduling is not done from this endpoint. Open the content item, set "Scheduled for" and save the schedule — it will publish automatically at that time.',
      });
    }

    try {
      const result = await socialPublishingService.publish({
        contentItemId: content_item_id,
        platform: platform as SocialPlatform,
        socialAccountId: social_account_id,
        skipApproval: true,
      });
      res.status(result.success ? 200 : 422).json(result);
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 400;
      res.status(status).json({ success: false, error: err.message || 'Publish failed' });
    }
  }
);

// ============================================================================
// DELETE /api/social/accounts/:id — disconnect the user's own account
// ============================================================================
router.delete(
  '/accounts/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await db.socialAccount.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
      select: { id: true, platform: true },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Social account not found' });
    }

    // Soft-disconnect: keeps publishing history intact (PublishedContent references the
    // account) while removing it from the user's active accounts. Reconnecting the same
    // account re-activates the row in storeTokens().
    await db.socialAccount.update({
      where: { id: existing.id },
      data: {
        isActive: false,
        isVerified: false,
        instagramAccountId: null,
        instagramAccountUsername: null,
      },
    });

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'social_account_disconnect',
        resourceType: 'social_account',
        resourceId: existing.id,
        details: { platform: existing.platform },
      },
    });

    res.json({ message: 'Social account disconnected' });
  }
);

export default router;
