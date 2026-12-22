/**
 * Social Media Publishing Service
 * OAuth authentication + publishing to YouTube, Facebook, Instagram, LinkedIn.
 * Tokens encrypted at rest. Retry + failure logging.
 */

import { env } from '../../config';
import { logger } from '../../lib/logger';
import { db } from '../../lib/db';
import { encrypt, decrypt } from '../../lib/encryption';
import { getSignedFileUrl } from '../storage';

export type SocialPlatform = 'youtube' | 'facebook' | 'instagram' | 'linkedin';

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
}

export interface PublishResult {
  success: boolean;
  externalPostId?: string;
  externalUrl?: string;
  error?: string;
  scheduledFor?: Date;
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

export function isPlatformConfigured(platform: SocialPlatform): boolean {
  switch (platform) {
    case 'youtube':
      return !!(env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET && env.YOUTUBE_REDIRECT_URI);
    case 'facebook':
      return !!(env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET && env.FACEBOOK_REDIRECT_URI);
    case 'instagram':
      // Instagram publishing uses Facebook Login for Business (same Meta app as the Facebook Page).
      return !!(
        (env.INSTAGRAM_APP_ID || env.FACEBOOK_APP_ID) &&
        (env.INSTAGRAM_APP_SECRET || env.FACEBOOK_APP_SECRET) &&
        (env.INSTAGRAM_REDIRECT_URI || env.FACEBOOK_REDIRECT_URI)
      );
    case 'linkedin':
      return !!(env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET && env.LINKEDIN_REDIRECT_URI);
    default:
      return false;
  }
}

export function getOAuthConfigStatus(): Record<SocialPlatform, boolean> {
  return {
    youtube: isPlatformConfigured('youtube'),
    facebook: isPlatformConfigured('facebook'),
    instagram: isPlatformConfigured('instagram'),
    linkedin: isPlatformConfigured('linkedin'),
  };
}

export function getOAuthUrl(platform: SocialPlatform, state?: string): string {
  const redirectUris: Record<SocialPlatform, string> = {
    youtube: env.YOUTUBE_REDIRECT_URI || '',
    facebook: env.FACEBOOK_REDIRECT_URI || '',
    instagram: env.INSTAGRAM_REDIRECT_URI || env.FACEBOOK_REDIRECT_URI || '',
    linkedin: env.LINKEDIN_REDIRECT_URI || '',
  };

  const clientIds: Record<SocialPlatform, string> = {
    youtube: env.YOUTUBE_CLIENT_ID || '',
    facebook: env.FACEBOOK_APP_ID || '',
    instagram: env.INSTAGRAM_APP_ID || env.FACEBOOK_APP_ID || '',
    linkedin: env.LINKEDIN_CLIENT_ID || '',
  };

  const redirectUri = redirectUris[platform];
  const clientId = clientIds[platform];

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
      return `https://www.facebook.com/v18.0/dialog/oauth?` +
        `client_id=${encodeURIComponent(clientId)}&` +
        `redirect_uri=${encodeURIComponent(redirectUri)}&` +
        `response_type=code&` +
        `scope=${encodeURIComponent('pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,pages_read_user_content,pages_manage_engagement')}&` +
        stateParam;

    case 'instagram':
      // Instagram Business publishing goes through Facebook Login (same Meta app + linked Page).
      return `https://www.facebook.com/v18.0/dialog/oauth?` +
        `client_id=${encodeURIComponent(clientId)}&` +
        `redirect_uri=${encodeURIComponent(redirectUri)}&` +
        `response_type=code&` +
        `scope=${encodeURIComponent('pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish,pages_manage_posts')}&` +
        stateParam;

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
  instagramAccounts?: Array<{
    instagramAccountId: string;
    instagramUsername: string;
    instagramProfilePictureUrl?: string;
    accessToken: string;
    pageId?: string;
  }>;
}> {
  switch (platform) {
    case 'youtube':
      return exchangeYouTubeToken(code);
    case 'facebook':
      return exchangeFacebookToken(code);
    case 'instagram':
      return exchangeInstagramToken(code);
    case 'linkedin':
      return exchangeLinkedInToken(code);
    default:
      throw new Error(`Unknown platform: ${platform}`);
  }
}

async function exchangeYouTubeToken(code: string) {
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.YOUTUBE_CLIENT_ID || '',
      client_secret: env.YOUTUBE_CLIENT_SECRET || '',
      redirect_uri: env.YOUTUBE_REDIRECT_URI || '',
      grant_type: 'authorization_code',
    }),
  });
  if (!resp.ok) throw new Error(`YouTube token exchange failed: ${resp.status}`);
  const data = (await resp.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  return {
    accessToken: data.access_token || '',
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
    accountName: 'YouTube Channel',
    accountId: '',
  };
}

async function exchangeFacebookToken(code: string) {
  // Step 1: Exchange code for short-lived user access token
  const resp = await fetch(`https://graph.facebook.com/v18.0/oauth/access_token?` +
    `client_id=${env.FACEBOOK_APP_ID}&` +
    `redirect_uri=${encodeURIComponent(env.FACEBOOK_REDIRECT_URI || '')}&` +
    `client_secret=${env.FACEBOOK_APP_SECRET}&` +
    `code=${code}`);
  if (!resp.ok) throw new Error(`Facebook token exchange failed: ${resp.status}`);
  const data = (await resp.json()) as { access_token?: string; expires_in?: number; id?: string };
  const userAccessToken = data.access_token || '';
  const userId = data.id || '';

  if (!userAccessToken) throw new Error('Facebook token exchange returned no access token');

  // Step 2: Get user's Facebook pages (with linked Instagram Business accounts)
  const pagesResp = await fetch(
    `https://graph.facebook.com/v18.0/me/accounts?` +
    `access_token=${encodeURIComponent(userAccessToken)}&` +
    `fields=id,name,category,picture{url},instagram_business_account{id,username,profile_picture_url},access_token&` +
    `limit=100`
  );
  if (!pagesResp.ok) throw new Error(`Facebook pages fetch failed: ${pagesResp.status}`);
  const pagesData = (await pagesResp.json()) as { data?: Array<{
    id: string;
    name: string;
    category?: string;
    picture?: { data?: { url?: string } };
    instagram_business_account?: { id?: string; username?: string; profile_picture_url?: string };
    access_token?: string;
  }> };

  const pages = pagesData.data || [];
  const primary = pages[0];

  return {
    accessToken: userAccessToken,
    expiresIn: data.expires_in,
    accountName: primary?.name || 'Facebook Page',
    accountId: primary?.id || userId,
    pageId: primary?.id,
    accountPictureUrl: primary?.picture?.data?.url,
    accountCategory: primary?.category,
    pageAccessToken: primary ? primary.access_token : undefined,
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

async function exchangeInstagramToken(code: string) {
  // Instagram Business publishing uses Facebook Login: exchange the code for a
  // user token, then resolve the Page-linked Instagram Business account.
  const appId = env.INSTAGRAM_APP_ID || env.FACEBOOK_APP_ID || '';
  const appSecret = env.INSTAGRAM_APP_SECRET || env.FACEBOOK_APP_SECRET || '';
  const redirectUri = env.INSTAGRAM_REDIRECT_URI || env.FACEBOOK_REDIRECT_URI || '';
  const resp = await fetch(
    `https://graph.facebook.com/v18.0/oauth/access_token?` +
    `client_id=${encodeURIComponent(appId)}&` +
    `redirect_uri=${encodeURIComponent(redirectUri)}&` +
    `client_secret=${encodeURIComponent(appSecret)}&` +
    `code=${encodeURIComponent(code)}`
  );
  if (!resp.ok) throw new Error(`Instagram token exchange failed: ${resp.status}`);
  const data = (await resp.json()) as { access_token?: string };
  const userAccessToken = data.access_token || '';
  if (!userAccessToken) throw new Error('Instagram token exchange returned no access token');

  const pagesResp = await fetch(
    `https://graph.facebook.com/v18.0/me/accounts?` +
    `access_token=${encodeURIComponent(userAccessToken)}&` +
    `fields=id,name,access_token,instagram_business_account{id,username,profile_picture_url}&limit=100`
  );
  if (!pagesResp.ok) throw new Error(`Instagram pages fetch failed: ${pagesResp.status}`);
  const pagesData = (await pagesResp.json()) as { data?: Array<{
    id: string;
    access_token?: string;
    instagram_business_account?: { id?: string; username?: string; profile_picture_url?: string };
  }> };

  for (const page of pagesData.data || []) {
    const ig = page.instagram_business_account;
    if (ig?.id) {
      return {
        accessToken: page.access_token || userAccessToken,
        accountName: ig.username || 'Instagram Account',
        accountId: ig.id,
        pageId: ig.id,
        pageAccessToken: page.access_token || userAccessToken,
        accountPictureUrl: ig.profile_picture_url,
      };
    }
  }
  throw new Error('No Instagram Business account is linked to any Facebook Page');
}

async function exchangeLinkedInToken(code: string) {
  const resp = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: env.LINKEDIN_REDIRECT_URI || '',
      client_id: env.LINKEDIN_CLIENT_ID || '',
      client_secret: env.LINKEDIN_CLIENT_SECRET || '',
    }),
  });
  if (!resp.ok) throw new Error(`LinkedIn token exchange failed: ${resp.status}`);
  const data = (await resp.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  return {
    accessToken: data.access_token || '',
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
    accountName: 'LinkedIn Profile',
    accountId: '',
  };
}

// ============================================================================
// Platform-specific publishing
// ============================================================================

async function publishToYouTube(
  accessToken: string,
  input: PublishInput,
  version: any
): Promise<PublishResult> {
  const requestBody: any = {
    snippet: {
      title: version.youtubeTitle || version.caption || 'Untitled',
      description: version.youtubeDescription || version.caption || '',
      tags: version.hashtags || [],
    },
    status: {
      privacyStatus: input.scheduledFor ? 'private' : 'public',
      publishAt: input.scheduledFor?.toISOString(),
      selfDeclaredMadeForKids: false,
    },
  };

  const resp = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    return { success: false, error: `YouTube publish failed: ${resp.status} ${text}` };
  }

  const data = (await resp.json()) as { id?: string };
  return {
    success: true,
    externalPostId: data.id,
    externalUrl: data.id ? `https://www.youtube.com/watch?v=${data.id}` : undefined,
    scheduledFor: input.scheduledFor,
  };
}

async function publishToFacebook(
  accessToken: string,
  input: PublishInput,
  version: any,
  pageId?: string | null
): Promise<PublishResult> {
  const targetId = pageId || 'me';
  const endpoint = `https://graph.facebook.com/v18.0/${targetId}/feed`;

  const media = await db.generatedMedia.findFirst({
    where: { contentItemId: input.contentItemId, status: 'READY' },
    orderBy: { createdAt: 'desc' },
  });

  const body: any = {
    message: version.facebookCaption || version.caption || '',
    access_token: accessToken,
  };

  if (media && media.mediaType === 'IMAGE') {
    body.published = input.scheduledFor ? false : true;
    if (input.scheduledFor) {
      body.schedulePublishTime = Math.floor(input.scheduledFor.getTime() / 1000);
    }
    body.url = await getSignedFileUrl(media.filePath!);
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

  const data = (await resp.json()) as { id?: string };
  return {
    success: true,
    externalPostId: data.id,
    externalUrl: data.id ? `https://facebook.com/${data.id}` : undefined,
    scheduledFor: input.scheduledFor,
  };
}

async function publishToInstagram(
  accessToken: string,
  input: PublishInput,
  version: any,
  igUserId?: string | null
): Promise<PublishResult> {
  const media = await db.generatedMedia.findFirst({
    where: { contentItemId: input.contentItemId, status: 'READY' },
    orderBy: { createdAt: 'desc' },
  });

  if (!media) {
    return { success: false, error: 'Instagram requires an image or video' };
  }

  const mediaUrl = await getSignedFileUrl(media.filePath!);

  // Step 1: Create media container
  const containerResp = await fetch(
    `https://graph.facebook.com/v18.0/${igUserId || 'me'}/media`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_url: mediaUrl,
        caption: version.instagramCaption || version.caption || '',
        access_token: accessToken,
      }),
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

  // Step 2: Publish
  const publishResp = await fetch(
    `https://graph.facebook.com/v18.0/${igUserId || 'me'}/media_publish`,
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
  version: any
): Promise<PublishResult> {
  // Get user profile for author URN
  const profileResp = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!profileResp.ok) {
    return { success: false, error: 'LinkedIn profile fetch failed' };
  }
  const profile = (await profileResp.json()) as { sub?: string };
  const authorUrn = `urn:li:person:${profile.sub || ''}`;

  const media = await db.generatedMedia.findFirst({
    where: { contentItemId: input.contentItemId, status: 'READY' },
    orderBy: { createdAt: 'desc' },
  });

  const shareBody: any = {
    author: authorUrn,
    lifecycleState: 'PUBLISHED',
    specificContent: {
      'com.linkedin.ugc.ShareContent': {
        shareCommentary: { text: version.linkedinPost || version.caption || '' },
        shareMediaCategory: media ? 'IMAGE' : 'NONE',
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
        originalUrl: await getSignedFileUrl(media.filePath!),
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

export class SocialPublishingService {
  private publishers: Record<SocialPlatform, (token: string, input: PublishInput, version: any, pageId?: string | null) => Promise<PublishResult>> = {
    youtube: publishToYouTube,
    facebook: publishToFacebook,
    instagram: publishToInstagram,
    linkedin: publishToLinkedIn,
  };

  /**
   * Publish approved content to a social platform.
   * Only APPROVED content may be published.
   */
  async publish(input: PublishInput): Promise<PublishResult> {
    // Verify content item is approved
    const item = await db.contentItem.findUnique({
      where: { id: input.contentItemId },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
        },
      },
    });
    if (!item) throw new Error('Content item not found');
    if (item.status !== 'APPROVED') {
      throw new Error(`Content not approved. Status: ${item.status}`);
    }

    const version = input.contentVersionId
      ? item.versions.find((v) => v.id === input.contentVersionId)
      : item.versions[0];
    if (!version) throw new Error('No version found');

    // Get social account with decrypted token
    const account = await db.socialAccount.findUnique({
      where: { id: input.socialAccountId },
    });
    if (!account) throw new Error('Social account not found');
    if (!account.isActive) throw new Error('Social account not active');

    const accessToken = decrypt(account.accessTokenEncrypted);
    const pageId = account.pageId;

    const publisher = this.publishers[input.platform];
    if (!publisher) throw new Error(`No publisher for ${input.platform}`);

    const result = await publisher(accessToken, input, version, pageId);

    // Record published content
    const published = await db.publishedContent.create({
      data: {
        contentItemId: input.contentItemId,
        contentVersionId: input.contentVersionId || version.id,
        platform: input.platform,
        socialAccountId: input.socialAccountId,
        externalPostId: result.externalPostId,
        externalUrl: result.externalUrl,
        status: result.success
          ? (input.scheduledFor ? 'SCHEDULED' : 'PUBLISHED')
          : 'FAILED',
        publishedAt: result.success && !input.scheduledFor ? new Date() : undefined,
        errorMessage: result.error,
      },
    });

    // Update content item
    if (result.success) {
      await db.contentItem.update({
        where: { id: input.contentItemId },
        data: {
          status: 'PUBLISHED',
          publishedAt: input.scheduledFor ? undefined : new Date(),
        },
      });
    } else {
      await db.contentItem.update({
        where: { id: input.contentItemId },
        data: { status: 'FAILED' },
      });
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
          scheduledFor: input.scheduledFor,
          error: result.error,
        },
      },
    });

    logger.info({
      platform: input.platform,
      contentItemId: input.contentItemId,
      success: result.success,
      externalPostId: result.externalPostId,
    }, 'Social publish completed');

    return {
      ...result,
      scheduledFor: input.scheduledFor,
    };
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
    const resp = await fetch(
      `https://graph.facebook.com/v18.0/me/accounts?` +
      `access_token=${encodeURIComponent(accessToken)}&` +
      `fields=id,name,category,picture{url},instagram_business_account{id,username}&` +
      `limit=100`
    );
    if (!resp.ok) throw new Error(`Facebook pages fetch failed: ${resp.status}`);
    const data = (await resp.json()) as { data?: Array<{
      id: string;
      name: string;
      category?: string;
      picture?: { data?: { url?: string } };
      instagram_business_account?: { id?: string; username?: string };
      access_token?: string;
    }> };

    return (data.data || []).map(p => ({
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
      `https://graph.facebook.com/v18.0/${instagramAccountId}?` +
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
          `https://graph.facebook.com/v18.0/${targetId}?` +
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
          `https://graph.facebook.com/v18.0/${account.accountId}?` +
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
