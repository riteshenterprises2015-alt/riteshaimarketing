/**
 * Marketing Analytics Service
 * Aggregates metrics from social platforms + Google/Meta Ads.
 * Computes views, reach, engagement, CTR, leads, conversions, ad spend, CPL.
 * Best-performing topics, platform comparison, weekly reports.
 */

import { db } from '../../lib/db';
import { logger } from '../../lib/logger';
import { env } from '../../config';

export interface AnalyticsSummary {
  totalContent: number;
  published: number;
  pending: number;
  drafts: number;
  views: number;
  reach: number;
  engagement: number;
  clicks: number;
  ctr: number;
  adSpendCents: number;
  adSpendInr: number;
  conversions: number;
  costPerConversionCents: number;
  cplCents: number;
  cplInr: number;
}

export interface PlatformComparison {
  platform: string;
  views: number;
  reach: number;
  engagement: number;
  clicks: number;
  ctr: number;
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

export class AnalyticsService {
  /**
   * Get analytics summary across all platforms.
   */
  async getSummary(input?: {
    platform?: string;
    startDate?: Date;
    endDate?: Date;
  }): Promise<AnalyticsSummary> {
    const startDate = input?.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = input?.endDate || new Date();

    // Content stats
    const totalContent = await db.contentItem.count();
    const published = await db.contentItem.count({ where: { status: 'PUBLISHED' } });
    const pending = await db.contentItem.count({ where: { status: 'PENDING_APPROVAL' } });
    const drafts = await db.contentItem.count({ where: { status: 'DRAFT' } });

    // Social metrics
    const socialMetrics = await db.platformMetric.findMany({
      where: {
        metricDate: { gte: startDate, lte: endDate },
        ...(input?.platform ? { platform: input.platform } : {}),
      },
    });

    const views = socialMetrics.reduce((sum, m) => sum + m.views, 0);
    const reach = socialMetrics.reduce((sum, m) => sum + m.reach, 0);
    const engagement = socialMetrics.reduce((sum, m) => sum + m.engagement, 0);
    const clicks = socialMetrics.reduce((sum, m) => sum + m.clicks, 0);
    const ctr = views > 0 ? (clicks / views) * 100 : 0;

    // Ads metrics
    const adsMetrics = await db.adsMetric.findMany({
      where: {
        metricDate: { gte: startDate, lte: endDate },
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
      drafts,
      views,
      reach,
      engagement,
      clicks,
      ctr: Math.round(ctr * 100) / 100,
      adSpendCents,
      adSpendInr: Math.round(adSpendCents / 100),
      conversions: adConversions,
      costPerConversionCents,
      cplCents,
      cplInr: Math.round(cplCents / 100),
    };
  }

  /**
   * Get platform comparison data.
   */
  async getPlatformComparison(input?: {
    startDate?: Date;
    endDate?: Date;
  }): Promise<PlatformComparison[]> {
    const startDate = input?.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = input?.endDate || new Date();

    const platforms = ['youtube', 'facebook', 'instagram', 'linkedin', 'google_ads', 'meta_ads'];
    const comparison: PlatformComparison[] = [];

    for (const platform of platforms) {
      const socialMetrics = await db.platformMetric.findMany({
        where: {
          platform,
          metricDate: { gte: startDate, lte: endDate },
        },
      });

      const adsMetrics = await db.adsMetric.findMany({
        where: {
          platform,
          metricDate: { gte: startDate, lte: endDate },
        },
      });

      const views = socialMetrics.reduce((sum, m) => sum + m.views, 0);
      const reach = socialMetrics.reduce((sum, m) => sum + m.reach, 0);
      const engagement = socialMetrics.reduce((sum, m) => sum + m.engagement, 0);
      const clicks = socialMetrics.reduce((sum, m) => sum + m.clicks, 0);
      const ctr = views > 0 ? (clicks / views) * 100 : 0;

      const adSpendCents = adsMetrics.reduce((sum, m) => sum + m.spendCents, 0);
      const adConversions = adsMetrics.reduce((sum, m) => sum + m.conversions, 0);
      const cplCents = adConversions > 0 ? Math.round(adSpendCents / adConversions) : 0;

      comparison.push({
        platform,
        views,
        reach,
        engagement,
        clicks,
        ctr: Math.round(ctr * 100) / 100,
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
  }): Promise<TopicPerformance[]> {
    const startDate = input?.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = input?.endDate || new Date();
    const limit = input?.limit || 10;

    const contentItems = await db.contentItem.findMany({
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
   * Generate weekly report data.
   */
  async getWeeklyReport(): Promise<WeeklyReportData> {
    const endDate = new Date();
    const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const summary = await this.getSummary({ startDate, endDate });
    const platformComparison = await this.getPlatformComparison({ startDate, endDate });
    const topicPerformance = await this.getTopicPerformance({ startDate, endDate, limit: 10 });

    const publishedThisWeek = await db.contentItem.count({
      where: {
        status: 'PUBLISHED',
        publishedAt: { gte: startDate, lte: endDate },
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
}

export const analyticsService = new AnalyticsService();
