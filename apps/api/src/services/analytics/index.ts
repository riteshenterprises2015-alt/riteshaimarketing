/**
 * Marketing Analytics Service
 * Aggregates metrics from social platforms + Google/Meta Ads.
 * Computes views, reach, engagement, CTR, leads, conversions, ad spend, CPL.
 * Best-performing topics, platform comparison, weekly reports, post-wise
 * performance and real Meta Graph insights sync for live Facebook/Instagram posts.
 */

import { db } from '../../lib/db';
import { logger } from '../../lib/logger';
import { decrypt } from '../../lib/encryption';
import { metaGraphUrl } from '../../lib/meta-graph';

export interface AnalyticsSummary {
  totalContent: number;
  published: number;
  pending: number;
  /** Posts waiting for their scheduled auto-publish time. */
  scheduled: number;
  drafts: number;
  views: number;
  /** Views on posts that are currently live (published). */
  liveViews: number;
  /** Link clicks / website visits driven by posts (from Meta insights where available). */
  visits: number;
  reach: number;
  engagement: number;
  clicks: number;
  ctr: number;
  /** Leads captured in the CRM during the period. */
  leads: number;
  adSpendCents: number;
  adSpendInr: number;
  conversions: number;
  costPerConversionCents: number;
  cplCents: number;
  cplInr: number;
  lastMetricsSyncAt: string | null;
}

export interface PlatformComparison {
  platform: string;
  views: number;
  liveViews: number;
  reach: number;
  engagement: number;
  clicks: number;
  visits: number;
  ctr: number;
  leads: number;
  adSpendCents: number;
  conversions: number;
  cplCents: number;
}

export interface TopicPerformance {
  topicId: string;
  topicTitle: string;
  category: string;
  contentCount: number;
  publishedCount: number;
  totalViews: number;
  totalEngagement: number;
  totalReach: number;
  avgCtr: number;
}

export interface WeeklyReportData {
  period: { startDate: string; endDate: string };
  summary: AnalyticsSummary;
  platformComparison: PlatformComparison[];
  topicPerformance: TopicPerformance[];
  publishedThisWeek: number;
  totalReach: number;
  totalEngagement: number;
  totalAdSpendCents: number;
  totalAdSpendInr: number;
  bestPerformingTopics: TopicPerformance[];
  generatedAt: string;
}

export interface PostWiseRow {
  publishedContentId: string;
  contentItemId: string;
  title: string;
  topicTitle: string | null;
  platform: string;
  externalPostId: string | null;
  externalUrl: string | null;
  publishedAt: string | null;
  accountName: string | null;
  views: number;
  liveViews: number;
  reach: number;
  engagement: number;
  clicks: number;
  visits: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  ctr: number;
  leads: number;
  hasMetrics: boolean;
  metricDate: string | null;
}

export interface PostWisePerformance {
  posts: PostWiseRow[];
  totals: {
    posts: number;
    views: number;
    liveViews: number;
    reach: number;
    engagement: number;
    clicks: number;
    visits: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    leads: number;
    lastSyncedAt: string | null;
  };
  generatedAt: string;
}

interface MetricValues {
  views: number;
  reach: number;
  engagement: number;
  clicks: number;
  likes: number;
  shares: number;
  comments: number;
  saves: number;
}

interface GraphResult {
  ok: boolean;
  status: number;
  data: any;
  error?: string;
}

async function fetchGraphJson(url: string): Promise<GraphResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    const data: any = await resp.json().catch(() => null);
    if (!resp.ok || data?.error) {
      const msg =
        data?.error?.message ||
        `Meta Graph API error (HTTP ${resp.status})`;
      return { ok: false, status: resp.status, data, error: msg };
    }
    return { ok: true, status: resp.status, data };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err?.name === 'AbortError' ? 'Meta Graph API request timed out' : err?.message || 'Network error calling Meta Graph API',
    };
  } finally {
    clearTimeout(timer);
  }
}

function insightNumber(data: any, names: string[]): number | null {
  const list = Array.isArray(data?.data) ? data.data : [];
  for (const name of names) {
    const row = list.find((r: any) => String(r?.name || '') === name);
    if (!row) continue;
    const values = Array.isArray(row.values) ? row.values : [];
    const val = values.length > 0 ? values[values.length - 1]?.value : row.total_value?.value;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) return Number(val);
  }
  return null;
}

function derivePostUrl(platform: string, externalPostId: string | null, externalUrl: string | null): string | null {
  if (externalUrl && /^https?:\/\//i.test(externalUrl)) return externalUrl;
  if (!externalPostId) return null;
  const p = String(platform || '').toLowerCase();
  if (p === 'facebook') return `https://www.facebook.com/${externalPostId}`;
  if (p === 'instagram') return `https://www.instagram.com/p/${externalPostId}`;
  return null;
}

export class AnalyticsService {
  /**
   * When a userId is given, EVERY analytics query is restricted to that
   * user's own records (content, social accounts, leads, ad campaigns).
   * Without a userId (internal/legacy callers) the original global scope is used.
   */
  private async resolveAdsMetricScope(userId?: string): Promise<Record<string, any>> {
    if (!userId) return {};
    const [google, meta] = await Promise.all([
      db.googleAdsCampaign.findMany({
        where: { createdBy: userId },
        select: { id: true, externalCampaignId: true },
      }),
      db.metaAdsCampaign.findMany({
        where: { createdBy: userId },
        select: { id: true, externalCampaignId: true },
      }),
    ]);
    const ids = [
      ...google.flatMap((c) => [c.id, c.externalCampaignId]),
      ...meta.flatMap((c) => [c.id, c.externalCampaignId]),
    ].filter((v): v is string => typeof v === 'string' && v.length > 0);
    return { campaignId: { in: ids } };
  }

  /**
   * Get analytics summary across all platforms.
   */
  async getSummary(input?: {
    platform?: string;
    startDate?: Date;
    endDate?: Date;
    userId?: string;
  }): Promise<AnalyticsSummary> {
    const startDate = input?.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = input?.endDate || new Date();
    const userId = input?.userId;
    const contentScope = userId ? { createdBy: userId } : {};
    const socialScope = userId ? { publishedContent: { socialAccount: { userId } } } : {};

    // Content stats
    const totalContent = await db.contentItem.count({ where: contentScope });
    const published = await db.contentItem.count({ where: { ...contentScope, status: 'PUBLISHED' } });
    const pending = await db.contentItem.count({ where: { ...contentScope, status: 'PENDING_APPROVAL' } });
    const scheduled = await db.contentItem.count({
      where: { ...contentScope, status: { in: ['DRAFT', 'APPROVED'] }, scheduledFor: { not: null } },
    });
    const drafts = await db.contentItem.count({ where: { ...contentScope, status: 'DRAFT' } });

    // Social metrics
    const socialMetrics = await db.platformMetric.findMany({
      where: {
        metricDate: { gte: startDate, lte: endDate },
        ...socialScope,
        ...(input?.platform ? { platform: input.platform } : {}),
      },
    });

    const views = socialMetrics.reduce((sum, m) => sum + m.views, 0);
    const reach = socialMetrics.reduce((sum, m) => sum + m.reach, 0);
    const engagement = socialMetrics.reduce((sum, m) => sum + m.engagement, 0);
    const clicks = socialMetrics.reduce((sum, m) => sum + m.clicks, 0);
    const ctr = views > 0 ? (clicks / views) * 100 : 0;

    // Live views: only metrics attached to posts that are currently PUBLISHED.
    const metricPostIds = Array.from(new Set(socialMetrics.map((m) => m.publishedContentId).filter(Boolean)));
    const livePosts = metricPostIds.length
      ? await db.publishedContent.findMany({
          where: {
            id: { in: metricPostIds },
            status: 'PUBLISHED',
            ...(userId ? { socialAccount: { userId } } : {}),
          },
          select: { id: true },
        })
      : [];
    const livePostIds = new Set(livePosts.map((p) => p.id));
    const liveViews = socialMetrics.reduce(
      (sum, m) => sum + (livePostIds.has(m.publishedContentId) ? m.views : 0),
      0
    );

    const leads = await db.lead.count({
      where: {
        createdAt: { gte: startDate, lte: endDate },
        ...(userId ? { assignedTo: userId } : {}),
        ...(input?.platform ? { sourcePlatform: input.platform } : {}),
      },
    });

    let lastMetricsSyncAt: string | null = null;
    for (const m of socialMetrics) {
      const t = new Date(m.metricDate).getTime();
      if (!Number.isNaN(t) && (!lastMetricsSyncAt || t > new Date(lastMetricsSyncAt).getTime())) {
        lastMetricsSyncAt = new Date(t).toISOString();
      }
    }

    // Ads metrics (scoped to the user's own campaigns)
    const adsScope = await this.resolveAdsMetricScope(userId);
    const adsMetrics = await db.adsMetric.findMany({
      where: {
        metricDate: { gte: startDate, lte: endDate },
        ...adsScope,
        ...(input?.platform ? { platform: input.platform } : {}),
      },
    });

    const adSpendCents = adsMetrics.reduce((sum, m) => sum + m.spendCents, 0);
    const adImpressions = adsMetrics.reduce((sum, m) => sum + m.impressions, 0);
    const adClicks = adsMetrics.reduce((sum, m) => sum + m.clicks, 0);
    const adConversions = adsMetrics.reduce((sum, m) => sum + m.conversions, 0);
    const adCtr = adImpressions > 0 ? (adClicks / adImpressions) * 100 : 0;
    const costPerConversionCents = adConversions > 0 ? Math.round(adSpendCents / adConversions) : 0;
    const cplCents = adConversions > 0 ? Math.round(adSpendCents / adConversions) : 0;

    return {
      totalContent,
      published,
      pending,
      scheduled,
      drafts,
      views,
      liveViews,
      visits: clicks,
      reach,
      engagement,
      clicks,
      ctr: Math.round(ctr * 100) / 100,
      leads,
      adSpendCents,
      adSpendInr: Math.round(adSpendCents / 100),
      conversions: adConversions,
      costPerConversionCents,
      cplCents,
      cplInr: Math.round(cplCents / 100),
      lastMetricsSyncAt,
    };
  }

  /**
   * Get platform comparison data.
   */
  async getPlatformComparison(input?: {
    startDate?: Date;
    endDate?: Date;
    userId?: string;
  }): Promise<PlatformComparison[]> {
    const startDate = input?.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = input?.endDate || new Date();
    const userId = input?.userId;
    const adsScope = await this.resolveAdsMetricScope(userId);

    const platforms = ['youtube', 'facebook', 'instagram', 'linkedin', 'google_ads', 'meta_ads'];
    const comparison: PlatformComparison[] = [];

    const [socialMetrics, adsMetrics, liveRows, leadRows] = await Promise.all([
      db.platformMetric.findMany({
        where: {
          metricDate: { gte: startDate, lte: endDate },
          ...(userId ? { publishedContent: { socialAccount: { userId } } } : {}),
        },
      }),
      db.adsMetric.findMany({
        where: { metricDate: { gte: startDate, lte: endDate }, ...adsScope },
      }),
      db.publishedContent.findMany({
        where: { status: 'PUBLISHED', ...(userId ? { socialAccount: { userId } } : {}) },
        select: { id: true },
      }),
      db.lead.findMany({
        where: {
          createdAt: { gte: startDate, lte: endDate },
          ...(userId ? { assignedTo: userId } : {}),
        },
        select: { sourcePlatform: true },
      }),
    ]);
    const liveIds = new Set(liveRows.map((r) => r.id));
    const leadsByPlatform = new Map<string, number>();
    for (const l of leadRows) {
      const key = String(l.sourcePlatform || '').toLowerCase();
      if (!key) continue;
      leadsByPlatform.set(key, (leadsByPlatform.get(key) || 0) + 1);
    }

    for (const platform of platforms) {
      const rows = socialMetrics.filter((m) => String(m.platform).toLowerCase() === platform);
      const ads = adsMetrics.filter((m) => String(m.platform).toLowerCase() === platform);

      const views = rows.reduce((sum, m) => sum + m.views, 0);
      const liveViews = rows.reduce((sum, m) => sum + (liveIds.has(m.publishedContentId) ? m.views : 0), 0);
      const reach = rows.reduce((sum, m) => sum + m.reach, 0);
      const engagement = rows.reduce((sum, m) => sum + m.engagement, 0);
      const clicks = rows.reduce((sum, m) => sum + m.clicks, 0);
      const ctr = views > 0 ? (clicks / views) * 100 : 0;

      const adSpendCents = ads.reduce((sum, m) => sum + m.spendCents, 0);
      const adConversions = ads.reduce((sum, m) => sum + m.conversions, 0);
      const cplCents = adConversions > 0 ? Math.round(adSpendCents / adConversions) : 0;

      comparison.push({
        platform,
        views,
        liveViews,
        reach,
        engagement,
        clicks,
        visits: clicks,
        ctr: Math.round(ctr * 100) / 100,
        leads: leadsByPlatform.get(platform) || 0,
        adSpendCents,
        conversions: adConversions,
        cplCents,
      });
    }

    return comparison.sort((a, b) => b.views - a.views);
  }

  /**
   * Get best-performing topics.
   */
  async getTopicPerformance(input?: {
    startDate?: Date;
    endDate?: Date;
    limit?: number;
    userId?: string;
  }): Promise<TopicPerformance[]> {
    const startDate = input?.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = input?.endDate || new Date();
    const limit = input?.limit || 10;

    const contentItems = await db.contentItem.findMany({
      where: input?.userId ? { createdBy: input.userId } : {},
      include: {
        topic: true,
        publishedContent: {
          include: {
            metrics: {
              where: {
                metricDate: { gte: startDate, lte: endDate },
              },
            },
          },
        },
      },
    });

    const topicMap = new Map<string, TopicPerformance>();

    for (const item of contentItems) {
      if (!item.topic) continue;

      const topicId = item.topic.id;
      const existing = topicMap.get(topicId) || {
        topicId,
        topicTitle: item.topic.title,
        category: item.topic.category,
        contentCount: 0,
        publishedCount: 0,
        totalViews: 0,
        totalEngagement: 0,
        totalReach: 0,
        avgCtr: 0,
      };

      existing.contentCount++;
      if (item.status === 'PUBLISHED') existing.publishedCount++;

      for (const pc of item.publishedContent) {
        for (const m of pc.metrics) {
          existing.totalViews += m.views;
          existing.totalEngagement += m.engagement;
          existing.totalReach += m.reach;
        }
      }

      topicMap.set(topicId, existing);
    }

    const result = Array.from(topicMap.values()).map((t) => ({
      ...t,
      avgCtr: t.totalViews > 0 ? Math.round(((t.totalEngagement / t.totalViews) * 100) * 100) / 100 : 0,
    }));

    return result.sort((a, b) => b.totalViews - a.totalViews).slice(0, limit);
  }

  /**
   * Post-wise performance for every live Facebook / Instagram post, with its
   * latest synced metrics and leads attributed to that post.
   */
  async getPostWisePerformance(userId?: string): Promise<PostWisePerformance> {
    const posts = await db.publishedContent.findMany({
      where: {
        platform: { in: ['facebook', 'instagram'] },
        status: 'PUBLISHED',
        externalPostId: { not: null },
        ...(userId ? { socialAccount: { userId } } : {}),
      },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        contentItem: {
          select: { id: true, title: true, topic: { select: { id: true, title: true } } },
        },
        socialAccount: {
          select: { id: true, accountName: true, instagramAccountUsername: true },
        },
        metrics: { orderBy: { metricDate: 'desc' }, take: 1 },
      },
    });

    const leads = await db.lead.findMany({
      where: {
        sourcePostId: { not: null },
        ...(userId ? { assignedTo: userId } : {}),
      },
      select: { id: true, sourcePostId: true },
    });
    const leadsByPost = new Map<string, number>();
    for (const l of leads) {
      const key = String(l.sourcePostId || '').trim();
      if (!key) continue;
      leadsByPost.set(key, (leadsByPost.get(key) || 0) + 1);
    }

    const rows: PostWiseRow[] = posts.map((p: any) => {
      const latest = Array.isArray(p.metrics) && p.metrics.length > 0 ? p.metrics[0] : null;
      const platform = String(p.platform || '').toLowerCase();
      const leadCount = (leadsByPost.get(String(p.externalPostId || '')) || 0) + (leadsByPost.get(String(p.id)) || 0);
      return {
        publishedContentId: p.id,
        contentItemId: p.contentItemId,
        title: p.contentItem?.title || 'Untitled content',
        topicTitle: p.contentItem?.topic?.title ?? null,
        platform,
        externalPostId: p.externalPostId || null,
        externalUrl: derivePostUrl(platform, p.externalPostId || null, p.externalUrl || null),
        publishedAt: p.publishedAt ? new Date(p.publishedAt).toISOString() : null,
        accountName:
          platform === 'instagram'
            ? p.socialAccount?.instagramAccountUsername || p.socialAccount?.accountName || null
            : p.socialAccount?.accountName || null,
        views: latest?.views ?? 0,
        liveViews: latest?.views ?? 0,
        reach: latest?.reach ?? 0,
        engagement: latest?.engagement ?? 0,
        clicks: latest?.clicks ?? 0,
        visits: latest?.clicks ?? 0,
        likes: latest?.likes ?? 0,
        comments: latest?.comments ?? 0,
        shares: latest?.shares ?? 0,
        saves: latest?.saves ?? 0,
        ctr: latest?.ctr ?? 0,
        leads: leadCount,
        hasMetrics: !!latest,
        metricDate: latest?.metricDate ? new Date(latest.metricDate).toISOString() : null,
      };
    });

    const totals = rows.reduce(
      (acc, r) => ({
        ...acc,
        views: acc.views + r.views,
        liveViews: acc.liveViews + r.liveViews,
        reach: acc.reach + r.reach,
        engagement: acc.engagement + r.engagement,
        clicks: acc.clicks + r.clicks,
        visits: acc.visits + r.visits,
        likes: acc.likes + r.likes,
        comments: acc.comments + r.comments,
        shares: acc.shares + r.shares,
        saves: acc.saves + r.saves,
        leads: acc.leads + r.leads,
        lastSyncedAt:
          r.metricDate && (!acc.lastSyncedAt || new Date(r.metricDate).getTime() > new Date(acc.lastSyncedAt).getTime())
            ? r.metricDate
            : acc.lastSyncedAt,
      }),
      {
        posts: rows.length,
        views: 0,
        liveViews: 0,
        reach: 0,
        engagement: 0,
        clicks: 0,
        visits: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        leads: 0,
        lastSyncedAt: null as string | null,
      }
    );

    return { posts: rows, totals, generatedAt: new Date().toISOString() };
  }

  async getWeeklyReport(userId?: string): Promise<WeeklyReportData> {
    const endDate = new Date();
    const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const summary = await this.getSummary({ startDate, endDate, userId });
    const platformComparison = await this.getPlatformComparison({ startDate, endDate, userId });
    const topicPerformance = await this.getTopicPerformance({ startDate, endDate, limit: 10, userId });

    const publishedThisWeek = await db.contentItem.count({
      where: {
        status: 'PUBLISHED',
        publishedAt: { gte: startDate, lte: endDate },
        ...(userId ? { createdBy: userId } : {}),
      },
    });

    return {
      period: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
      summary,
      platformComparison,
      topicPerformance,
      publishedThisWeek,
      totalReach: summary.reach,
      totalEngagement: summary.engagement,
      totalAdSpendCents: summary.adSpendCents,
      totalAdSpendInr: summary.adSpendInr,
      bestPerformingTopics: topicPerformance.slice(0, 5),
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Sync real Facebook / Instagram post insights from Meta Graph API into
   * PlatformMetric (one evolving snapshot row per PublishedContent).
   * Read-only Graph GET requests only — never publishes or edits anything.
   * Provider errors are reported honestly per post; nothing is fabricated.
   */
  async syncPublishedMetrics(userId?: string): Promise<any> {
    const syncedAt = new Date().toISOString();
    const accounts: any[] = await db.socialAccount.findMany({
      where: {
        isActive: true,
        platform: { in: ['facebook', 'instagram'] },
        ...(userId ? { userId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
    const accountSummaries = accounts.map((a) => ({
      id: a.id,
      platform: String(a.platform || '').toLowerCase(),
      accountName: a.accountName,
      accountId: a.accountId,
      instagramAccountId: a.instagramAccountId || null,
    }));

    if (!accounts.length) {
      return {
        ok: false,
        synced: false,
        syncedAt,
        postsProcessed: 0,
        postsSucceeded: 0,
        postsFailed: 0,
        accounts: accountSummaries,
        results: [],
        errors: [],
        message:
          'No active Facebook / Instagram account is connected. Connect your account on the Social page first, then sync metrics.',
      };
    }

    const posts: any[] = await db.publishedContent.findMany({
      where: {
        platform: { in: ['facebook', 'instagram'] },
        status: 'PUBLISHED',
        externalPostId: { not: null },
        ...(userId ? { socialAccount: { userId } } : {}),
      },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        contentItem: { select: { id: true, title: true } },
        socialAccount: {
          select: {
            id: true,
            platform: true,
            accountId: true,
            pageId: true,
            instagramAccountId: true,
            isActive: true,
          },
        },
      },
      take: 100,
    });

    if (!posts.length) {
      return {
        ok: true,
        synced: false,
        syncedAt,
        postsProcessed: 0,
        postsSucceeded: 0,
        postsFailed: 0,
        accounts: accountSummaries,
        results: [],
        errors: [],
        message:
          'There are no live Facebook / Instagram posts yet to sync insights for. Publish content first.',
      };
    }

    const results: any[] = [];
    const errors: Array<{ publishedContentId: string; platform: string; externalPostId: string; title: string; error: string }> = [];
    let succeeded = 0;
    let failed = 0;

    for (const post of posts) {
      const platform = String(post.platform || '').toLowerCase();
      const externalPostId = String(post.externalPostId || '');
      const title = post.contentItem?.title || '';
      const warnings: string[] = [];
      try {
        const account = this.pickInsightsAccount(post, accounts);
        if (!account) {
          throw new Error(`No active ${platform} account connected to read insights for this post`);
        }
        let accessToken = '';
        try {
          accessToken = decrypt(account.accessTokenEncrypted);
        } catch {
          throw new Error('Stored access token could not be decrypted — reconnect the account from the Social page');
        }
        if (!accessToken) throw new Error('Connected account has no usable access token');

        let fetched: { metrics: Partial<MetricValues> & { totalInteractions?: number }; warnings: string[] };
        if (platform === 'facebook') {
          fetched = await this.fetchFacebookMetrics(externalPostId, accessToken);
        } else if (platform === 'instagram') {
          fetched = await this.fetchInstagramMetrics(externalPostId, accessToken);
        } else {
          throw new Error(`Unsupported platform: ${platform}`);
        }
        warnings.push(...fetched.warnings);

        const prev = await db.platformMetric.findFirst({
          where: { publishedContentId: post.id },
          orderBy: { metricDate: 'desc' },
        });
        const partial = fetched.metrics;
        const pick = (key: keyof MetricValues) => {
          if (partial[key] !== undefined) return Number(partial[key]) || 0;
          return prev ? Number((prev as any)[key]) || 0 : 0;
        };
        const values = {
          views: pick('views'),
          reach: pick('reach'),
          clicks: pick('clicks'),
          likes: pick('likes'),
          comments: pick('comments'),
          shares: pick('shares'),
          saves: pick('saves'),
        };
        let engagement = values.likes + values.comments + values.shares + values.saves;
        if (engagement === 0 && partial.totalInteractions !== undefined) {
          engagement = partial.totalInteractions;
        } else if (engagement === 0 && prev && warnings.some((w) => w.includes('insights'))) {
          engagement = prev.engagement || 0;
        }
        const ctr = values.views > 0 ? Math.round((values.clicks / values.views) * 10000) / 100 : 0;
        const now = new Date();
        const data = {
          platform,
          metricDate: now,
          views: values.views,
          reach: values.reach,
          engagement,
          clicks: values.clicks,
          ctr,
          likes: values.likes,
          shares: values.shares,
          comments: values.comments,
          saves: values.saves,
        };
        if (prev) {
          await db.platformMetric.update({ where: { id: prev.id }, data });
        } else {
          await db.platformMetric.create({ data: { publishedContentId: post.id, ...data } });
        }
        succeeded += 1;
        results.push({
          publishedContentId: post.id,
          contentItemId: post.contentItemId,
          title,
          platform,
          externalPostId,
          ok: true,
          warnings,
          metrics: { ...values, engagement, ctr, metricDate: now.toISOString() },
        });
      } catch (err: any) {
        failed += 1;
        const message = err?.message || 'Failed to fetch insights';
        errors.push({
          publishedContentId: post.id,
          platform,
          externalPostId,
          title,
          error: message,
        });
        results.push({
          publishedContentId: post.id,
          contentItemId: post.contentItemId,
          title,
          platform,
          externalPostId,
          ok: false,
          warnings,
          error: message,
        });
      }
    }

    const ok = failed === 0 && succeeded > 0;
    const message =
      succeeded === 0
        ? `Metrics sync failed — the insights provider returned an error for ${failed} post(s). Details are listed below.`
        : failed > 0
          ? `${succeeded} post(s) synced and ${failed} failed — see the provider errors below.`
          : `${succeeded} live post(s) synced with real Meta metrics.${
              results.some((r) => r.warnings?.length) ? ' Some insights returned warnings.' : ''
            }`;

    logger.info(
      { postsProcessed: posts.length, succeeded, failed, accounts: accounts.length },
      'Meta insights sync completed'
    );

    return {
      ok,
      synced: succeeded > 0,
      syncedAt,
      postsProcessed: posts.length,
      postsSucceeded: succeeded,
      postsFailed: failed,
      accounts: accountSummaries,
      results,
      errors,
      message,
    };
  }

  private pickInsightsAccount(post: any, accounts: any[]): any | null {
    const platform = String(post.platform || '').toLowerCase();
    const own = accounts.find((a) => a.id === post.socialAccountId);
    if (own) return own;
    const source = post.socialAccount || {};
    if (platform === 'instagram') {
      const ig = accounts.find(
        (a) =>
          String(a.platform).toLowerCase() === 'instagram' &&
          source.instagramAccountId &&
          a.accountId === source.instagramAccountId
      );
      if (ig) return ig;
      // A linked Facebook page token can read insights for its Instagram account.
      const linkedFb = accounts.find(
        (a) =>
          String(a.platform).toLowerCase() === 'facebook' &&
          a.instagramAccountId &&
          source.instagramAccountId &&
          a.instagramAccountId === source.instagramAccountId
      );
      if (linkedFb) return linkedFb;
      return accounts.find((a) => String(a.platform).toLowerCase() === 'instagram') || null;
    }
    const samePage = accounts.find(
      (a) =>
        String(a.platform).toLowerCase() === 'facebook' &&
        ((source.pageId && a.pageId === source.pageId) || (source.accountId && a.accountId === source.accountId))
    );
    return samePage || accounts.find((a) => String(a.platform).toLowerCase() === 'facebook') || null;
  }

  private async fetchFacebookMetrics(
    postId: string,
    accessToken: string
  ): Promise<{ metrics: Partial<MetricValues> & { totalInteractions?: number }; warnings: string[] }> {
    const warnings: string[] = [];
    const token = encodeURIComponent(accessToken);
    const base = await fetchGraphJson(
      metaGraphUrl(
        `${encodeURIComponent(postId)}?fields=id,shares,reactions.summary(true),likes.summary(true),comments.summary(true)&access_token=${token}`
      )
    );
    if (!base.ok) throw new Error(`Facebook post ${postId}: ${base.error}`);
    const d = base.data || {};
    const likes = Number(d.reactions?.summary?.total ?? d.likes?.summary?.total ?? 0) || 0;
    const comments = Number(d.comments?.summary?.total ?? 0) || 0;
    const shares = Number(d.shares?.count ?? 0) || 0;
    const metrics: Partial<MetricValues> & { totalInteractions?: number } = { likes, comments, shares };

    const ins = await fetchGraphJson(
      metaGraphUrl(
        `${encodeURIComponent(postId)}/insights?metric=post_impressions,post_impressions_unique,post_clicks&access_token=${token}`
      )
    );
    if (!ins.ok) {
      warnings.push(`Facebook insights unavailable for ${postId}: ${ins.error}`);
    } else {
      const views = insightNumber(ins.data, ['post_impressions']);
      const reach = insightNumber(ins.data, ['post_impressions_unique', 'post_impressions_reach']);
      const clicks = insightNumber(ins.data, ['post_clicks']);
      if (views !== null) metrics.views = views;
      if (reach !== null) metrics.reach = reach;
      if (clicks !== null) metrics.clicks = clicks;
      if (views === null && reach === null && clicks === null) {
        warnings.push(`Facebook insights returned no supported metrics for ${postId}`);
      }
    }
    return { metrics, warnings };
  }

  private async fetchInstagramMetrics(
    mediaId: string,
    accessToken: string
  ): Promise<{ metrics: Partial<MetricValues> & { totalInteractions?: number }; warnings: string[] }> {
    const warnings: string[] = [];
    const token = encodeURIComponent(accessToken);
    const base = await fetchGraphJson(
      metaGraphUrl(
        `${encodeURIComponent(mediaId)}?fields=id,like_count,comments_count,media_type,permalink&access_token=${token}`
      )
    );
    if (!base.ok) throw new Error(`Instagram media ${mediaId}: ${base.error}`);
    const d = base.data || {};
    const likes = Number(d.like_count ?? 0) || 0;
    const comments = Number(d.comments_count ?? 0) || 0;
    const metrics: Partial<MetricValues> & { totalInteractions?: number } = { likes, comments };

    let ins = await fetchGraphJson(
      metaGraphUrl(
        `${encodeURIComponent(mediaId)}/insights?metric=views,reach,saved,shares,total_interactions&access_token=${token}`
      )
    );
    if (!ins.ok) {
      const fallback = await fetchGraphJson(
        metaGraphUrl(`${encodeURIComponent(mediaId)}/insights?metric=impressions,reach,saved,shares&access_token=${token}`)
      );
      if (fallback.ok) {
        ins = fallback;
        warnings.push(`Instagram insights used legacy 'impressions' metric for ${mediaId}`);
      } else {
        warnings.push(`Instagram insights unavailable for ${mediaId}: ${ins.error}`);
        return { metrics, warnings };
      }
    }
    const views = insightNumber(ins.data, ['views', 'impressions']);
    const reach = insightNumber(ins.data, ['reach']);
    const saves = insightNumber(ins.data, ['saved']);
    const shares = insightNumber(ins.data, ['shares']);
    const totalInteractions = insightNumber(ins.data, ['total_interactions']);
    if (views !== null) metrics.views = views;
    if (reach !== null) metrics.reach = reach;
    if (saves !== null) metrics.saves = saves;
    if (shares !== null) metrics.shares = shares;
    if (totalInteractions !== null) metrics.totalInteractions = totalInteractions;
    return { metrics, warnings };
  }
}

export const analyticsService = new AnalyticsService();
