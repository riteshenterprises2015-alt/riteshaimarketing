import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { dbMock, geminiMock } = vi.hoisted(() => {
  const dbMock: any = {
    integrationConfig: { findUnique: vi.fn() },
    businessProfile: { findFirst: vi.fn() },
  };
  const geminiMock = {
    generateGeminiText: vi.fn(),
  };
  return { dbMock, geminiMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/services/gemini', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/gemini')>();
  return {
    ...actual,
    generateGeminiText: geminiMock.generateGeminiText,
  };
});

import { env } from '../src/config';
import { aiService } from '../src/services/ai';
import { buildGeminiTextBody, GeminiApiError } from '../src/services/gemini';

const ENV_KEY = 'AIzaSyENV_CONTEXT_KEY_1234567890';
const SAVED_AT = new Date('2026-12-27T10:00:00.000Z');

const savedEnv: Record<string, any> = {};

function profileRow(overrides: Record<string, any> = {}) {
  return {
    id: 'bp-1',
    businessName: 'Shree Traders',
    businessType: 'FMCG distribution',
    businessCategory: 'FMCG distributor & wholesaler',
    location: '12 MG Road, Indore, MP',
    address: '12 MG Road, Indore, MP',
    mobile: '+91 98765 43210',
    email: 'sales@shreetraders.in',
    website: 'https://shreetraders.in',
    brandVoice: 'friendly, trustworthy',
    ctaText: 'Call now for dealership enquiry',
    ctaPhone: '+91 98765 43210',
    ctaWebsite: 'https://shreetraders.in/contact',
    logoUrl: 'https://api.example/api/settings/business-profile/assets/logo-1',
    profilePhotoUrl: 'https://api.example/api/settings/business-profile/assets/photo-1',
    about: 'Leading FMCG distributor in Indore since 2005.',
    businessSegments: ['fmcg', 'medical'],
    topics: ['GST billing', 'Expiry tracking'],
    faqs: [
      { question: 'Kya aap GST bill dete hain?', answer: 'Haan, GST invoice 2 second me ban jata hai.' },
    ],
    items: [
      {
        name: 'Shree Masala 500g',
        details: 'Premium masala pack',
        price: '₹120',
        photoUrl: 'https://cdn.example/masala.jpg',
      },
    ],
    photos: ['https://cdn.example/shop.jpg'],
    updatedAt: SAVED_AT,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of ['GEMINI_API_KEY', 'GEMINI_TEXT_MODEL', 'GEMINI_IMAGE_MODEL', 'MOCK_AI', 'NEMOTRON_API_KEY']) {
    savedEnv[k] = (env as any)[k];
  }
  (env as any).GEMINI_API_KEY = '';
  (env as any).GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';
  (env as any).GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-image';
  (env as any).MOCK_AI = true;
  dbMock.integrationConfig.findUnique.mockResolvedValue(null);
  dbMock.businessProfile.findFirst.mockResolvedValue(null);
});

afterEach(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    (env as any)[k] = v;
  }
});

describe('AI Generator simple prompt mode', () => {
  it('returns a clearly labeled mock placeholder without needing a saved profile', async () => {
    const out = await aiService.generate({
      prompt: 'Facebook post likho Diwali offer ke liye',
      documents: [{ name: 'notes.txt', mimeType: 'text/plain', text: '20% off on all items' }],
    });

    expect(out.mock).toBe(true);
    expect(out.provider).toBe('mock');
    expect(out.contentType).toBe('all');
    expect(out.result).toContain('[MOCK AI');
    expect(out.result).toContain('Ritesh Enterprises');
    expect(out.result).toContain('Facebook post likho Diwali offer ke liye');
  });

  it('uses the saved business profile name in the mock placeholder', async () => {
    dbMock.businessProfile.findFirst.mockResolvedValue(profileRow());

    const out = await aiService.generate({ prompt: 'Instagram caption likho' });

    expect(out.mock).toBe(true);
    expect(out.result).toContain('Shree Traders');
    expect(out.result).not.toContain('Ritesh Enterprises');
  });

  it('injects profile, items, FAQs, topics and documents into Gemini prompt and inline file parts', async () => {
    (env as any).GEMINI_API_KEY = ENV_KEY;
    (env as any).MOCK_AI = false;
    dbMock.businessProfile.findFirst.mockResolvedValue(profileRow());
    geminiMock.generateGeminiText.mockResolvedValue({
      text: 'Diwali offer post for Shree Traders',
      model: 'gemini-3.5-flash-lite',
    });

    const out = await aiService.generate({
      prompt: 'Is PDF ke basis par Facebook post likho',
      documents: [
        { name: 'offer.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQ=' },
        { name: 'notes.txt', mimeType: 'text/plain', text: 'Monsoon offer: 20% off on Shree Masala' },
      ],
    });

    expect(out).toMatchObject({
      mock: false,
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      result: 'Diwali offer post for Shree Traders',
    });

    expect(geminiMock.generateGeminiText).toHaveBeenCalledTimes(1);
    const arg = geminiMock.generateGeminiText.mock.calls[0][0];
    expect(arg.apiKey).toBe(ENV_KEY);
    expect(arg.model).toBe('gemini-3.5-flash-lite');
    expect(arg.systemInstruction).toContain('Shree Traders');
    expect(arg.systemInstruction).toContain('FMCG distributor & wholesaler');
    expect(arg.systemInstruction).toContain('FAQs');

    // Business profile knowledge
    expect(arg.prompt).toContain('Shree Traders');
    expect(arg.prompt).toContain('FMCG distributor & wholesaler');
    expect(arg.prompt).toContain('12 MG Road, Indore, MP');
    expect(arg.prompt).toContain('+91 98765 43210');
    expect(arg.prompt).toContain('sales@shreetraders.in');
    expect(arg.prompt).toContain('https://shreetraders.in');
    expect(arg.prompt).toContain('Shree Masala 500g');
    expect(arg.prompt).toContain('₹120');
    expect(arg.prompt).toContain('Kya aap GST bill dete hain?');
    expect(arg.prompt).toContain('Haan, GST invoice 2 second me ban jata hai.');
    expect(arg.prompt).toContain('GST billing');
    expect(arg.prompt).toContain('Expiry tracking');
    expect(arg.prompt).toContain('https://cdn.example/shop.jpg');
    expect(arg.prompt).toContain('https://api.example/api/settings/business-profile/assets/logo-1');

    // Owner request + attached documents
    expect(arg.prompt).toContain('Is PDF ke basis par Facebook post likho');
    expect(arg.prompt).toContain('offer.pdf');
    expect(arg.prompt).toContain('Monsoon offer: 20% off on Shree Masala');

    // PDF is sent inline to Gemini; text doc stays text-only.
    expect(arg.documents).toEqual([
      { name: 'offer.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQ=' },
    ]);

    // Provider key must never leak into the prompt.
    expect(arg.prompt).not.toContain(ENV_KEY);
    expect(JSON.stringify(out)).not.toContain(ENV_KEY);
  });

  it('uses the saved profile in legacy structured content-type mode instead of hardcoded MargERP text', async () => {
    (env as any).GEMINI_API_KEY = ENV_KEY;
    (env as any).MOCK_AI = false;
    dbMock.businessProfile.findFirst.mockResolvedValue(profileRow());
    geminiMock.generateGeminiText.mockResolvedValue({ text: 'Post', model: 'gemini-3.5-flash-lite' });

    await aiService.generate({
      contentType: 'facebook',
      topic: 'Diwali Dhamaka Offer',
      businessSegment: 'fmcg',
      cta: 'Visit the shop today',
    });

    const arg = geminiMock.generateGeminiText.mock.calls[0][0];
    expect(arg.systemInstruction).toContain('Shree Traders');
    expect(arg.prompt).toContain('Shree Traders');
    expect(arg.prompt).toContain('FMCG distributor & wholesaler');
    expect(arg.prompt).toContain('Diwali Dhamaka Offer');
    expect(arg.prompt).toContain('Visit the shop today');
    expect(arg.prompt).toContain('Kya aap GST bill dete hain?');
    expect(arg.prompt).not.toContain('MargERP');
    expect(arg.documents).toBeUndefined();
  });

  it('propagates Gemini errors instead of silently returning mock output', async () => {
    (env as any).GEMINI_API_KEY = ENV_KEY;
    (env as any).MOCK_AI = false;
    geminiMock.generateGeminiText.mockRejectedValue(
      new GeminiApiError('Gemini API key is invalid or not authorized.', 502, 'GEMINI_AUTH', 400)
    );

    await expect(aiService.generate({ prompt: 'Kuch likho' })).rejects.toThrow(/invalid or not authorized/i);
  });
});

describe('buildGeminiTextBody inline documents', () => {
  it('adds inlineData parts for supported documents and skips unsupported/empty ones', () => {
    const body = buildGeminiTextBody({
      prompt: 'Analyze these files',
      systemInstruction: 'Be helpful',
      documents: [
        { name: 'offer.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQ=' },
        { name: 'photo.jpg', mimeType: 'image/jpg', dataBase64: ' /9j/4AAQ ' },
        { name: 'notes.txt', mimeType: 'text/plain', dataBase64: 'aGVsbG8=' },
        { name: 'empty.png', mimeType: 'image/png', dataBase64: '   ' },
      ],
    });

    const parts = body.contents[0].parts;
    expect(parts).toHaveLength(3);
    expect(parts[0]).toEqual({ text: 'Analyze these files' });
    expect(parts[1]).toEqual({
      inlineData: { mimeType: 'application/pdf', data: 'JVBERi0xLjQ=' },
    });
    expect(parts[2]).toEqual({
      inlineData: { mimeType: 'image/jpeg', data: '/9j/4AAQ' },
    });
    expect(body.systemInstruction).toEqual({ parts: [{ text: 'Be helpful' }] });
  });
});
