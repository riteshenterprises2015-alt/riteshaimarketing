import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { dbMock } = vi.hoisted(() => {
  const dbMock: any = {
    publishedContent: { findMany: vi.fn() },
    lead: { findMany: vi.fn() },
    socialAccount: { findMany: vi.fn() },
    platformMetric: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  };
  return { dbMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('../src/lib/encryption', () => ({ decrypt: vi.fn(() => 'test-access-token') }));
vi.mock('../src/lib/meta-graph', () => ({
  metaGraphUrl: (path: string) => `https://graph.test/${path.replace(/^\/+/, '')}`,
}));

import { analyticsService } from '../src/services/analytics';

function graphResponse(body: any, ok = true, status = 200) {
  return { ok, status, json: async () => body } as any;
}

const NOW = new Date('2026-12-28T10:00:00.000Z');

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.platformMetric.findFirst.mockResolvedValue(null);
  dbMock.platformMetric.create.mockImplementation(async ({ data }: any) => ({ id: 'pm-new', ...data }));
  dbMock.platformMetric.update.mockImplementation(async ({ data }: any) => ({ id: 'pm-old', ...data }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('getPostWisePerformance', () => {
  it('returns live FB/IG posts with latest metrics, totals and attributed leads', async () => {
    dbMock.publishedContent.findMany.mockResolvedValue([
      {
        id: 'pc-fb',
        contentItemId: 'ci-1',
        platform: 'facebook',
        status: 'PUBLISHED',
        externalPostId: 'fb_1',
        externalUrl: null,
        publishedAt: new Date('2026-12-27T18:18:00.000Z'),
        contentItem: { id: 'ci-1', title: 'FB post', topic: { id: 't1', title: 'Billing' } },
        socialAccount: { id: 'acc-fb', accountName: 'Ritesh Enterprises', instagramAccountUsername: null },
        metrics: [
          {
            views: 100,
            reach: 80,
            engagement: 12,
            clicks: 4,
            ctr: 4,
            likes: 9,
            comments: 2,
            shares: 1,
            saves: 0,
            metricDate: new Date('2026-12-28T08:00:00.000Z'),
          },
        ],
      },
      {
        id: 'pc-ig',
        contentItemId: 'ci-2',
        platform: 'instagram',
        status: 'PUBLISHED',
        externalPostId: 'ig_1',
        externalUrl: 'https://www.instagram.com/p/ig_1',
        publishedAt: new Date('2026-12-26T06:48:00.000Z'),
        contentItem: { id: 'ci-2', title: 'IG post', topic: null },
        socialAccount: { id: 'acc-ig', accountName: 'Ritesh IG', instagramAccountUsername: 'ritesh_enterprises' },
        metrics: [],
      },
    ]);
    dbMock.lead.findMany.mockResolvedValue([
      { id: 'lead-1', sourcePostId: 'fb_1' },
      { id: 'lead-2', sourcePostId: 'pc-fb' },
      { id: 'lead-3', sourcePostId: 'ig_1' },
    ]);

    const data = await analyticsService.getPostWisePerformance();

    expect(data.posts).toHaveLength(2);
    const fb = data.posts.find((p) => p.publishedContentId === 'pc-fb')!;
    expect(fb).toMatchObject({
      title: 'FB post',
      topicTitle: 'Billing',
      platform: 'facebook',
      views: 100,
      liveViews: 100,
      reach: 80,
      engagement: 12,
      clicks: 4,
      visits: 4,
      likes: 9,
      comments: 2,
      shares: 1,
      leads: 2,
      hasMetrics: true,
      externalUrl: 'https://www.facebook.com/fb_1',
      accountName: 'Ritesh Enterprises',
    });
    const ig = data.posts.find((p) => p.publishedContentId === 'pc-ig')!;
    expect(ig).toMatchObject({
      title: 'IG post',
      platform: 'instagram',
      views: 0,
      leads: 1,
      hasMetrics: false,
      externalUrl: 'https://www.instagram.com/p/ig_1',
      accountName: 'ritesh_enterprises',
    });
    expect(data.totals).toMatchObject({
      posts: 2,
      views: 100,
      liveViews: 100,
      reach: 80,
      engagement: 12,
      clicks: 4,
      visits: 4,
      likes: 9,
      comments: 2,
      shares: 1,
      saves: 0,
      leads: 3,
      lastSyncedAt: '2026-12-28T08:00:00.000Z',
    });
  });
});

describe('syncPublishedMetrics', () => {
  it('reports honestly and makes no Graph calls when no active account exists', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    dbMock.socialAccount.findMany.mockResolvedValue([]);

    const res = await analyticsService.syncPublishedMetrics();

    expect(res.ok).toBe(false);
    expect(res.synced).toBe(false);
    expect(res.postsProcessed).toBe(0);
    expect(res.message).toMatch(/account/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('syncs FB and IG insights via read-only Graph GETs and stores one snapshot per post', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/fb_1/insights')) {
        return graphResponse({
          data: [
            { name: 'post_impressions', values: [{ value: 1000 }] },
            { name: 'post_impressions_unique', values: [{ value: 800 }] },
            { name: 'post_clicks', values: [{ value: 25 }] },
          ],
        });
      }
      if (url.includes('/fb_1?')) {
        return graphResponse({
          id: 'fb_1',
          shares: { count: 7 },
          reactions: { summary: { total: 11 } },
          comments: { summary: { total: 3 } },
        });
      }
      if (url.includes('/ig_1/insights')) {
        return graphResponse({
          data: [
            { name: 'views', values: [{ value: 500 }] },
            { name: 'reach', values: [{ value: 400 }] },
            { name: 'saved', values: [{ value: 5 }] },
            { name: 'shares', values: [{ value: 6 }] },
            { name: 'total_interactions', values: [{ value: 35 }] },
          ],
        });
      }
      if (url.includes('/ig_1?')) {
        return graphResponse({ id: 'ig_1', like_count: 20, comments_count: 4, media_type: 'IMAGE' });
      }
      return graphResponse({ error: { message: 'unexpected URL' } }, false, 400);
    });
    vi.stubGlobal('fetch', fetchMock);

    dbMock.socialAccount.findMany.mockResolvedValue([
      {
        id: 'acc-fb',
        platform: 'facebook',
        accountName: 'Ritesh Enterprises',
        accountId: 'page-1',
        instagramAccountId: 'ig-account-1',
        isActive: true,
        accessTokenEncrypted: 'enc-token',
      },
    ]);
    dbMock.publishedContent.findMany.mockResolvedValue([
      {
        id: 'pc-fb',
        contentItemId: 'ci-1',
        platform: 'facebook',
        externalPostId: 'fb_1',
        socialAccountId: 'acc-fb',
        contentItem: { id: 'ci-1', title: 'FB post' },
        socialAccount: { id: 'acc-fb', platform: 'facebook', pageId: 'page-1', accountId: 'page-1' },
      },
      {
        id: 'pc-ig',
        contentItemId: 'ci-2',
        platform: 'instagram',
        externalPostId: 'ig_1',
        socialAccountId: 'acc-missing',
        contentItem: { id: 'ci-2', title: 'IG post' },
        socialAccount: {
          id: 'acc-missing',
          platform: 'instagram',
          instagramAccountId: 'ig-account-1',
        },
      },
    ]);

    const res = await analyticsService.syncPublishedMetrics();

    expect(res.ok).toBe(true);
    expect(res.synced).toBe(true);
    expect(res.postsProcessed).toBe(2);
    expect(res.postsSucceeded).toBe(2);
    expect(res.postsFailed).toBe(0);
    expect(res.errors).toEqual([]);
    // Read-only Graph GETs only — fetch is called with a URL and signal only.
    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).toMatch(/^https:\/\/graph\.test\//);
      expect((call[1] as any)?.method).toBeUndefined();
      expect((call[1] as any)?.body).toBeUndefined();
    }
    // Token never leaks into the response payload.
    expect(JSON.stringify(res)).not.toContain('test-access-token');
    expect(JSON.stringify(res)).not.toContain('enc-token');

    expect(dbMock.platformMetric.create).toHaveBeenCalledTimes(2);
    const fbCreated = dbMock.platformMetric.create.mock.calls.find(
      (c: any) => c[0].data.publishedContentId === 'pc-fb'
    )![0].data;
    expect(fbCreated).toMatchObject({
      platform: 'facebook',
      views: 1000,
      reach: 800,
      clicks: 25,
      likes: 11,
      comments: 3,
      shares: 7,
      engagement: 21,
      ctr: 2.5,
      metricDate: NOW,
    });
    const igCreated = dbMock.platformMetric.create.mock.calls.find(
      (c: any) => c[0].data.publishedContentId === 'pc-ig'
    )![0].data;
    expect(igCreated).toMatchObject({
      platform: 'instagram',
      views: 500,
      reach: 400,
      clicks: 0,
      likes: 20,
      comments: 4,
      shares: 6,
      saves: 5,
      engagement: 35,
      metricDate: NOW,
    });
    expect(dbMock.platformMetric.update).not.toHaveBeenCalled();
  });

  it('updates the existing snapshot row and keeps previous values for partial provider errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/fb_1/insights')) {
          return graphResponse({ error: { message: '(#10) Application does not have permission' } }, false, 403);
        }
        return graphResponse({
          id: 'fb_1',
          shares: { count: 2 },
          reactions: { summary: { total: 5 } },
          comments: { summary: { total: 1 } },
        });
      })
    );
    dbMock.socialAccount.findMany.mockResolvedValue([
      {
        id: 'acc-fb',
        platform: 'facebook',
        accountName: 'Ritesh Enterprises',
        accountId: 'page-1',
        accessTokenEncrypted: 'enc-token',
      },
    ]);
    dbMock.publishedContent.findMany.mockResolvedValue([
      {
        id: 'pc-fb',
        contentItemId: 'ci-1',
        platform: 'facebook',
        externalPostId: 'fb_1',
        socialAccountId: 'acc-fb',
        contentItem: { id: 'ci-1', title: 'FB post' },
        socialAccount: { id: 'acc-fb', platform: 'facebook', pageId: 'page-1', accountId: 'page-1' },
      },
    ]);
    dbMock.platformMetric.findFirst.mockResolvedValue({
      id: 'pm-old',
      views: 700,
      reach: 600,
      clicks: 14,
      likes: 4,
      comments: 1,
      shares: 1,
      saves: 0,
      engagement: 6,
    });

    const res = await analyticsService.syncPublishedMetrics();

    expect(res.ok).toBe(true);
    expect(res.synced).toBe(true);
    expect(res.postsSucceeded).toBe(1);
    expect(res.results[0].warnings.join(' ')).toMatch(/permission/i);
    expect(dbMock.platformMetric.update).toHaveBeenCalledWith({
      where: { id: 'pm-old' },
      data: expect.objectContaining({
        views: 700,
        reach: 600,
        clicks: 14,
        likes: 5,
        comments: 1,
        shares: 2,
        engagement: 8,
      }),
    });
    expect(dbMock.platformMetric.create).not.toHaveBeenCalled();
  });

  it('returns provider errors per post without writing fabricated metrics', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        graphResponse({ error: { message: 'Error validating access token: Session has expired' } }, false, 401)
      )
    );
    dbMock.socialAccount.findMany.mockResolvedValue([
      {
        id: 'acc-fb',
        platform: 'facebook',
        accountName: 'Ritesh Enterprises',
        accountId: 'page-1',
        accessTokenEncrypted: 'enc-token',
      },
    ]);
    dbMock.publishedContent.findMany.mockResolvedValue([
      {
        id: 'pc-fb',
        contentItemId: 'ci-1',
        platform: 'facebook',
        externalPostId: 'fb_1',
        socialAccountId: 'acc-fb',
        contentItem: { id: 'ci-1', title: 'FB post' },
        socialAccount: { id: 'acc-fb', platform: 'facebook', pageId: 'page-1', accountId: 'page-1' },
      },
    ]);

    const res = await analyticsService.syncPublishedMetrics();

    expect(res.ok).toBe(false);
    expect(res.synced).toBe(false);
    expect(res.postsFailed).toBe(1);
    expect(res.errors[0].error).toMatch(/Session has expired/);
    expect(dbMock.platformMetric.create).not.toHaveBeenCalled();
    expect(dbMock.platformMetric.update).not.toHaveBeenCalled();
  });
});
