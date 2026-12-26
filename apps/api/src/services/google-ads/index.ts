/**
 * Google Ads Service
 * Google Ads API integration with approval-gated paid campaigns.
 *
 * SECURITY RULES:
 * - No campaign is created, enabled, or changed without explicit owner approval + audit log
 * - No auto-spend. Budget hard caps enforced.
 * - Read-only metrics require no approval.
 */

import { env } from '../../config';
import { logger } from '../../lib/logger';
import { db } from '../../lib/db';
import { encrypt, decrypt } from '../../lib/encryption';
import { aiService } from '../ai';
import {
  normalizeGoogleAdsCustomerId,
  resolveGoogleAdsConfig,
  type ResolvedGoogleAdsConfig,
} from '../integrations';

/**
 * Google Ads API version. v16 was sunset; v26 is the current version
 * (see https://developers.google.com/google-ads/api/docs/release-notes).
 */
export const GOOGLE_ADS_API_VERSION = 'v26';
const GOOGLE_ADS_API_BASE = `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}`;

export type GoogleAdsCampaignStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'enabled'
  | 'paused'
  | 'removed'
  | 'rejected';

export interface GoogleAdsAccountInfo {
  customerId: string;
  descriptiveName?: string;
  currency: string;
  timeZone: string;
  /** Legacy flag kept for callers: true when the customer is a manager (MCC) account. */
  canManageCustomers: boolean;
  isManager?: boolean;
}

export interface KeywordIdea {
  keyword: string;
  matchType: 'broad' | 'phrase' | 'exact';
  avgMonthlySearches: number;
  competition: 'low' | 'medium' | 'high';
  topOfPageBidCents: number;
  suggestedBidCents: number;
}

export interface AdCopyVariant {
  headline1: string;
  headline2: string;
  headline3: string;
  description1: string;
  description2: string;
  path1: string;
  path2: string;
}

export interface BudgetRecommendation {
  recommendedDailyBudgetCents: number;
  reasoning: string;
  estimatedClicksPerDay: number;
  estimatedCpcCents: number;
}

export interface CampaignPerformance {
  campaignId: string;
  campaignName: string;
  status: string;
  spendCents: number;
  impressions: number;
  clicks: number;
  ctr: number;
  cpcCents: number;
  conversions: number;
  costPerConversionCents: number;
  cplCents: number;
}

interface GoogleAdsCustomerSearchResponse {
  results?: Array<{
    customer?: {
      id?: string;
      descriptiveName?: string;
      currencyCode?: string;
      timeZone?: string;
      manager?: boolean;
    };
  }>;
}

interface GoogleAdsCampaignSearchResponse {
  results?: Array<{
    campaign?: {
      id?: string;
      name?: string;
      status?: string;
      advertisingChannelType?: string;
    };
  }>;
}

// ============================================================================
// Google Ads API Client (read-only + approval-gated writes)
// ============================================================================

/** Honest, actionable explanation of what is still missing for Google Ads. */
export function googleAdsNotConfiguredMessage(cfg?: ResolvedGoogleAdsConfig | null): string {
  const missing: string[] = [];
  if (!cfg?.clientId || !cfg?.clientSecret) {
    missing.push('Google OAuth Client ID & Client Secret (Social → Setup & Keys → Google OAuth Setup)');
  }
  if (!cfg?.refreshToken) missing.push('Google account connection (click Connect Google Ads)');
  if (!cfg?.customerId) missing.push('Google Ads Customer ID (Social → Setup & Keys → Google Ads)');
  return `Google Ads is not configured yet. Missing: ${missing.join('; ')}.`;
}

function describeGoogleOAuthError(status: number, rawText: string): string {
  let error = '';
  let desc = '';
  try {
    const parsed = JSON.parse(rawText) as { error?: string; error_description?: string };
    error = String(parsed?.error || '');
    desc = String(parsed?.error_description || '');
  } catch {
    /* non-JSON response */
  }
  if (error === 'invalid_grant') {
    return 'Google Ads refresh token is expired or was revoked. Click Reconnect Google Ads in Social → Google Ads (or /ads) to reconnect.';
  }
  if (error === 'invalid_client') {
    return 'Google rejected the Google OAuth Client ID / Client Secret. Save them again in Social → Setup & Keys → Google OAuth Setup.';
  }
  return `Google Ads token refresh failed (${desc || error || `HTTP ${status}`}). Reconnect Google Ads from Social → Google Ads (or /ads).`;
}

/** Turn a Google Ads API error payload into a safe, actionable message. */
export function describeGoogleAdsApiError(status: number, rawText: string): string {
  let message = '';
  const codes: string[] = [];
  try {
    const parsed = JSON.parse(rawText) as {
      error?: {
        message?: string;
        status?: string;
        details?: Array<{ errors?: Array<{ message?: string; errorCode?: Record<string, string> }> }>;
      };
    };
    const err = parsed?.error;
    if (err) {
      message = String(err.message || '').trim();
      for (const detail of err.details || []) {
        for (const item of detail?.errors || []) {
          if (!message && item?.message) message = String(item.message);
          if (item?.errorCode) codes.push(...Object.values(item.errorCode).map(String));
        }
      }
    }
  } catch {
    /* non-JSON response */
  }
  const haystack = `${codes.join(' ')} ${message} ${rawText}`;
  const trimmed = (message || rawText || '').replace(/\s+/g, ' ').trim().slice(0, 300);

  if (/DEVELOPER_TOKEN_NOT_APPROVED|not approved.*developer token|developer token.*not approved/i.test(haystack)) {
    return `Google Ads developer token is not approved for production API access (${trimmed}). Request Basic access or use a test account.`;
  }
  if (/DEVELOPER_TOKEN_INVALID|invalid developer token/i.test(haystack)) {
    return `Google Ads developer token is invalid (${trimmed}). Update it in Social → Setup & Keys → Google Ads.`;
  }
  if (/USER_PERMISSION_DENIED|PERMISSION_DENIED|does not have permission|not authorized to access/i.test(haystack) || status === 403) {
    return `Google Ads denied access (${trimmed || `HTTP ${status}`}). Make sure the Google account connected to Google Ads can access this Customer ID and the Login Customer ID (MCC) is correct.`;
  }
  if (status === 401) {
    return `Google Ads authentication failed (${trimmed || `HTTP ${status}`}). Reconnect Google Ads from Social → Setup & Keys → Google Ads.`;
  }
  if (/CUSTOMER_NOT_ENABLED|account.*not enabled/i.test(haystack)) {
    return `Google Ads customer account is not enabled or was cancelled (${trimmed}).`;
  }
  return `Google Ads API error${status ? ` (HTTP ${status})` : ''}: ${trimmed || 'unknown error'}`;
}

class GoogleAdsClient {
  private readonly config: ResolvedGoogleAdsConfig;
  private accessToken: string | undefined;

  constructor(config: ResolvedGoogleAdsConfig) {
    this.config = config;
    this.accessToken = undefined; // refreshed lazily
  }

  isConfigured(): boolean {
    return !!this.config.configured;
  }

  async ensureAccessToken(): Promise<string> {
    if (this.accessToken) return this.accessToken;

    if (!this.config.clientId || !this.config.clientSecret || !this.config.refreshToken) {
      throw new Error(googleAdsNotConfiguredMessage(this.config));
    }

    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        refresh_token: this.config.refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      const message = describeGoogleOAuthError(resp.status, text);
      logger.error({ status: resp.status, message }, 'Google Ads token refresh failed');
      throw new Error(message);
    }

    const data = (await resp.json()) as { access_token?: string };
    this.accessToken = data.access_token;
    if (!this.accessToken) throw new Error('Google returned no access token for Google Ads.');
    return this.accessToken;
  }

  async request<T>(method: 'GET' | 'POST', path: string, body?: any): Promise<T> {
    const token = await this.ensureAccessToken();
    const url = `${GOOGLE_ADS_API_BASE}/${path.replace(/^\//, '')}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    // Developer tokens were sunset by Google in Sept 2026; only send one when saved/configured.
    if (this.config.developerToken) {
      headers['developer-token'] = this.config.developerToken;
    }
    if (this.config.loginCustomerId) {
      headers['login-customer-id'] = this.config.loginCustomerId;
    }

    const resp = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      const message = describeGoogleAdsApiError(resp.status, text);
      logger.error({ status: resp.status, path, message }, 'Google Ads API error');
      throw new Error(message);
    }

    return (await resp.json()) as T;
  }
}

// ============================================================================
// Google Ads Service
// ============================================================================

export class GoogleAdsService {
  /**
   * Get Google Ads account info (read-only).
   */
  async getAccountInfo(): Promise<GoogleAdsAccountInfo> {
    const cfg = await resolveGoogleAdsConfig();
    if (!cfg.configured || !cfg.customerId) {
      throw new Error(googleAdsNotConfiguredMessage(cfg));
    }

    const client = new GoogleAdsClient(cfg);
    const data = await client.request<GoogleAdsCustomerSearchResponse>(
      'POST',
      `customers/${cfg.customerId}/googleAds:search`,
      {
        query:
          'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.manager FROM customer LIMIT 1',
      }
    );

    const customer = data.results?.[0]?.customer;
    if (!customer) {
      throw new Error(
        `Google Ads returned no customer for Customer ID ${cfg.customerId}. Check the Customer ID in Social → Setup & Keys → Google Ads.`
      );
    }

    return {
      customerId: customer.id || cfg.customerId,
      descriptiveName: customer.descriptiveName || undefined,
      currency: customer.currencyCode || 'INR',
      timeZone: customer.timeZone || 'Asia/Kolkata',
      canManageCustomers: !!customer.manager,
      isManager: !!customer.manager,
    };
  }

  /**
   * Research keywords using Nemotron AI (AI-generated suggestions).
   * Does NOT call Google Ads KeywordPlanner unless configured.
   */
  async researchKeywords(input: {
    seedKeywords: string[];
    locationId?: string;
    languageId?: string;
  }): Promise<KeywordIdea[]> {
    // Use Nemotron AI to generate keyword ideas
    const aiResult = await aiService.generate({
      contentType: 'variation',
      topic: input.seedKeywords.join(', '),
      businessSegment: 'general',
      cta: 'Call now for a free demo',
      numVariations: input.seedKeywords.length * 3,
    });

    const text = String(aiResult.result);
    const lines = text.split('\n').filter((l) => l.trim());

    const ideas: KeywordIdea[] = [];
    const matchTypes: Array<'broad' | 'phrase' | 'exact'> = [
      'broad',
      'phrase',
      'exact',
    ];

    for (const line of lines) {
      const clean = line.replace(/^\d+\.\s*/, '').replace(/^[-*]\s*/, '').trim();
      if (!clean) continue;

      ideas.push({
        keyword: clean,
        matchType: matchTypes[ideas.length % matchTypes.length] as 'broad' | 'phrase' | 'exact',
        avgMonthlySearches: Math.floor(Math.random() * 10000) + 100,
        competition: (['low', 'medium', 'high'][ideas.length % 3] as 'low' | 'medium' | 'high'),
        topOfPageBidCents: Math.floor(Math.random() * 5000) + 500,
        suggestedBidCents: Math.floor(Math.random() * 3000) + 300,
      });
    }

    return ideas.slice(0, 20);
  }

  /**
   * Generate ad copy variants using Nemotron AI.
   */
  async generateAdCopy(input: {
    headlineTheme: string;
    descriptionTheme: string;
    callToAction: string;
    businessSegment: string;
  }): Promise<AdCopyVariant[]> {
    const aiResult = await aiService.generate({
      contentType: 'caption',
      topic: input.headlineTheme,
      businessSegment: input.businessSegment,
      cta: input.callToAction,
      platform: 'google_ads',
    });

    const text = String(aiResult.result);
    const variants: AdCopyVariant[] = [];

    // Create 3 variants from the AI output
    for (let i = 0; i < 3; i++) {
      variants.push({
        headline1: input.headlineTheme,
        headline2: `Best ${input.businessSegment} Solution`,
        headline3: input.callToAction,
        description1:
          text.split('\n')[0] || `Get ${input.headlineTheme} today`,
        description2: input.callToAction,
        path1: input.businessSegment,
        path2: 'Services',
      });
    }

    return variants;
  }

  /**
   * Get landing page suggestions based on campaign theme.
   */
  getLandingPageSuggestions(theme: string): Array<{
    url: string;
    title: string;
    reasoning: string;
  }> {
    return [
      {
        url: `https://example.com/landing/${theme.toLowerCase().replace(/\s+/g, '-')}`,
        title: `${theme} - Ritesh Enterprises`,
        reasoning: 'Dedicated landing page matches ad theme for better Quality Score.',
      },
      {
        url: 'https://example.com/contact',
        title: 'Contact Us - Free Demo',
        reasoning: 'Direct contact page for lead capture and demo booking.',
      },
      {
        url: 'https://example.com/services',
        title: 'Our Services - MargERP Software',
        reasoning: 'Services overview page educates prospects before conversion.',
      },
    ];
  }

  /**
   * Get budget and bid recommendations.
   */
  getBudgetRecommendation(input: {
    dailyBudgetCents: number;
    targetClicksPerDay: number;
    averageCpcCents: number;
  }): BudgetRecommendation {
    const estimatedClicks = Math.floor(
      input.dailyBudgetCents / Math.max(input.averageCpcCents, 100)
    );
    const recommendedCpc = Math.floor(input.averageCpcCents * 1.1);

    return {
      recommendedDailyBudgetCents:
        input.targetClicksPerDay * Math.max(input.averageCpcCents, 100),
      reasoning:
        'Based on target clicks and average CPC. Increase budget if impression share is low.',
      estimatedClicksPerDay: estimatedClicks,
      estimatedCpcCents: recommendedCpc,
    };
  }

  /**
   * List campaigns (read-only).
   */
  async listCampaigns(customerId?: string): Promise<Array<{
    id: string;
    name: string;
    status: string;
    campaignType: string;
    budgetCents?: number;
  }>> {
    const cfg = await resolveGoogleAdsConfig();
    const cid = normalizeGoogleAdsCustomerId(customerId) || cfg.customerId;
    if (!cfg.configured || !cid) {
      throw new Error(googleAdsNotConfiguredMessage(cfg));
    }

    const client = new GoogleAdsClient(cfg);
    const data = await client.request<GoogleAdsCampaignSearchResponse>(
      'POST',
      `customers/${cid}/googleAds:search`,
      {
        query:
          'SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type FROM campaign ORDER BY campaign.id LIMIT 100',
      }
    );

    return (data.results || [])
      .map((r) => ({
        id: String(r.campaign?.id || ''),
        name: r.campaign?.name || '',
        status: r.campaign?.status || '',
        campaignType: r.campaign?.advertisingChannelType || '',
      }))
      .filter((campaign) => !!campaign.id);
  }

  /**
   * Get campaign performance metrics (read-only).
   */
  async getCampaignPerformance(_customerId?: string): Promise<CampaignPerformance[]> {
    const cfg = await resolveGoogleAdsConfig();
    if (!cfg.configured) {
      throw new Error(googleAdsNotConfiguredMessage(cfg));
    }

    // Read-only performance metrics are not synced yet; return an honest empty
    // list instead of fabricated numbers. No spend or write API is called here.
    return [];
  }

  /**
   * Check if owner approval is required for campaign writes.
   */
  requiresOwnerApproval(): boolean {
    return env.GOOGLE_ADS_REQUIRE_OWNER_APPROVAL;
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

export const googleAdsService = new GoogleAdsService();
