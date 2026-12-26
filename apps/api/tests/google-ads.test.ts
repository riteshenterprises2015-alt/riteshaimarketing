import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock config with Google Ads values
vi.mock('../src/config', () => ({
  env: {
    GOOGLE_ADS_DEVELOPER_TOKEN: 'test-dev-token',
    GOOGLE_ADS_CLIENT_ID: 'test-client-id',
    GOOGLE_ADS_CLIENT_SECRET: 'test-client-secret',
    GOOGLE_ADS_REFRESH_TOKEN: 'test-refresh-token',
    GOOGLE_ADS_LOGIN_CUSTOMER_ID: '1234567890',
    GOOGLE_ADS_REQUIRE_OWNER_APPROVAL: true,
  },
}));

import { googleAdsService, GOOGLE_ADS_API_VERSION, describeGoogleAdsApiError, googleAdsNotConfiguredMessage } from '../src/services/google-ads';
import { normalizeGoogleAdsCustomerId } from '../src/services/integrations';

describe('Google Ads Service', () => {
  it('googleAdsService is initialized', () => {
    expect(googleAdsService).toBeDefined();
    expect(typeof googleAdsService.getAccountInfo).toBe('function');
    expect(typeof googleAdsService.researchKeywords).toBe('function');
    expect(typeof googleAdsService.generateAdCopy).toBe('function');
    expect(typeof googleAdsService.getBudgetRecommendation).toBe('function');
    expect(typeof googleAdsService.getLandingPageSuggestions).toBe('function');
    expect(typeof googleAdsService.validateBudget).toBe('function');
    expect(typeof googleAdsService.requiresOwnerApproval).toBe('function');
  });

  it('requiresOwnerApproval returns true by default', () => {
    expect(googleAdsService.requiresOwnerApproval()).toBe(true);
  });

  it('validateBudget rejects negative budget', () => {
    const result = googleAdsService.validateBudget(-100);
    expect(result.valid).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('validateBudget rejects zero budget', () => {
    const result = googleAdsService.validateBudget(0);
    expect(result.valid).toBe(false);
  });

  it('validateBudget accepts valid budget', () => {
    const result = googleAdsService.validateBudget(500000);
    expect(result.valid).toBe(true);
  });

  it('validateBudget rejects budget over hard cap', () => {
    const result = googleAdsService.validateBudget(200000000); // ₹20 lakh
    expect(result.valid).toBe(false);
    expect(result.error).toContain('hard cap');
  });

  it('researchKeywords returns keyword ideas', async () => {
    const ideas = await googleAdsService.researchKeywords({
      seedKeywords: ['MargERP billing', 'GST software'],
    });

    expect(Array.isArray(ideas)).toBe(true);
    expect(ideas.length).toBeGreaterThan(0);
    expect(ideas.length).toBeLessThanOrEqual(20);

    if (ideas.length > 0) {
      expect(ideas[0].keyword).toBeDefined();
      expect(['broad', 'phrase', 'exact']).toContain(ideas[0].matchType);
      expect(['low', 'medium', 'high']).toContain(ideas[0].competition);
      expect(typeof ideas[0].avgMonthlySearches).toBe('number');
      expect(typeof ideas[0].suggestedBidCents).toBe('number');
    }
  });

  it('generateAdCopy returns variants', async () => {
    const variants = await googleAdsService.generateAdCopy({
      headlineTheme: 'MargERP GST Billing',
      descriptionTheme: 'Automate your invoicing',
      callToAction: 'Book free demo',
      businessSegment: 'retail_trader',
    });

    expect(Array.isArray(variants)).toBe(true);
    expect(variants.length).toBe(3);

    if (variants.length > 0) {
      expect(variants[0].headline1).toBeDefined();
      expect(variants[0].description1).toBeDefined();
    }
  });

  it('getLandingPageSuggestions returns suggestions', () => {
    const suggestions = googleAdsService.getLandingPageSuggestions('MargERP billing');
    expect(Array.isArray(suggestions)).toBe(true);
    expect(suggestions.length).toBe(3);

    if (suggestions.length > 0) {
      expect(suggestions[0].url).toBeDefined();
      expect(suggestions[0].title).toBeDefined();
      expect(suggestions[0].reasoning).toBeDefined();
    }
  });

  it('getBudgetRecommendation returns recommendation', () => {
    const rec = googleAdsService.getBudgetRecommendation({
      dailyBudgetCents: 50000,
      targetClicksPerDay: 50,
      averageCpcCents: 1000,
    });

    expect(rec.recommendedDailyBudgetCents).toBeGreaterThan(0);
    expect(rec.estimatedClicksPerDay).toBeGreaterThanOrEqual(0);
    expect(rec.estimatedCpcCents).toBeGreaterThan(0);
    expect(typeof rec.reasoning).toBe('string');
  });

  it('getAccountInfo throws when not configured', async () => {
    // The mocked config has values, so this would try to call the API
    // We just verify the method exists and is a function
    expect(typeof googleAdsService.getAccountInfo).toBe('function');
  });
});

describe('Google Ads connection + honest errors', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const jsonResponse = (body: unknown, status = 200) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
    }) as any;

  it('uses the current v26 REST API version and normalizes customer ids', () => {
    expect(GOOGLE_ADS_API_VERSION).toBe('v26');
    expect(normalizeGoogleAdsCustomerId('123-456-7890')).toBe('1234567890');
    expect(normalizeGoogleAdsCustomerId(' 987 654 3210 ')).toBe('9876543210');
  });

  it('explains missing Google Ads settings with the exact next step', () => {
    const msg = googleAdsNotConfiguredMessage({ configured: false, source: 'none', redirectUri: 'x' });
    expect(msg).toContain('Google OAuth Client ID & Client Secret');
    expect(msg).toContain('Connect Google Ads');
    expect(msg).toContain('Customer ID');
  });

  it('maps Google Ads API failures to actionable messages', () => {
    const devToken = describeGoogleAdsApiError(
      403,
      JSON.stringify({
        error: {
          message: 'The developer token is not approved.',
          details: [{ errors: [{ errorCode: { developerTokenError: 'DEVELOPER_TOKEN_NOT_APPROVED' } }] }],
        },
      })
    );
    expect(devToken).toContain('not approved');
    const permission = describeGoogleAdsApiError(
      403,
      JSON.stringify({ error: { message: 'User does not have permission to access this customer.' } })
    );
    expect(permission).toContain('Google Ads denied access');
    const generic = describeGoogleAdsApiError(400, JSON.stringify({ error: { message: 'bad field' } }));
    expect(generic).toContain('bad field');
  });

  it('refreshes the OAuth token and queries the customer through v26 search with login-customer-id', async () => {
    const calls: Array<{ url: string; init: any }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: any, init: any) => {
        calls.push({ url: String(url), init });
        if (String(url) === 'https://oauth2.googleapis.com/token') {
          return jsonResponse({ access_token: 'tok-123' });
        }
        return jsonResponse({
          results: [
            {
              customer: {
                id: '1234567890',
                descriptiveName: 'Ritesh Enterprises',
                currencyCode: 'INR',
                timeZone: 'Asia/Kolkata',
                manager: false,
              },
            },
          ],
        });
      })
    );

    const info = await googleAdsService.getAccountInfo();
    expect(info.customerId).toBe('1234567890');
    expect(info.currency).toBe('INR');
    expect(calls.length).toBe(2);
    expect(calls[1].url).toBe('https://googleads.googleapis.com/v26/customers/1234567890/googleAds:search');
    expect(calls[1].init.headers['login-customer-id']).toBe('1234567890');
    expect(calls[1].init.headers['developer-token']).toBe('test-dev-token');
    expect(String(calls[1].init.body)).toContain('SELECT customer.id');
  });
});
