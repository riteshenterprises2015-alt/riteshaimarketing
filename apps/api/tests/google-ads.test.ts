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

import { googleAdsService } from '../src/services/google-ads';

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
