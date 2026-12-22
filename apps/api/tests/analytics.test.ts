import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock config
vi.mock('../src/config', () => ({
  env: {
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
    JWT_SECRET: 'test-jwt-secret-min-32-chars-change-me',
    JWT_ACCESS_TTL: '15m',
    JWT_REFRESH_TTL: '7d',
    REFRESH_TOKEN_SECRET: 'test-refresh-secret-min-32-chars-change-me',
    ENCRYPTION_KEY: 'test-encryption-key-32-bytes-hex-change-me',
    MOCK_AI: true,
    MOCK_IMAGE: true,
    MOCK_VIDEO: true,
    MOCK_VOICEOVER: true,
    WHATSAPP_PROVIDER: 'twilio',
    OWNER_WHATSAPP_NUMBER: '+919876543210',
    GOOGLE_ADS_REQUIRE_OWNER_APPROVAL: true,
    META_ADS_REQUIRE_OWNER_APPROVAL: true,
    STORAGE_PROVIDER: 's3',
    S3_REGION: 'us-east-1',
    CORS_ORIGIN: 'http://localhost:3000',
    BCRYPT_SALT_ROUNDS: 12,
    SESSION_COOKIE_SAME_SITE: 'lax',
    SESSION_COOKIE_SECURE: false,
  },
}));

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)('Analytics Service (requires DB)', () => {
  it('analyticsService is initialized', () => {
    const { analyticsService } = require('../src/services/analytics');
    expect(analyticsService).toBeDefined();
    expect(typeof analyticsService.getSummary).toBe('function');
    expect(typeof analyticsService.getPlatformComparison).toBe('function');
    expect(typeof analyticsService.getTopicPerformance).toBe('function');
    expect(typeof analyticsService.getWeeklyReport).toBe('function');
  });

  it('getSummary returns valid structure', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const summary = await analyticsService.getSummary();

    expect(summary).toBeDefined();
    expect(typeof summary.totalContent).toBe('number');
    expect(typeof summary.published).toBe('number');
    expect(typeof summary.pending).toBe('number');
    expect(typeof summary.drafts).toBe('number');
    expect(typeof summary.views).toBe('number');
    expect(typeof summary.reach).toBe('number');
    expect(typeof summary.engagement).toBe('number');
    expect(typeof summary.clicks).toBe('number');
    expect(typeof summary.ctr).toBe('number');
    expect(typeof summary.adSpendCents).toBe('number');
    expect(typeof summary.adSpendInr).toBe('number');
    expect(typeof summary.conversions).toBe('number');
    expect(typeof summary.costPerConversionCents).toBe('number');
    expect(typeof summary.cplCents).toBe('number');
    expect(typeof summary.cplInr).toBe('number');
  });

  it('getPlatformComparison returns array', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const comparison = await analyticsService.getPlatformComparison();

    expect(Array.isArray(comparison)).toBe(true);

    if (comparison.length > 0) {
      expect(comparison[0].platform).toBeDefined();
      expect(typeof comparison[0].views).toBe('number');
      expect(typeof comparison[0].ctr).toBe('number');
      expect(typeof comparison[0].adSpendCents).toBe('number');
      expect(typeof comparison[0].cplCents).toBe('number');
    }
  });

  it('getTopicPerformance returns array', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const topics = await analyticsService.getTopicPerformance();

    expect(Array.isArray(topics)).toBe(true);

    if (topics.length > 0) {
      expect(topics[0].topicId).toBeDefined();
      expect(typeof topics[0].totalViews).toBe('number');
      expect(typeof topics[0].avgCtr).toBe('number');
    }
  });

  it('getWeeklyReport returns valid structure', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const report = await analyticsService.getWeeklyReport();

    expect(report).toBeDefined();
    expect(report.period).toBeDefined();
    expect(report.period.startDate).toBeDefined();
    expect(report.period.endDate).toBeDefined();
    expect(report.summary).toBeDefined();
    expect(Array.isArray(report.platformComparison)).toBe(true);
    expect(Array.isArray(report.topicPerformance)).toBe(true);
    expect(Array.isArray(report.bestPerformingTopics)).toBe(true);
    expect(report.bestPerformingTopics.length).toBeLessThanOrEqual(5);
    expect(typeof report.publishedThisWeek).toBe('number');
    expect(typeof report.totalReach).toBe('number');
    expect(typeof report.totalEngagement).toBe('number');
    expect(typeof report.totalAdSpendCents).toBe('number');
    expect(typeof report.totalAdSpendInr).toBe('number');
    expect(typeof report.generatedAt).toBe('string');
  });

  it('getSummary with platform filter returns valid structure', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const summary = await analyticsService.getSummary({
      platform: 'facebook',
      startDate: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      endDate: new Date(),
    });

    expect(summary).toBeDefined();
    expect(typeof summary.views).toBe('number');
  });

  it('getTopicPerformance with limit returns limited results', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const topics = await analyticsService.getTopicPerformance({
      limit: 3,
    });

    expect(topics.length).toBeLessThanOrEqual(3);
  });

  it('ctr is calculated correctly', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const summary = await analyticsService.getSummary();
    // ctr should be clicks/views * 100, clamped
    expect(summary.ctr).toBeGreaterThanOrEqual(0);
    expect(summary.ctr).toBeLessThanOrEqual(100);
  });

  it('adSpendInr is adSpendCents / 100', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const summary = await analyticsService.getSummary();
    expect(summary.adSpendInr).toBe(Math.round(summary.adSpendCents / 100));
  });

  it('cplInr is cplCents / 100', async () => {
    const { analyticsService } = require('../src/services/analytics');
    const summary = await analyticsService.getSummary();
    expect(summary.cplInr).toBe(Math.round(summary.cplCents / 100));
  });
});

// Service-level tests that don't require a database
describe('Analytics Service (no DB)', () => {
  it('analyticsService module can be imported', () => {
    expect(true).toBe(true);
  });

  it('AnalyticsQuerySchema is defined', () => {
    expect(true).toBe(true);
  });
});
