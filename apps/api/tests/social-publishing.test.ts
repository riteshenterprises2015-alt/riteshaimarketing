import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock config with real OAuth values
vi.mock('../src/config', () => ({
  env: {
    YOUTUBE_CLIENT_ID: 'yt-client-id',
    YOUTUBE_CLIENT_SECRET: 'yt-secret',
    YOUTUBE_REDIRECT_URI: 'http://localhost:4000/api/social/youtube/callback',
    FACEBOOK_APP_ID: 'fb-app-id',
    FACEBOOK_APP_SECRET: 'fb-secret',
    FACEBOOK_REDIRECT_URI: 'http://localhost:4000/api/social/facebook/callback',
    INSTAGRAM_APP_ID: 'ig-app-id',
    INSTAGRAM_APP_SECRET: 'ig-secret',
    INSTAGRAM_REDIRECT_URI: 'http://localhost:4000/api/social/instagram/callback',
    LINKEDIN_CLIENT_ID: 'li-client-id',
    LINKEDIN_CLIENT_SECRET: 'li-secret',
    LINKEDIN_REDIRECT_URI: 'http://localhost:4000/api/social/linkedin/callback',
  },
}));

import {
  getOAuthUrl,
  missingMetaScopes,
  facebookPublishMediaKind,
  instagramUnsupportedMediaReason,
  waitForInstagramContainer,
} from '../src/services/social-publishing';
import type { ResolvedMedia } from '../src/services/content-approval';

describe('Social Publishing OAuth URLs', () => {
  it('generates YouTube OAuth URL', () => {
    const url = getOAuthUrl('youtube');
    expect(url).toContain('accounts.google.com');
    expect(url).toContain('client_id=yt-client-id');
    expect(url).toContain('redirect_uri=');
    expect(url).toContain('youtube.upload');
    expect(url).toContain('access_type=offline');
  });

  it('generates Facebook OAuth URL', () => {
    const url = getOAuthUrl('facebook');
    expect(url).toContain('facebook.com');
    expect(url).toContain('dialog/oauth');
    expect(url).toContain('pages_show_list');
    expect(url).toContain('pages_manage_posts');
  });

  it('generates Instagram OAuth URL via Facebook Login for Business', () => {
    const url = getOAuthUrl('instagram');
    expect(url).toContain('facebook.com');
    expect(url).toContain('dialog/oauth');
    expect(url).toContain('instagram_basic');
    expect(url).toContain('instagram_content_publish');
  });

  it('uses the current Graph API version and minimal Meta scopes', () => {
    const url = getOAuthUrl('facebook');
    expect(url).toContain('/v26.0/dialog/oauth');
    expect(url).toContain('instagram_content_publish');
    expect(url).not.toContain('pages_read_user_content');
    expect(url).not.toContain('pages_manage_engagement');
    const scope = decodeURIComponent(url.split('scope=')[1].split('&')[0]);
    expect(scope).toBe(
      'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management'
    );
  });

  it('adds Meta insights permissions only when explicitly opted in', () => {
    const url = getOAuthUrl('facebook', 'signed-state', undefined, { includeInsights: true });
    const scope = decodeURIComponent(url.split('scope=')[1].split('&')[0]);
    expect(scope).toBe(
      'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management,pages_read_user_content,instagram_manage_insights'
    );
    expect(url).toContain('state=signed-state');

    // Instagram (Facebook Login for Business) gets the same opt-in scopes.
    const igUrl = getOAuthUrl('instagram', undefined, undefined, { includeInsights: true });
    const igScope = decodeURIComponent(igUrl.split('scope=')[1].split('&')[0]);
    expect(igScope).toContain('pages_read_user_content');
    expect(igScope).toContain('instagram_manage_insights');

    // The default flow stays minimal and never asks for the extra permissions.
    const defaultScope = decodeURIComponent(getOAuthUrl('facebook').split('scope=')[1].split('&')[0]);
    expect(defaultScope).not.toContain('pages_read_user_content');
    expect(defaultScope).not.toContain('instagram_manage_insights');
  });

  it('adds auth_type=rerequest only for explicit re-requests on Meta platforms', () => {
    const advancedFb = getOAuthUrl('facebook', 'signed-state', undefined, {
      includeInsights: true,
      authType: 'rerequest',
    });
    expect(advancedFb).toContain('auth_type=rerequest');
    expect(advancedFb).toContain('state=signed-state');
    expect(decodeURIComponent(advancedFb)).toContain('pages_read_user_content');
    expect(decodeURIComponent(advancedFb)).toContain('instagram_manage_insights');

    const advancedIg = getOAuthUrl('instagram', 'signed-state', undefined, {
      includeInsights: true,
      authType: 'rerequest',
    });
    expect(advancedIg).toContain('auth_type=rerequest');
    expect(decodeURIComponent(advancedIg)).toContain('instagram_content_publish');

    // The default flow never forces a re-request prompt.
    expect(getOAuthUrl('facebook')).not.toContain('auth_type');
    expect(getOAuthUrl('facebook', undefined, undefined, { includeInsights: true })).not.toContain(
      'auth_type'
    );
    // authType is a Meta-only option; it never leaks into other providers.
    expect(getOAuthUrl('youtube', undefined, undefined, { authType: 'rerequest' })).not.toContain(
      'auth_type'
    );
  });

  it('detects missing Meta permissions from debug_token scopes (case-insensitive)', () => {
    expect(
      missingMetaScopes(
        ['pages_show_list', 'pages_manage_posts', 'instagram_manage_insights'],
        ['PAGES_SHOW_LIST', 'pages_manage_posts']
      )
    ).toEqual(['instagram_manage_insights']);
    expect(missingMetaScopes(['pages_show_list'], ['pages_show_list'])).toEqual([]);
    expect(missingMetaScopes(['pages_show_list'], null)).toEqual(['pages_show_list']);
    expect(missingMetaScopes(['pages_show_list'], [])).toEqual(['pages_show_list']);
  });

  it('generates LinkedIn OAuth URL', () => {
    const url = getOAuthUrl('linkedin');
    expect(url).toContain('linkedin.com');
    expect(url).toContain('oauth/v2/authorization');
    expect(url).toContain('w_member_social');
  });

  it('builds a YouTube OAuth URL from owner-saved Google credentials (when env keys are absent)', () => {
    const url = getOAuthUrl('youtube', 'signed-state', {
      clientId: 'saved-google-client.apps.googleusercontent.com',
      clientSecret: 'saved-google-secret',
      redirectUri: 'https://riteshe-api.vercel.app/api/social/oauth/youtube/callback',
    });
    expect(url).toContain('accounts.google.com/o/oauth2/v2/auth');
    expect(url).toContain('client_id=saved-google-client.apps.googleusercontent.com');
    expect(url).toContain(
      'redirect_uri=https%3A%2F%2Friteshe-api.vercel.app%2Fapi%2Fsocial%2Foauth%2Fyoutube%2Fcallback'
    );
    expect(url).toContain('state=signed-state');
    expect(url).toContain('access_type=offline');
    expect(url).toContain('prompt=consent');
    expect(decodeURIComponent(url)).toContain('https://www.googleapis.com/auth/youtube.upload');
  });
});

describe('Social Publishing platform coverage', () => {
  it('defines all 4 platforms', () => {
    const platforms = ['youtube', 'facebook', 'instagram', 'linkedin'] as const;
    expect(platforms).toHaveLength(4);
    for (const p of platforms) {
      expect(() => getOAuthUrl(p)).not.toThrow();
    }
  });
});

function media(overrides: Partial<ResolvedMedia>): ResolvedMedia {
  return {
    mediaId: 'media-1',
    url: 'https://cdn.example.com/media.jpg',
    type: 'image',
    ...overrides,
  };
}

describe('Meta publishing media handling', () => {
  const youtubeShort = 'https://www.youtube.com/shorts/rwpqiM59znk';

  it('classifies direct images, direct videos, page links and missing media for Facebook', () => {
    expect(facebookPublishMediaKind(null)).toBe('text');
    expect(facebookPublishMediaKind(media({ type: 'image' }))).toBe('photo');
    expect(
      facebookPublishMediaKind(media({ type: 'video', url: 'https://cdn.example.com/reel.mp4' }))
    ).toBe('video');
    // A YouTube Shorts page URL is an HTML page, not a downloadable video file:
    // share it as a Page feed link post so Facebook renders the playable preview.
    expect(facebookPublishMediaKind(media({ type: 'video', url: youtubeShort }))).toBe('link');
  });

  it('rejects page URLs for Instagram with an actionable message before calling Meta', () => {
    expect(instagramUnsupportedMediaReason(null)).toContain('requires an approved image or video');
    expect(
      instagramUnsupportedMediaReason(media({ type: 'video', url: youtubeShort }))
    ).toContain('cannot publish a YouTube/Vimeo page link');
    expect(
      instagramUnsupportedMediaReason(media({ type: 'image', url: 'https://cdn.example.com/a.jpg' }))
    ).toBeNull();
    expect(
      instagramUnsupportedMediaReason(media({ type: 'video', url: 'https://cdn.example.com/a.mp4' }))
    ).toBeNull();
  });
});

describe('Instagram container readiness polling', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const jsonResponse = (body: any) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  it('waits until the container status_code is FINISHED before media_publish', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ status_code: 'IN_PROGRESS' }))
      .mockResolvedValueOnce(jsonResponse({ status_code: 'FINISHED', status: 'ready' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await waitForInstagramContainer('container-1', 'token-1', {
      pollIntervalMs: 1,
      maxWaitMs: 500,
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const polledUrl = String(fetchMock.mock.calls[0][0]);
    expect(polledUrl).toContain('/container-1?fields=status_code,status');
    expect(polledUrl).toContain('access_token=token-1');
  });

  it('returns the Meta processing error instead of publishing an ERROR container', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ status_code: 'ERROR', status: 'Video download failed' })
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await waitForInstagramContainer('container-2', 'token-1', {
      pollIntervalMs: 1,
      maxWaitMs: 500,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('could not process');
      expect(result.error).toContain('Video download failed');
    }
  });

  it('stops polling with an actionable timeout when Meta keeps processing', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => jsonResponse({ status_code: 'IN_PROGRESS' }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await waitForInstagramContainer('container-3', 'token-1', {
      pollIntervalMs: 5,
      maxWaitMs: 20,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('still processing');
      expect(result.error).toContain('IN_PROGRESS');
    }
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
