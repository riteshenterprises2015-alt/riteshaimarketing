/**
 * Social Media Publishing Service
 * OAuth authentication + publishing to YouTube, Facebook, Instagram, LinkedIn.
 * Tokens encrypted at rest. Retry + failure logging.
 */

import { logger } from '../../lib/logger';
import { db } from '../../lib/db';
import { encrypt, decrypt } from '../../lib/encryption';
import { META_GRAPH_VERSION } from '../../lib/meta-graph';
import { isKnownVideoPageUrl } from '../../lib/video-url';
import {
  ApprovalFlowError,
  resolveLatestMedia,
  socialPlatformsOf,
  validateApprovalForPublish,
  type ResolvedMedia,
} from '../content-approval';
import {
  type OAuthCredentials,
  type OAuthPlatform,
  META_OAUTH_SCOPES,
  getEnvOAuthUrlParts,
  getMetaOAuthScopes,
  metaErrorMessage,
  missingMetaScopes,
  resolveOAuthCredentials,
} from './oauth-config';

export type SocialPlatform = OAuthPlatform;

// Re-exported so existing imports from the social-publishing service keep working.
export {
  META_INSIGHTS_SCOPES,
  META_OAUTH_SCOPES,
  META_PROVIDER,
  getEnvOAuthCredentials,
  getMetaIntegrationSummary,
  getMetaOAuthScopes,
  getMetaRedirectUris,
  getOAuthConfigStatus,
  isMetaEnvManaged,
  missingMetaScopes,
  resolveOAuthCredentials,
  verifyGoogleSetup,
  verifyLinkedInSetup,
  verifyMetaSetup,
} from './oauth-config';
export type {
  GoogleSetupCheck,
  GoogleSetupVerifyResult,
  LinkedInSetupCheck,
  LinkedInSetupVerifyResult,
  MetaIntegrationSummary,
  MetaSetupCheck,
  MetaSetupVerifyResult,
  OAuthCredentials,
} from './oauth-config';

export interface SocialAccountInfo {
  id: string;
  platform: string;
  accountName: string;
  accountId: string;
  pageId?: string | null;
  profilePictureUrl?: string | null;
  pageCategory?: string | null;
  instagramAccountId?: string | null;
  instagramAccountUsername?: string | null;
  accessTokenScopes?: string[] | null;
  lastSyncAt?: Date | null;
  isVerified?: boolean | null;
  isActive: boolean;
}

export interface PublishInput {
  contentItemId: string;
  contentVersionId?: string;
  platform: SocialPlatform;
  scheduledFor?: Date;
  socialAccountId: string;
  /** Internal: when retrying a FAILED PublishedContent row, update that row instead of creating a new one. */
  retryOfId?: string;
  /**
   * Direct publishing (manual publish / scheduled auto-publish). Scheduled
   * content goes live automatically, so no owner approval row is required.
   * The publisher still resolves the latest READY media for the version and
   * keeps the per-version idempotency + retry-attempt limits.
   */
  skipApproval?: boolean;
}

export interface PublishResult {
  success: boolean;
  externalPostId?: string;
  externalUrl?: string;
  error?: string;
  scheduledFor?: Date;
  /** True when this exact version was already published to the platform and no duplicate post was made. */
  alreadyPublished?: boolean;
}

export interface MetaAccountInfo {
  id: string;
  name: string;
  category?: string;
  picture?: string;
  instagram_account?: {
    id: string;
    username: string;
    profile_picture_url?: string;
  };
  access_token?: string;
  expires_in?: number;
}

// ============================================================================
// OAuth URL builders
// ============================================================================

/**
 * Build the provider authorization URL.
 * Pass `credentials` resolved via resolveOAuthCredentials() (env or owner-saved
 * Meta app config). When omitted, only env credentials are used (legacy/tests).
 */
export function getOAuthUrl(
  platform: SocialPlatform,
  state?: string,
  credentials?: OAuthCredentials | null,
  options?: {
    includeInsights?: boolean;
    /**
     * Meta only: pass `auth_type=rerequest` so the login dialog re-asks for
     * permissions the owner previously declined or left unticked.
     */
    authType?: 'rerequest';
  }
): string {
  const resolved = credentials === undefined ? getEnvOAuthUrlParts(platform) : credentials;
  const redirectUri = resolved?.redirectUri || '';
  const clientId = resolved?.clientId || '';

  if (!redirectUri || !clientId) {
    throw new Error(`${platform} OAuth not configured`);
  }

  const stateParam = state ? `state=${encodeURIComponent(state)}&` : '';

  switch (platform) {
    case 'youtube':
      return `https://accounts.google.com/o/oauth2/v2/auth?` +
        `client_id=${encodeURIComponent(clientId)}&` +
        `redirect_uri=${encodeURIComponent(redirectUri)}&` +
        `response_type=code&` +
        `scope=${encodeURIComponent('https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly')}&` +
        `access_type=offline&prompt=consent&` +
        stateParam;

    case 'facebook':
    case 'instagram': {
      // Instagram Business publishing goes through Facebook Login (same Meta app + linked Page).
      // Default = minimal scopes; insights permissions are opt-in.
      // `auth_type=rerequest` makes Meta re-prompt for previously declined
      // permissions (used by Advanced Permissions and the auto-retry).
      const metaParams = [
        `client_id=${encodeURIComponent(clientId)}`,
        `redirect_uri=${encodeURIComponent(redirectUri)}`,
        'response_type=code',
        `scope=${encodeURIComponent(getMetaOAuthScopes(Boolean(options?.includeInsights)).join(','))}`,
        ...(state ? [`state=${encodeURIComponent(state)}`] : []),
        ...(options?.authType === 'rerequest' ? ['auth_type=rerequest'] : []),
      ];
      return `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth?${metaParams.join('&')}`;
    }

    case 'linkedin':
      return `https://www.linkedin.com/oauth/v2/authorization?` +
        `client_id=${encodeURIComponent(clientId)}&` +
        `redirect_uri=${encodeURIComponent(redirectUri)}&` +
        `response_type=code&` +
        `scope=${encodeURIComponent('openid profile w_member_social')}&` +
        stateParam;

    default:
      throw new Error(`Unknown platform: ${platform}`);
  }
}

// ============================================================================
// Token exchange
// ============================================================================

export async function exchangeOAuthCode(
  platform: SocialPlatform,
  code: string
): Promise<{
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  accountName?: string;
  accountId?: string;
  pageId?: string;
  pageAccessToken?: string;
  accountPictureUrl?: string;
  accountCategory?: string;
  /** Permissions Meta actually granted (from debug_token), when available. */
  grantedScopes?: string[];
  instagramAccounts?: Array<{
    instagramAccountId: string;
    instagramUsername: string;
    instagramProfilePictureUrl?: string;
    accessToken: string;
    pageId?: string;
  }>;
}> {
  const credentials = await resolveOAuthCredentials(platform);
  if (!credentials) {
    throw new Error(`${platform} OAuth not configured`);
  }

  switch (platform) {
    case 'youtube':
      return exchangeYouTubeToken(code, credentials);
    case 'facebook':
      return exchangeFacebookToken(code, credentials);
    case 'instagram':
      return exchangeInstagramToken(code, credentials);
    case 'linkedin':
      return exchangeLinkedInToken(code, credentials);
    default:
      throw new Error(`Unknown platform: ${platform}`);
  }
}

async function exchangeYouTubeToken(code: string, creds: OAuthCredentials) {
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: creds.redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const data = (await resp.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  } | null;
  if (!resp.ok || !data?.access_token) {
    const reason = data?.error_description || data?.error || `HTTP ${resp.status}`;
    throw new Error(`YouTube token exchange failed: ${reason}`);
  }

  // Resolve the real YouTube channel (name + channel id) for the connected Google account.
  const channelResp = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
    { headers: { Authorization: `Bearer ${data.access_token}` } }
  );
  const channelData = (await channelResp.json().catch(() => null)) as {
    items?: Array<{
      id?: string;
      snippet?: { title?: string; thumbnails?: { default?: { url?: string } } };
    }>;
    error?: { message?: string };
  } | null;
  if (!channelResp.ok) {
    const reason = channelData?.error?.message || `HTTP ${channelResp.status}`;
    throw new Error(`YouTube channel lookup failed: ${reason}`);
  }
  const channel = channelData?.items?.[0];
  if (!channel?.id) {
    throw new Error(
      'No YouTube channel found for this Google account. Create a YouTube channel first, then click Connect YouTube again.'
    );
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
    accountName: channel.snippet?.title || 'YouTube Channel',
    accountId: channel.id,
    accountPictureUrl: channel.snippet?.thumbnails?.default?.url,
  };
}

interface MetaPageNode {
  id: string;
  name: string;
  category?: string;
  picture?: { data?: { url?: string } };
  instagram_business_account?: { id?: string; username?: string; profile_picture_url?: string };
  access_token?: string;
}

const META_PAGE_FIELDS =
  'id,name,category,picture{url},instagram_business_account{id,username,profile_picture_url},access_token';
const META_IG_PAGE_FIELDS =
  'id,name,access_token,instagram_business_account{id,username,profile_picture_url}';

/**
 * Discover the Facebook Pages a user token can manage.
 *
 * Pages owned by a Meta Business Portfolio are hidden from /me/accounts
 * unless the token has business_management; when the classic edge is empty,
 * walk the user's businesses (owned + client Pages) as a fallback.
 */
async function fetchUserPages(
  userAccessToken: string,
  fields: string
): Promise<{ pages: MetaPageNode[]; diagnostics: string }> {
  const token = encodeURIComponent(userAccessToken);
  const pages: MetaPageNode[] = [];
  const seen = new Set<string>();
  const add = (list: MetaPageNode[] | undefined) => {
    for (const page of list || []) {
      if (page?.id && !seen.has(page.id)) {
        seen.add(page.id);
        pages.push(page);
      }
    }
  };

  const directResp = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/me/accounts?` +
    `access_token=${token}&fields=${fields}&limit=100`
  );
  const directJson = (await directResp.json().catch(() => null)) as
    | { data?: MetaPageNode[]; error?: { message?: string } }
    | null;
  if (!directResp.ok) {
    throw new Error(`Facebook pages fetch failed: ${metaErrorMessage(directJson, `HTTP ${directResp.status}`)}`);
  }
  add(directJson?.data);
  if (pages.length > 0) return { pages, diagnostics: `me/accounts=${pages.length}` };

  // Fallback: Business Portfolio managed Pages (needs business_management).
  const bizResp = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/me/businesses?` +
    `access_token=${token}&fields=id,name&limit=100`
  );
  const bizJson = (await bizResp.json().catch(() => null)) as
    | { data?: Array<{ id: string }>; error?: { message?: string } }
    | null;
  if (!bizResp.ok) {
    const reason = metaErrorMessage(bizJson, `HTTP ${bizResp.status}`).slice(0, 100);
    return { pages, diagnostics: `me/accounts=0; me/businesses failed: ${reason}` };
  }
  const businesses = bizJson?.data || [];
  for (const biz of businesses) {
    for (const edge of ['owned_pages', 'client_pages']) {
      const res = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${encodeURIComponent(biz.id)}/${edge}?` +
        `access_token=${token}&fields=${fields}&limit=100`
      );
      const json = (await res.json().catch(() => null)) as { data?: MetaPageNode[] } | null;
      if (res.ok) add(json?.data);
    }
  }
  return { pages, diagnostics: `me/accounts=0; businesses=${businesses.length}; business_pages=${pages.length}` };
}

/**
 * Ask Graph debug_token which permissions Meta actually granted to a user token.
 * Returns null when the lookup fails so the caller can fall back to the
 * scopes we requested (never blocks the OAuth connection itself).
 */
async function fetchMetaGrantedScopes(
  userAccessToken: string,
  creds: OAuthCredentials
): Promise<string[] | null> {
  try {
    const appToken = `${creds.clientId}|${creds.clientSecret}`;
    const resp = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/debug_token?` +
      `input_token=${encodeURIComponent(userAccessToken)}&` +
      `access_token=${encodeURIComponent(appToken)}`
    );
    const json = (await resp.json().catch(() => null)) as {
      data?: { scopes?: unknown };
      error?: { message?: string };
    } | null;
    const scopes = json?.data?.scopes;
    if (!resp.ok || !Array.isArray(scopes)) return null;
    return scopes.map((s) => String(s)).filter(Boolean);
  } catch {
    return null;
  }
}

async function exchangeFacebookToken(code: string, creds: OAuthCredentials) {
  // Step 1: Exchange code for short-lived user access token
  const resp = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token?` +
    `client_id=${encodeURIComponent(creds.clientId)}&` +
    `redirect_uri=${encodeURIComponent(creds.redirectUri)}&` +
    `client_secret=${encodeURIComponent(creds.clientSecret)}&` +
    `code=${encodeURIComponent(code)}`
  );
  const data = (await resp.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    id?: string;
    error?: { message?: string };
  } | null;
  if (!resp.ok) {
    throw new Error(`Facebook token exchange failed: ${metaErrorMessage(data, `HTTP ${resp.status}`)}`);
  }
  const userAccessToken = data?.access_token || '';
  const userId = data?.id || '';

  if (!userAccessToken) throw new Error('Facebook token exchange returned no access token');

  // Step 2: Get user's Facebook pages (with linked Instagram Business accounts)
  const [{ pages, diagnostics }, grantedScopes] = await Promise.all([
    fetchUserPages(userAccessToken, META_PAGE_FIELDS),
    fetchMetaGrantedScopes(userAccessToken, creds),
  ]);

  if (pages.length === 0) {
    throw new Error(
      `No Facebook Page found for this account (${diagnostics}). Make sure your Facebook account manages a Page and you approved all requested permissions (pages_show_list, business_management, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish).`
    );
  }
  const primary = pages[0];

  return {
    accessToken: userAccessToken,
    expiresIn: data?.expires_in,
    accountName: primary?.name || 'Facebook Page',
    accountId: primary?.id || userId,
    pageId: primary?.id,
    accountPictureUrl: primary?.picture?.data?.url,
    accountCategory: primary?.category,
    pageAccessToken: primary ? primary.access_token : undefined,
    grantedScopes: grantedScopes || undefined,
    instagramAccounts: pages
      .filter(p => p.instagram_business_account?.id)
      .map(p => ({
        instagramAccountId: p.instagram_business_account!.id!,
        instagramUsername: p.instagram_business_account!.username || '',
        instagramProfilePictureUrl: p.instagram_business_account!.profile_picture_url,
        accessToken: p.access_token || '',
        pageId: p.instagram_business_account!.id!,
      })),
  };
}

async function exchangeInstagramToken(code: string, creds: OAuthCredentials) {
  // Instagram Business publishing uses Facebook Login: exchange the code for a
  // user token, then resolve the Page-linked Instagram Business account.
  const resp = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/oauth/access_token?` +
    `client_id=${encodeURIComponent(creds.clientId)}&` +
    `redirect_uri=${encodeURIComponent(creds.redirectUri)}&` +
    `client_secret=${encodeURIComponent(creds.clientSecret)}&` +
    `code=${encodeURIComponent(code)}`
  );
  const data = (await resp.json().catch(() => null)) as {
    access_token?: string;
    error?: { message?: string };
  } | null;
  if (!resp.ok) {
    throw new Error(`Instagram token exchange failed: ${metaErrorMessage(data, `HTTP ${resp.status}`)}`);
  }
  const userAccessToken = data?.access_token || '';
  if (!userAccessToken) throw new Error('Instagram token exchange returned no access token');

  const [{ pages, diagnostics }, grantedScopes] = await Promise.all([
    fetchUserPages(userAccessToken, META_IG_PAGE_FIELDS),
    fetchMetaGrantedScopes(userAccessToken, creds),
  ]);

  for (const page of pages) {
    const ig = page.instagram_business_account;
    if (ig?.id) {
      return {
        accessToken: page.access_token || userAccessToken,
        accountName: ig.username || 'Instagram Account',
        accountId: ig.id,
        pageId: ig.id,
        pageAccessToken: page.access_token || userAccessToken,
        accountPictureUrl: ig.profile_picture_url,
        grantedScopes: grantedScopes || undefined,
      };
    }
  }
  throw new Error(
    `No Instagram Business account is linked to any Facebook Page you manage (${diagnostics}). Make sure your Instagram account is Professional/Business and linked to the Facebook Page, and approve all requested permissions (business_management, pages_show_list, instagram_basic, instagram_content_publish).`
  );
}

async function exchangeLinkedInToken(code: string, creds: OAuthCredentials) {
  const resp = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: creds.redirectUri,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
    }),
  });
  const data = (await resp.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  } | null;
  if (!resp.ok || !data?.access_token) {
    const reason = data?.error_description || data?.error || `HTTP ${resp.status}`;
    throw new Error(`LinkedIn token exchange failed: ${reason}`);
  }

  // Resolve the real LinkedIn member (name + sub) so posts use the correct author URN.
  const profileResp = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${data.access_token}` },
  });
  const profile = (await profileResp.json().catch(() => null)) as {
    sub?: string;
    name?: string;
    given_name?: string;
    family_name?: string;
    picture?: string;
    message?: string;
  } | null;
  if (!profileResp.ok) {
    throw new Error(
      `LinkedIn profile lookup failed: ${profile?.message || `HTTP ${profileResp.status}`}. ` +
        'Add the "Sign In with LinkedIn using OpenID Connect" and "Share on LinkedIn" products to the LinkedIn app, then reconnect.'
    );
  }
  if (!profile?.sub) {
    throw new Error(
      'LinkedIn did not return a member id. Add the "Sign In with LinkedIn using OpenID Connect" product to the LinkedIn app (scopes openid, profile) and reconnect.'
    );
  }

  const displayName =
    [profile.given_name, profile.family_name].filter(Boolean).join(' ').trim() ||
    profile.name ||
    'LinkedIn Profile';

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
    accountName: displayName,
    accountId: profile.sub,
    accountPictureUrl: profile.picture,
  };
}

// ============================================================================
// Platform-specific publishing
// ============================================================================

interface PublisherContext {
  pageId?: string | null;
  /** Public http(s) URL of the approved image/video snapshot (null when the post is text-only). */
  media: ResolvedMedia | null;
  targetUrl?: string | null;
}

/** Append the approved target URL to the post text when it is not already there. */
function withTargetUrl(text: string | null | undefined, targetUrl?: string | null): string {
  const base = String(text || '').trim();
  const url = String(targetUrl || '').trim();
  if (!url) return base;
  if (base.includes(url)) return base;
  return base ? `${base}\n\n${url}` : url;
}

type PublisherFn = (
  accessToken: string,
  input: PublishInput,
  version: any,
  ctx: PublisherContext
) => Promise<PublishResult>;

function youtubeErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    const err = parsed?.error;
    if (typeof err === 'string') return parsed.error_description || err;
    if (err && typeof err === 'object') {
      const msg = typeof err.message === 'string' ? err.message : '';
      const reasons = Array.isArray(err.errors)
        ? err.errors
            .map((e: any) => e?.reason)
            .filter(Boolean)
            .slice(0, 2)
            .join(', ')
        : '';
      const combined = [msg, reasons ? `(${reasons})` : ''].filter(Boolean).join(' ');
      if (combined) return combined;
    }
  } catch {
    /* fall through to raw text */
  }
  return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 300);
}

async function publishToYouTube(
  accessToken: string,
  input: PublishInput,
  version: any,
  ctx: PublisherContext
): Promise<PublishResult> {
  const media = ctx.media;
  if (media && isKnownVideoPageUrl(media.url)) {
    return {
      success: false,
      error:
        'YouTube upload needs a direct video file (MP4/MOV) URL — a YouTube/Vimeo page link cannot be uploaded as a video file.',
    };
  }
  if (!media || media.type !== 'video') {
    return {
      success: false,
      error:
        'YouTube upload requires an approved video. Generate or attach a video to the content item and get a fresh owner approval first.',
    };
  }

  // Download the exact approved media file from its public URL before uploading.
  let videoBytes: Buffer;
  try {
    const mediaResp = await fetch(media.url);
    if (!mediaResp.ok) {
      return {
        success: false,
        error: `Could not download the approved video for YouTube (HTTP ${mediaResp.status}).`,
      };
    }
    videoBytes = Buffer.from(await mediaResp.arrayBuffer());
  } catch (err: any) {
    return {
      success: false,
      error: `Could not download the approved video for YouTube: ${err?.message || 'network error'}`,
    };
  }
  if (videoBytes.byteLength === 0) {
    return { success: false, error: 'Approved video file is empty; nothing was uploaded to YouTube.' };
  }

  const title = String(version.youtubeTitle || version.caption || 'Untitled').trim().slice(0, 100) || 'Untitled';
  const description = withTargetUrl(version.youtubeDescription || version.caption || '', ctx.targetUrl).slice(0, 4900);
  const tags = Array.isArray(version.hashtags)
    ? version.hashtags
        .map((t: any) => String(t).replace(/^#/, '').trim())
        .filter(Boolean)
        .slice(0, 15)
    : [];

  // Step 1: open a resumable upload session for the approved video.
  const initResp = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'video/*',
        'X-Upload-Content-Length': String(videoBytes.byteLength),
      },
      body: JSON.stringify({
        snippet: { title, description, tags, categoryId: '22' },
        status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
      }),
    }
  );
  if (!initResp.ok) {
    const text = await initResp.text().catch(() => '');
    return {
      success: false,
      error: `YouTube publish failed: ${youtubeErrorMessage(text) || `HTTP ${initResp.status}`}`,
    };
  }
  const uploadUrl = initResp.headers.get('location');
  if (!uploadUrl || !/^https:\/\/www\.googleapis\.com\//i.test(uploadUrl)) {
    return { success: false, error: 'YouTube did not return a valid resumable upload URL.' };
  }

  // Step 2: upload the video bytes to the returned session URL.
  const uploadResp = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'video/*',
    },
    body: videoBytes,
  });
  const uploadText = await uploadResp.text().catch(() => '');
  if (!uploadResp.ok) {
    return {
      success: false,
      error: `YouTube publish failed: ${youtubeErrorMessage(uploadText) || `HTTP ${uploadResp.status}`}`,
    };
  }

  let data: { id?: string } = {};
  try {
    data = JSON.parse(uploadText) as { id?: string };
  } catch {
    /* handled below */
  }
  if (!data.id) {
    return { success: false, error: 'YouTube upload finished but returned no video ID.' };
  }
  return {
    success: true,
    externalPostId: data.id,
    externalUrl: `https://www.youtube.com/watch?v=${data.id}`,
    scheduledFor: input.scheduledFor,
  };
}

/**
 * How Facebook should publish the approved media:
 * - "link": a YouTube/Vimeo page URL is an HTML page, not a downloadable media
 *   file. Meta's /videos and /photos endpoints reject it (e.g. error 351
 *   "Corrupt Video"), so share it on the Page feed and let Facebook render the
 *   playable link preview.
 * - "photo" / "video": direct media URLs go through /photos or /videos.
 * - "text": no media attached.
 */
export function facebookPublishMediaKind(
  media: ResolvedMedia | null
): 'link' | 'photo' | 'video' | 'text' {
  if (!media) return 'text';
  if (isKnownVideoPageUrl(media.url)) return 'link';
  return media.type === 'video' ? 'video' : 'photo';
}

/**
 * Instagram can only publish real image/video files fetched from a direct
 * public URL. It has no link-post format, so a YouTube/Vimeo page link must be
 * rejected before calling Meta with an actionable message.
 */
export function instagramUnsupportedMediaReason(media: ResolvedMedia | null): string | null {
  if (!media) {
    return 'Instagram requires an approved image or video. Upload media and get a fresh owner approval.';
  }
  if (isKnownVideoPageUrl(media.url)) {
    return (
      'Instagram cannot publish a YouTube/Vimeo page link as a post: it needs a direct image (JPG/PNG) ' +
      'or video (MP4/MOV) file URL. Upload the actual media file for Instagram, or remove Instagram ' +
      "from this item's target platforms."
    );
  }
  return null;
}

const IG_CONTAINER_POLL_INTERVAL_MS = 2000;
const IG_CONTAINER_MAX_WAIT_MS = 45_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Instagram processes media containers asynchronously. Calling media_publish
 * before the container reaches FINISHED fails with 9007 / 2207027
 * "Media ID is not available — The media is not ready for publishing".
 */
export async function waitForInstagramContainer(
  creationId: string,
  accessToken: string,
  options: { pollIntervalMs?: number; maxWaitMs?: number } = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  const pollIntervalMs = options.pollIntervalMs ?? IG_CONTAINER_POLL_INTERVAL_MS;
  const maxWaitMs = options.maxWaitMs ?? IG_CONTAINER_MAX_WAIT_MS;
  const deadline = Date.now() + maxWaitMs;
  let lastStatus = 'UNKNOWN';

  for (;;) {
    let resp: Response;
    try {
      resp = await fetch(
        `https://graph.facebook.com/${META_GRAPH_VERSION}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
          accessToken
        )}`
      );
    } catch (err: any) {
      return {
        ok: false,
        error: `Instagram container status check failed: ${err?.message || 'network error'}`,
      };
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return {
        ok: false,
        error: `Instagram container status check failed: ${resp.status} ${text}`,
      };
    }

    const data = (await resp.json().catch(() => ({}))) as { status_code?: string; status?: string };
    lastStatus = String(data.status_code || 'UNKNOWN').toUpperCase();
    if (lastStatus === 'FINISHED') return { ok: true };
    if (lastStatus === 'ERROR' || lastStatus === 'EXPIRED') {
      return {
        ok: false,
        error:
          `Instagram could not process the approved media (${lastStatus}` +
          `${data.status ? `: ${data.status}` : ''}). Make sure the media URL is a publicly ` +
          'reachable direct image/video file (JPG/PNG/MP4/MOV).',
      };
    }

    if (Date.now() + pollIntervalMs > deadline) {
      return {
        ok: false,
        error:
          `Instagram media is still processing (status ${lastStatus}) after ` +
          `${Math.round(maxWaitMs / 1000)}s. Try publishing again in a minute.`,
      };
    }
    await sleep(pollIntervalMs);
  }
}

async function publishToFacebook(
  accessToken: string,
  input: PublishInput,
  version: any,
  ctx: PublisherContext
): Promise<PublishResult> {
  const targetId = ctx.pageId || 'me';
  const graph = `https://graph.facebook.com/${META_GRAPH_VERSION}/${targetId}`;
  const message = withTargetUrl(version.facebookCaption || version.caption || '', ctx.targetUrl);
  const media = ctx.media;
  const mediaKind = facebookPublishMediaKind(media);

  let endpoint: string;
  let body: Record<string, any>;
  let preferPostId = false;

  if (mediaKind === 'link') {
    // YouTube / Vimeo page URL: share as a Page feed link post (playable preview).
    endpoint = `${graph}/feed`;
    body = { message, link: media!.url, access_token: accessToken };
  } else if (mediaKind === 'photo') {
    // Publish a photo using the public URL the owner approved.
    endpoint = `${graph}/photos`;
    body = { url: media!.url, caption: message, published: true, access_token: accessToken };
    preferPostId = true;
  } else if (mediaKind === 'video') {
    endpoint = `${graph}/videos`;
    body = { file_url: media!.url, description: message, access_token: accessToken };
  } else {
    endpoint = `${graph}/feed`;
    body = { message, access_token: accessToken };
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    return { success: false, error: `Facebook publish failed: ${resp.status} ${text}` };
  }

  const data = (await resp.json()) as { id?: string; post_id?: string };
  const postId = preferPostId ? data.post_id || data.id : data.id;
  return {
    success: true,
    externalPostId: postId,
    externalUrl: postId ? `https://facebook.com/${postId}` : undefined,
  };
}

async function publishToInstagram(
  accessToken: string,
  input: PublishInput,
  version: any,
  ctx: PublisherContext
): Promise<PublishResult> {
  const media = ctx.media;
  const unsupportedReason = instagramUnsupportedMediaReason(media);
  if (unsupportedReason || !media) {
    return {
      success: false,
      error: unsupportedReason || 'Instagram requires an approved image or video.',
    };
  }

  const igUserId = ctx.pageId || 'me';
  const caption = withTargetUrl(version.instagramCaption || version.caption || '', ctx.targetUrl);
  const containerBody: Record<string, any> =
    media.type === 'video'
      ? { media_type: 'REELS', video_url: media.url, caption, access_token: accessToken }
      : { image_url: media.url, caption, access_token: accessToken };

  // Step 1: Create media container using the approved public media URL.
  const containerResp = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${igUserId}/media`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(containerBody),
    }
  );

  if (!containerResp.ok) {
    const text = await containerResp.text().catch(() => '');
    return { success: false, error: `Instagram container failed: ${containerResp.status} ${text}` };
  }

  const containerData = (await containerResp.json()) as { id?: string };
  const creationId = containerData.id;
  if (!creationId) {
    return { success: false, error: 'Instagram container creation returned no ID' };
  }

  // Step 2: wait for Meta to finish processing the container before publishing.
  const ready = await waitForInstagramContainer(creationId, accessToken);
  if (!ready.ok) {
    return { success: false, error: ready.error };
  }

  // Step 3: Publish
  const publishResp = await fetch(
    `https://graph.facebook.com/${META_GRAPH_VERSION}/${igUserId}/media_publish`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creation_id: creationId,
        access_token: accessToken,
      }),
    }
  );

  if (!publishResp.ok) {
    const text = await publishResp.text().catch(() => '');
    return { success: false, error: `Instagram publish failed: ${publishResp.status} ${text}` };
  }

  const publishData = (await publishResp.json()) as { id?: string };
  return {
    success: true,
    externalPostId: publishData.id,
    externalUrl: publishData.id ? `https://instagram.com/p/${publishData.id}` : undefined,
  };
}

async function publishToLinkedIn(
  accessToken: string,
  input: PublishInput,
  version: any,
  ctx: PublisherContext
): Promise<PublishResult> {
  // Get user profile for author URN
  const profileResp = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const profile = (await profileResp.json().catch(() => null)) as { sub?: string; message?: string } | null;
  if (!profileResp.ok || !profile?.sub) {
    return {
      success: false,
      error: `LinkedIn profile fetch failed: ${profile?.message || `HTTP ${profileResp.status}`}`,
    };
  }
  const authorUrn = `urn:li:person:${profile.sub}`;

  const media = ctx.media;
  const shareBody: any = {
    author: authorUrn,
    lifecycleState: 'PUBLISHED',
    specificContent: {
      'com.linkedin.ugc.ShareContent': {
        shareCommentary: {
          text: withTargetUrl(version.linkedinPost || version.caption || '', ctx.targetUrl),
        },
        shareMediaCategory: media ? (media.type === 'video' ? 'VIDEO' : 'IMAGE') : 'NONE',
      },
    },
    visibility: {
      'com.linkedin.ugc.MemberVisibility': 'PUBLIC',
    },
  };

  if (media) {
    shareBody.specificContent['com.linkedin.ugc.ShareContent'].shareMedia = [
      {
        status: 'READY',
        originalUrl: media.url,
        title: 'Ritesh Enterprises',
      },
    ];
  }

  const resp = await fetch('https://api.linkedin.com/v2/shares', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify(shareBody),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    return { success: false, error: `LinkedIn publish failed: ${resp.status} ${text}` };
  }

  const data = (await resp.json()) as { id?: string };
  return {
    success: true,
    externalPostId: data.id,
    externalUrl: data.id ? `https://linkedin.com/feed/update/${data.id}` : undefined,
  };
}

// ============================================================================
// Publishing Service
// ============================================================================

/**
 * Mark a content item PUBLISHED only when every targeted social platform has
 * at least one successful PublishedContent row for this exact version.
 * Until then the item stays APPROVED so remaining platforms can be published.
 */
export async function markContentPublishedIfComplete(
  contentItemId: string,
  contentVersionId: string,
  targetPlatforms: any
): Promise<boolean> {
  const targetSocial = socialPlatformsOf(targetPlatforms);
  if (targetSocial.length === 0) return false;

  const successes = await db.publishedContent.findMany({
    where: { contentItemId, contentVersionId, status: 'PUBLISHED' },
    select: { platform: true },
  });
  const done = new Set(successes.map((s) => String(s.platform).toLowerCase()));
  if (!targetSocial.every((p) => done.has(p))) return false;

  await db.contentItem.update({
    where: { id: contentItemId },
    data: { status: 'PUBLISHED', publishedAt: new Date() },
  });
  return true;
}

export class SocialPublishingService {
  private publishers: Record<SocialPlatform, PublisherFn> = {
    youtube: publishToYouTube,
    facebook: publishToFacebook,
    instagram: publishToInstagram,
    linkedin: publishToLinkedIn,
  };

  /**
   * Publish owner-approved content to a connected social account (immediate).
   *
   * Hard safety gate: content must be APPROVED, the version being published
   * must be the approvedVersionId, a real unexpired APPROVED Approval row must
   * exist, and the message/URL/media/platforms must match the snapshot the
   * owner actually saw. Anything else is rejected — nothing is posted.
   */
  async publish(input: PublishInput): Promise<PublishResult> {
    const item = await db.contentItem.findUnique({
      where: { id: input.contentItemId },
      include: {
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });
    if (!item) throw new ApprovalFlowError(404, 'Content item not found');

    // Resolve the version: explicit version (if any), otherwise the approved
    // one (approval-gated) or the latest version (direct auto-publish).
    let version;
    if (input.contentVersionId) {
      version = item.versions.find((v) => v.id === input.contentVersionId);
      if (!version) throw new ApprovalFlowError(404, 'Content version not found');
    } else if (input.skipApproval) {
      version = item.versions[0];
    } else {
      version =
        item.versions.find((v) => v.id === item.approvedVersionId) || item.versions[0];
    }
    if (!version) throw new ApprovalFlowError(400, 'No version found');

    // Legacy approval gate (kept intact for the approval service/APIs).
    // Scheduled / manual direct publishing skips it and uses the latest READY
    // media of the version instead.
    let validation: { media: ResolvedMedia | null; approvalId: string | null } = {
      media: null,
      approvalId: null,
    };
    if (!input.skipApproval) {
      const checked = await validateApprovalForPublish({
        item,
        version,
        platform: input.platform,
      });
      if (!checked.valid) {
        throw new ApprovalFlowError(
          409,
          `Publishing blocked: ${checked.reason || 'owner approval is missing or invalid'}`
        );
      }
      validation = { media: checked.media ?? null, approvalId: checked.approvalId ?? null };
    } else {
      validation.media = await resolveLatestMedia(item.id, version.id);
    }

    // Get social account with decrypted token
    const account = await db.socialAccount.findUnique({
      where: { id: input.socialAccountId },
    });
    if (!account) throw new ApprovalFlowError(404, 'Social account not found');
    if (!account.isActive) throw new ApprovalFlowError(400, 'Social account not active');
    if (input.skipApproval && item.createdBy && account.userId !== item.createdBy) {
      throw new ApprovalFlowError(403, 'Social account does not belong to the content owner');
    }
    if (account.platform !== input.platform) {
      throw new ApprovalFlowError(
        400,
        `Account platform (${account.platform}) does not match requested platform (${input.platform})`
      );
    }

    const publisher = this.publishers[input.platform];
    if (!publisher) throw new ApprovalFlowError(400, `No publisher for ${input.platform}`);

    // Idempotency: never post the same approved version to the same platform
    // twice (e.g. clicking Publish twice, retrying after another platform
    // failed, or overlapping cron runs). Return the existing live post.
    const alreadyPublished = await db.publishedContent.findFirst({
      where: {
        contentItemId: item.id,
        contentVersionId: version.id,
        platform: input.platform,
        status: 'PUBLISHED',
        externalPostId: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (alreadyPublished?.externalPostId) {
      if (input.retryOfId) {
        const existing = await db.publishedContent.findUnique({ where: { id: input.retryOfId } });
        if (existing) {
          await db.publishedContent.update({
            where: { id: existing.id },
            data: {
              status: 'PUBLISHED',
              externalPostId: alreadyPublished.externalPostId,
              externalUrl: alreadyPublished.externalUrl,
              approvalId: alreadyPublished.approvalId ?? existing.approvalId ?? null,
              publishedAt: alreadyPublished.publishedAt ?? new Date(),
              errorMessage: null,
              retryCount: (existing.retryCount || 0) + 1,
            },
          });
        }
      }
      await markContentPublishedIfComplete(item.id, version.id, item.targetPlatforms);
      const result: PublishResult = {
        success: true,
        externalPostId: alreadyPublished.externalPostId,
        externalUrl: alreadyPublished.externalUrl ?? undefined,
        alreadyPublished: true,
      };
      logger.info(
        {
          platform: input.platform,
          contentItemId: item.id,
          contentVersionId: version.id,
          externalPostId: alreadyPublished.externalPostId,
        },
        'Social publish skipped: already published for this exact version'
      );
      return result;
    }

    const accessToken = decrypt(account.accessTokenEncrypted);
    const ctx: PublisherContext = {
      pageId: account.pageId,
      media: validation.media,
      targetUrl: item.targetUrl || null,
    };

    let result: PublishResult;
    try {
      result = await publisher(accessToken, input, version, ctx);
    } catch (err: any) {
      result = { success: false, error: err?.message || 'Publish request failed' };
    }

    const approvalId = validation.approvalId;
    let published;
    if (input.retryOfId) {
      const existing = await db.publishedContent.findUnique({ where: { id: input.retryOfId } });
      if (!existing) throw new ApprovalFlowError(404, 'Publish record to retry not found');
      published = await db.publishedContent.update({
        where: { id: existing.id },
        data: {
          contentVersionId: version.id,
          approvalId: approvalId ?? existing.approvalId ?? null,
          status: result.success ? 'PUBLISHED' : 'FAILED',
          externalPostId: result.externalPostId ?? null,
          externalUrl: result.externalUrl ?? null,
          publishedAt: result.success ? new Date() : null,
          errorMessage: result.error ?? null,
          scheduledFor: input.scheduledFor ?? existing.scheduledFor ?? null,
          attempts: (existing.attempts || 0) + 1,
          retryCount: (existing.retryCount || 0) + 1,
        },
      });
    } else {
      const priorAttempts = await db.publishedContent.count({
        where: {
          contentItemId: item.id,
          contentVersionId: version.id,
          platform: input.platform,
          socialAccountId: account.id,
          ...(approvalId ? { approvalId } : {}),
          status: 'FAILED',
        },
      });
      published = await db.publishedContent.create({
        data: {
          contentItemId: item.id,
          contentVersionId: version.id,
          platform: input.platform,
          socialAccountId: account.id,
          externalPostId: result.externalPostId ?? null,
          externalUrl: result.externalUrl ?? null,
          status: result.success ? 'PUBLISHED' : 'FAILED',
          publishedAt: result.success ? new Date() : null,
          errorMessage: result.error ?? null,
          approvalId: approvalId ?? null,
          scheduledFor: input.scheduledFor ?? null,
          attempts: priorAttempts + 1,
        },
      });
    }

    // Only mark the content PUBLISHED once all targeted platforms succeeded.
    // On failure the approval stays intact (no false PUBLISHED/FAILED status).
    if (result.success) {
      await markContentPublishedIfComplete(item.id, version.id, item.targetPlatforms);
    }

    // Audit log
    await db.auditLog.create({
      data: {
        action: 'social_publish',
        resourceType: 'published_content',
        resourceId: published.id,
        details: {
          platform: input.platform,
          success: result.success,
          externalPostId: result.externalPostId,
          approvalId,
          error: result.error,
        },
      },
    });

    logger.info({
      platform: input.platform,
      contentItemId: input.contentItemId,
      approvalId,
      success: result.success,
      externalPostId: result.externalPostId,
    }, 'Social publish completed');

    return { ...result };
  }

  /**
   * Get connected social accounts for a user (tokens not returned).
   */
  async getAccounts(userId: string): Promise<SocialAccountInfo[]> {
    const accounts = await db.socialAccount.findMany({
      where: { userId, isActive: true },
      orderBy: { createdAt: 'desc' },
      include: {
        instagramAccount: true,
      },
    });
    return accounts.map((a) => ({
      id: a.id,
      platform: a.platform,
      accountName: a.accountName,
      accountId: a.accountId,
      pageId: a.pageId,
      profilePictureUrl: a.profilePictureUrl,
      pageCategory: a.pageCategory,
      instagramAccountId: a.instagramAccountId,
      instagramAccountUsername: a.instagramAccountUsername,
      accessTokenScopes: a.accessTokenScopes as string[] | null,
      lastSyncAt: a.lastSyncAt,
      isVerified: a.isVerified,
      isActive: a.isActive,
    }));
  }

  /**
   * Store OAuth tokens (encrypted at rest) after exchange.
   */
  async storeTokens(
    userId: string,
    platform: SocialPlatform,
    accountName: string,
    accountId: string,
    tokens: {
      accessToken: string;
      refreshToken?: string;
      expiresIn?: number;
      pageId?: string;
      profilePictureUrl?: string;
      pageCategory?: string;
      scopes?: string[];
    }
  ) {
    const expiresAt = tokens.expiresIn
      ? new Date(Date.now() + tokens.expiresIn * 1000)
      : undefined;

    const existing = await db.socialAccount.findFirst({
      where: { userId, platform, accountId },
    });

    const common = {
      accessTokenEncrypted: encrypt(tokens.accessToken),
      refreshTokenEncrypted: tokens.refreshToken ? encrypt(tokens.refreshToken) : undefined,
      tokenExpiresAt: expiresAt,
      accountName,
      pageId: tokens.pageId,
      profilePictureUrl: tokens.profilePictureUrl,
      pageCategory: tokens.pageCategory,
      accessTokenScopes: tokens.scopes ?? undefined,
      isActive: true,
      isVerified: true,
      lastSyncAt: new Date(),
    };

    if (existing) {
      return db.socialAccount.update({
        where: { id: existing.id },
        data: common,
      });
    }

    return db.socialAccount.create({
      data: {
        userId,
        platform,
        accountId,
        ...common,
      },
    });
  }

  /**
   * Get Facebook pages for a user access token
   */
  async getFacebookPages(accessToken: string): Promise<Array<{
    id: string;
    name: string;
    category?: string;
    accessToken: string;
    picture?: string;
    instagramAccountId?: string;
    instagramUsername?: string;
  }>> {
    const { pages } = await fetchUserPages(
      accessToken,
      'id,name,category,picture{url},instagram_business_account{id,username},access_token'
    );

    return pages.map(p => ({
      id: p.id,
      name: p.name,
      category: p.category,
      accessToken: p.access_token || '',
      picture: p.picture?.data?.url,
      instagramAccountId: p.instagram_business_account?.id,
      instagramUsername: p.instagram_business_account?.username,
    }));
  }

  /**
   * Get Instagram business account info from a Facebook page access token
   */
  async getInstagramAccountFromPage(pageAccessToken: string, instagramAccountId: string): Promise<{
    id: string;
    username: string;
    profilePictureUrl?: string;
    accessToken: string;
  } | null> {
    const resp = await fetch(
      `https://graph.facebook.com/${META_GRAPH_VERSION}/${instagramAccountId}?` +
      `access_token=${encodeURIComponent(pageAccessToken)}&` +
      `fields=id,username,profile_picture_url`
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { id?: string; username?: string; profile_picture_url?: string };
    return {
      id: data.id || instagramAccountId,
      username: data.username || '',
      profilePictureUrl: data.profile_picture_url,
      accessToken: pageAccessToken,
    };
  }

  /**
   * Test connection to a social account
   */
  async testConnection(socialAccountId: string): Promise<{ success: boolean; error?: string; accountInfo?: any }> {
    const account = await db.socialAccount.findUnique({
      where: { id: socialAccountId },
    });
    if (!account) return { success: false, error: 'Social account not found' };

    try {
      const accessToken = decrypt(account.accessTokenEncrypted);

      if (account.platform === 'facebook') {
        // Test by fetching page info
        const targetId = account.pageId || account.accountId;
        const resp = await fetch(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${targetId}?` +
          `access_token=${encodeURIComponent(accessToken)}&` +
          `fields=id,name,category,picture{url}`
        );
        if (!resp.ok) {
          return { success: false, error: `Facebook API error: ${resp.status}` };
        }
        const data = (await resp.json()) as { id?: string; name?: string; category?: string; picture?: { data?: { url?: string } } };
        return {
          success: true,
          accountInfo: {
            name: data.name,
            category: data.category,
            picture: data.picture?.data?.url,
          },
        };
      }

      if (account.platform === 'instagram') {
        const resp = await fetch(
          `https://graph.facebook.com/${META_GRAPH_VERSION}/${account.accountId}?` +
          `access_token=${encodeURIComponent(accessToken)}&` +
          `fields=id,username,profile_picture_url`
        );
        if (!resp.ok) {
          return { success: false, error: `Instagram API error: ${resp.status}` };
        }
        const data = (await resp.json()) as { id?: string; username?: string; profile_picture_url?: string };
        return {
          success: true,
          accountInfo: {
            name: data.username,
            username: data.username,
            picture: data.profile_picture_url,
          },
        };
      }

      if (account.platform === 'youtube') {
        if (!account.accountId) {
          return { success: false, error: 'YouTube channel id is missing. Reconnect YouTube from /social.' };
        }
        const resp = await fetch(
          `https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${encodeURIComponent(account.accountId)}`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const data = (await resp.json().catch(() => null)) as {
          items?: Array<{ snippet?: { title?: string; thumbnails?: { default?: { url?: string } } } }>;
          error?: { message?: string };
        } | null;
        if (!resp.ok) {
          return { success: false, error: `YouTube API error: ${data?.error?.message || resp.status}` };
        }
        const item = data?.items?.[0];
        if (!item) return { success: false, error: 'YouTube channel not found for this connected account.' };
        return {
          success: true,
          accountInfo: {
            name: item.snippet?.title || account.accountName,
            picture: item.snippet?.thumbnails?.default?.url,
          },
        };
      }

      if (account.platform === 'linkedin') {
        const resp = await fetch('https://api.linkedin.com/v2/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data = (await resp.json().catch(() => null)) as {
          sub?: string;
          name?: string;
          given_name?: string;
          family_name?: string;
          picture?: string;
          message?: string;
        } | null;
        if (!resp.ok || !data?.sub) {
          return {
            success: false,
            error: `LinkedIn API error: ${data?.message || resp.status}. Reconnect LinkedIn from /social if the token expired.`,
          };
        }
        const name =
          [data.given_name, data.family_name].filter(Boolean).join(' ').trim() ||
          data.name ||
          account.accountName;
        return {
          success: true,
          accountInfo: { name, picture: data.picture },
        };
      }

      return { success: false, error: `Connection test not supported for ${account.platform}` };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  /**
   * Refresh tokens and refresh page data for a Facebook page
   */
  async refreshPageData(socialAccountId: string): Promise<{ success: boolean; error?: string }> {
    const account = await db.socialAccount.findUnique({
      where: { id: socialAccountId },
    });
    if (!account) return { success: false, error: 'Social account not found' };

    try {
      const accessToken = decrypt(account.accessTokenEncrypted);
      const pages = await this.getFacebookPages(accessToken);

      const matchingPage = pages.find(p => p.id === account.accountId || p.id === account.pageId);
      if (!matchingPage) {
        return { success: false, error: 'Page no longer accessible' };
      }

      // Update account with fresh page data
      await db.socialAccount.update({
        where: { id: socialAccountId },
        data: {
          accessTokenEncrypted: encrypt(matchingPage.accessToken),
          accountName: matchingPage.name,
          pageCategory: matchingPage.category,
          profilePictureUrl: matchingPage.picture,
          tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000), // Page tokens don't expire typically, set 1 hour as placeholder
          lastSyncAt: new Date(),
          isVerified: true,
        },
      });

      // Handle Instagram account if linked
      if (matchingPage.instagramAccountId && matchingPage.instagramUsername) {
        const igInfo = await this.getInstagramAccountFromPage(matchingPage.accessToken, matchingPage.instagramAccountId);
        if (igInfo) {
          await db.instagramAccount.upsert({
            where: {
              instagramAccountId: igInfo.id,
            },
            create: {
              userId: account.userId,
              facebookPageId: account.id,
              instagramAccountId: igInfo.id,
              instagramUsername: igInfo.username,
              instagramProfilePictureUrl: igInfo.profilePictureUrl,
              accessTokenEncrypted: encrypt(igInfo.accessToken),
              tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
              isActive: true,
            },
            update: {
              instagramUsername: igInfo.username,
              instagramProfilePictureUrl: igInfo.profilePictureUrl,
              accessTokenEncrypted: encrypt(igInfo.accessToken),
              tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
              isActive: true,
              updatedAt: new Date(),
            },
          });

          // Update social account with Instagram link
          await db.socialAccount.update({
            where: { id: socialAccountId },
            data: {
              instagramAccountId: igInfo.id,
              instagramAccountUsername: igInfo.username,
            },
          });
        }
      }

      return { success: true };
    } catch (err: any) {
      logger.error({ err, socialAccountId }, 'Failed to refresh page data');
      return { success: false, error: err.message };
    }
  }
}

export const socialPublishingService = new SocialPublishingService();
