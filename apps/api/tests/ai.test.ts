import { describe, it, expect } from 'vitest';
import { aiService } from '../src/services/ai';

describe('AI Content Generator', () => {
  it('aiService is initialized', () => {
    expect(aiService).toBeDefined();
    expect(typeof aiService.generate).toBe('function');
    expect(typeof aiService.isMock).toBe('function');
  });

  it('runs in mock mode when no Nemotron key', () => {
    // In dev .env, MOCK_AI=true, so isMock should be true
    expect(aiService.isMock()).toBe(true);
  });

  it('generates mock content for all content types', async () => {
    const types = [
      'hook', 'script', 'image_prompt', 'caption', 'hashtags',
      'youtube', 'facebook', 'instagram', 'linkedin', 'variation', 'all',
    ];

    for (const contentType of types) {
      const output = await aiService.generate({
        contentType,
        topic: 'MargERP GST billing',
        businessSegment: 'retail_trader',
        cta: 'Call now for a free demo',
      });

      expect(output.mock).toBe(true);
      expect(output.contentType).toBe(contentType);
      expect(output.result).toBeDefined();
      expect(output.result.length).toBeGreaterThan(0);
      expect(output.generatedAt).toBeDefined();
    }
  });

  it('generates a complete package with labeled sections', async () => {
    const output = await aiService.generate({
      contentType: 'all',
      topic: 'MargERP inventory management',
      customerProblem: 'Stock mismatch across stores',
      productFeature: 'Real-time stock sync',
      businessSegment: 'retail_trader',
      marketingOffer: '20% off AMC',
      cta: 'Book a free demo',
    });

    const text = String(output.result);
    expect(text).toContain('HOOKS');
    expect(text).toContain('SCRIPT');
    expect(text).toContain('IMAGE PROMPT');
    expect(text).toContain('HASHTAGS');
    expect(text.length).toBeGreaterThan(100);
  });
});
