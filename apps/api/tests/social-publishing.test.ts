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

import { getOAuthUrl } from '../src/services/social-publishing';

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
