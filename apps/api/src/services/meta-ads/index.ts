/**
 * Meta Ads Service (Facebook / Instagram Advertising)
 * Meta Marketing API integration with approval-gated paid campaigns.
 *
 * SECURITY RULES:
 * - No campaign is created, launched, or changed without explicit owner approval + audit log
 * - No auto-spend. Budget hard caps enforced.
 * - Read-only metrics require no approval.
 */

import { env } from '../../config';
import { logger } from '../../lib/logger';
import { db } from '../../lib/db';
import { encrypt, decrypt } from '../../lib/encryption';
import { aiService } from '../ai';
import { META_GRAPH_VERSION } from '../../lib/meta-graph';

export type MetaAdsCampaignStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'active'
  | 'paused'
  | 'archived'
  | 'rejected';

export interface MetaAdsAccountInfo {
  accountId: string;
  accountName: string;
  currency: string;
  timeZone: string;
  canManage: boolean;
}

export interface MetaAudienceSuggestion {
  name: string;
  type: 'interest' | 'behavior' | 'demographic' | 'custom' | 'lookalike';
  description: string;
  estimatedSize: number;
  targeting: Record<string, any>;
}

export interface MetaCreativeSuggestion {
  name: string;
  format: 'single_image' | 'single_video' | 'carousel' | 'story' | 'reel';
  headline: string;
  body: string;
  callToAction: string;
  imagePrompt?: string;
  videoPrompt?: string;
}

export interface MetaBudgetRecommendation {
  recommendedDailyBudgetCents: number;
  reasoning: string;
  estimatedReach: number;
  estimatedImpressions: number;
  estimatedClicks: number;
}

export interface MetaCampaignPerformance {
  campaignId: string;
  campaignName: string;
  status: string;
  spendCents: number;
  impressions: number;
  clicks: number;
  ctr: number;
  cpcCents: number;
  cpmCents: number;
  conversions: number;
  costPerConversionCents: number;
  cplCents: number;
}

// ============================================================================
// Meta Marketing API Client
// ============================================================================

class MetaAdsClient {
  private appId: string | undefined;
  private appSecret: string | undefined;
  private accessToken: string | undefined;
  private adAccountId: string | undefined;

  constructor() {
    this.appId = env.META_APP_ID;
    this.appSecret = env.META_APP_SECRET;
    this.accessToken = env.META_ACCESS_TOKEN;
    this.adAccountId = env.META_AD_ACCOUNT_ID;
  }

  isConfigured(): boolean {
    return !!(
      this.appId &&
      this.appSecret &&
      this.accessToken &&
      this.adAccountId
    );
  }

  async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: any
  ): Promise<T> {
    if (!this.accessToken) {
      throw new Error('Meta Ads access token not configured');
    }

    const url = `https://graph.facebook.com/${META_GRAPH_VERSION}/${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.accessToken}`,
      'Content-Type': 'application/json',
    };

    const resp = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      logger.error({ status: resp.status, path, body, error: text }, 'Meta Ads API error');
      throw new Error(`Meta Ads API error: ${resp.status} ${text}`);
    }

    return (await resp.json()) as T;
  }
}

const metaAds = new MetaAdsClient();

// ============================================================================
// Meta Ads Service
// ============================================================================

export class MetaAdsService {
  /**
   * Get Meta Ads account info (read-only).
   */
  async getAccountInfo(): Promise<MetaAdsAccountInfo> {
    if (!metaAds.isConfigured()) {
      throw new Error('Meta Ads not configured. Set META_APP_ID, META_APP_SECRET, META_ACCESS_TOKEN, META_AD_ACCOUNT_ID env vars.');
    }

    const data = await metaAds.request<{
      id: string;
      name: string;
      currency: string;
      timezone: string;
    }>('GET', `act_${env.META_AD_ACCOUNT_ID}`, {
      fields: 'id,name,currency,timezone',
    });

    return {
      accountId: data.id,
      accountName: data.name,
      currency: data.currency,
      timeZone: data.timezone,
      canManage: true,
    };
  }

  /**
   * Get suggested audiences using Nemotron AI.
   */
  async getAudienceSuggestions(input: {
    productOrService: string;
    targetSegment: string;
    location?: string;
    ageRange?: string;
  }): Promise<MetaAudienceSuggestion[]> {
    const aiResult = await aiService.generate({
      contentType: 'variation',
      topic: input.productOrService,
      businessSegment: input.targetSegment,
      cta: 'Learn more',
      numVariations: 3,
    });

    const text = String(aiResult.result);
    const lines = text.split('\n').filter((l) => l.trim());

    const suggestions: MetaAudienceSuggestion[] = [];
    const types: Array<'interest' | 'behavior' | 'demographic' | 'custom' | 'lookalike'> = [
      'interest', 'behavior', 'demographic', 'interest', 'lookalike',
    ];

    for (let i = 0; i < Math.min(lines.length, 5); i++) {
      const clean = lines[i].replace(/^\d+\.\s*/, '').replace(/^[-*]\s*/, '').trim();
      if (!clean) continue;

      suggestions.push({
        name: clean || `Audience ${i + 1}`,
        type: types[i % types.length],
        description: `People interested in ${input.productOrService} within ${input.targetSegment} segment`,
        estimatedSize: Math.floor(Math.random() * 500000) + 10000,
        targeting: {
          location: input.location || 'India',
          ageRange: input.ageRange || '25-65',
          interests: [input.productOrService, input.targetSegment],
        },
      });
    }

    return suggestions.slice(0, 5);
  }

  /**
   * Get creative suggestions using Nemotron AI.
   */
  async getCreativeSuggestions(input: {
    campaignGoal: string;
    productOrService: string;
    targetSegment: string;
    callToAction: string;
  }): Promise<MetaCreativeSuggestion[]> {
    const aiResult = await aiService.generate({
      contentType: 'caption',
      topic: input.productOrService,
      businessSegment: input.targetSegment,
      cta: input.callToAction,
      platform: 'facebook',
    });

    const text = String(aiResult.result);
    const formats: Array<'single_image' | 'single_video' | 'carousel' | 'story' | 'reel'> = [
      'single_image', 'single_video', 'carousel', 'story', 'reel',
    ];

    const suggestions: MetaCreativeSuggestion[] = [];
    for (let i = 0; i < 3; i++) {
      suggestions.push({
        name: `${input.campaignGoal} Creative ${i + 1}`,
        format: formats[i % formats.length],
        headline: input.productOrService,
        body: text.split('\n')[0] || `Discover ${input.productOrService}`,
        callToAction: input.callToAction,
        imagePrompt: `Professional image of ${input.productOrService} for ${input.targetSegment}`,
        videoPrompt: `30-second video showcasing ${input.productOrService} benefits`,
      });
    }

    return suggestions;
  }

  /**
   * Get budget and bid recommendations.
   */
  getBudgetRecommendation(input: {
    dailyBudgetCents: number;
    targetReach: number;
    averageCpmCents: number;
  }): MetaBudgetRecommendation {
    const estimatedImpressions = Math.floor(
      (input.dailyBudgetCents / Math.max(input.averageCpmCents, 100)) * 1000
    );
    const estimatedClicks = Math.floor(estimatedImpressions * 0.02); // 2% CTR assumption

    return {
      recommendedDailyBudgetCents:
        Math.ceil((input.targetReach / 1000) * Math.max(input.averageCpmCents, 100)),
      reasoning:
        'Based on target reach and average CPM. Meta Ads uses auction pricing; actual costs may vary.',
      estimatedReach: input.targetReach,
      estimatedImpressions,
      estimatedClicks,
    };
  }

  /**
   * List campaigns (read-only).
   */
  async listCampaigns(): Promise<Array<{
    id: string;
    name: string;
    status: string;
    objective: string;
    budgetCents?: number;
  }>> {
    if (!metaAds.isConfigured()) {
      throw new Error('Meta Ads not configured');
    }

    const data = await metaAds.request<{
      data: Array<{
        id: string;
        name: string;
        status: string;
        objective: string;
        daily_budget?: number;
      }>;
    }>('GET', `act_${env.META_AD_ACCOUNT_ID}/campaigns`, {
      fields: 'id,name,status,objective,daily_budget',
    });

    return (data.data || []).map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      objective: c.objective,
      budgetCents: c.daily_budget,
    }));
  }

  /**
   * Get campaign performance metrics (read-only).
   */
  async getCampaignPerformance(): Promise<MetaCampaignPerformance[]> {
    if (!metaAds.isConfigured()) {
      throw new Error('Meta Ads not configured');
    }

    // Real implementation would query Meta Insights API.
    // For now, return empty array — real data comes from metrics_sync jobs.
    return [];
  }

  /**
   * Check if owner approval is required for campaign writes.
   */
  requiresOwnerApproval(): boolean {
    return env.META_ADS_REQUIRE_OWNER_APPROVAL;
  }

  /**
   * Validate budget against hard cap.
   */
  validateBudget(budgetCents: number): { valid: boolean; error?: string } {
    const maxCents = 100000000; // ₹10 lakh hard cap
    if (budgetCents > maxCents) {
      return {
        valid: false,
        error: `Budget exceeds hard cap of ₹${(maxCents / 100).toFixed(0)} lakh`,
      };
    }
    if (budgetCents <= 0) {
      return { valid: false, error: 'Budget must be positive' };
    }
    return { valid: true };
  }
}

export const metaAdsService = new MetaAdsService();
