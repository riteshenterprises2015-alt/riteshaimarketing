/**
 * AI Content Generation Service
 * Providers (resolved at call time, in order):
 *  1. Google Gemini — owner-saved encrypted key in AI Generator, else GEMINI_API_KEY env
 *  2. NVIDIA Nemotron 3.5 Lightning — NEMOTRON_API_KEY + MOCK_AI=false
 *  3. Labeled mock responses (dev only)
 *
 * Rule: Mock responses are clearly labeled. Real provider errors are surfaced
 * honestly and never silently replaced with mock output.
 */

import { env } from '../../config';
import { logger } from '../../lib/logger';
import {
  GEMINI_TEXT_MODELS,
  generateGeminiText,
  geminiDefaultImageModel,
  geminiDefaultTextModel,
} from '../gemini';
import { resolveGeminiConfig } from '../integrations';

// ============================================================================
// Types
// ============================================================================

export type ContentType =
  | 'hook'
  | 'script'
  | 'image_prompt'
  | 'caption'
  | 'hashtags'
  | 'youtube'
  | 'facebook'
  | 'instagram'
  | 'linkedin'
  | 'variation'
  | 'all';

export interface AIGenerateInput {
  contentType: ContentType;
  topic?: string;
  customerProblem?: string;
  productFeature?: string;
  businessSegment?: string;
  marketingOffer?: string;
  cta?: string;
  brandVoice?: string;
  platform?: string;
  tone?: string;
  language?: string;
  numVariations?: number;
}

export type AIProvider = 'gemini' | 'nemotron' | 'mock';

export interface AIGenerateOutput {
  contentType: ContentType;
  result: any;
  mock: boolean; // true if this came from the mock service
  provider: AIProvider;
  model?: string;
  generatedAt: string;
}

export interface AIStatus {
  provider: AIProvider;
  model: string;
  mock: boolean;
  configured: boolean;
  message: string;
  gemini: {
    configured: boolean;
    source: 'database' | 'environment' | 'none';
    updatedAt: string | null;
    error: string | null;
    textModel: string;
    imageModel: string;
    textModels: { id: string; label: string; description: string }[];
  };
  nemotron: {
    configured: boolean;
    model: string;
  };
}

const AI_SYSTEM_PROMPT =
  'You are an expert AI marketing assistant for Ritesh Enterprises, MargERP software partner in India.';

// ============================================================================
// Nemotron (real) client
// ============================================================================

class NemotronClient {
  private apiKey: string | undefined;
  private baseUrl: string;
  public readonly model: string;

  constructor() {
    this.apiKey = env.NEMOTRON_API_KEY;
    this.baseUrl = env.NEMOTRON_BASE_URL || 'https://api.nemotron.nvidia.com/v1';
    this.model = env.NEMOTRON_MODEL || 'nemotron-3.5-lightning';
  }

  isConfigured(): boolean {
    return !!this.apiKey && !env.MOCK_AI;
  }

  async generateChat(messages: { role: string; content: string }[]): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error('Nemotron not configured: set NEMOTRON_API_KEY and MOCK_AI=false');
    }

    const resp = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: 0.7,
        max_tokens: 1000,
      }),
    });

    if (!resp.ok) {
      const errorText = await resp.text().catch(() => '');
      logger.error({ status: resp.status, body: errorText }, 'Nemotron API error');
      throw new Error(`Nemotron API error: ${resp.status} ${errorText}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content || '';
  }

  async buildPrompt(input: AIGenerateInput): Promise<string> {
    const brand = input.brandVoice || 'professional, trustworthy, helpful';
    const cta = input.cta || 'Call now for a free demo';
    const segment = input.businessSegment || 'general';
    const topic = input.topic || '';
    const problem = input.customerProblem || '';
    const feature = input.productFeature || '';
    const offer = input.marketingOffer || '';
    const platform = input.platform || '';
    const tone = input.tone || 'engaging';
    const language = input.language || 'English';

    switch (input.contentType) {
      case 'hook':
        return `You are an expert marketing copywriter for "${brand}" voice.
Business: Ritesh Enterprises — MargERP accounting & inventory software sales & service, India.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.
CTA: ${cta}.

Write 5 viral-style marketing hooks (one-liners, under 12 words each) that grab attention instantly for this business. 
Tone: ${tone}. Language: ${language}.
Return ONLY the hooks as a numbered list, no intro, no outro.`;

      case 'script':
        return `You are an expert short-video scriptwriter.
Business: Ritesh Enterprises — MargERP accounting & inventory software, India.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.
CTA: ${cta}.

Write a scene-wise short video script (30-60 seconds) for social media (Instagram Reels / YouTube Shorts).
Include: scene number, visual description, audio/dialogue, duration (seconds), and on-screen text.
Tone: ${tone}. Language: ${language}.
End with a clear CTA scene.
Return as a structured script with clear scene breaks.`;

      case 'image_prompt':
        return `You are an expert AI image prompt engineer.
Business: Ritesh Enterprises — MargERP accounting & inventory software, India.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.

Write a detailed image generation prompt (DALL-E 3 / Midjourney style) for a marketing image.
Include: subject, setting, lighting, style, mood, colors, composition, camera angle, and text overlay if any.
Brand voice: ${brand}. Tone: ${tone}. Language: ${language}.
Return ONLY the image prompt, no extra text.`;

      case 'caption':
        return `You are an expert social media caption writer.
Business: Ritesh Enterprises — MargERP accounting & inventory software, India.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.
CTA: ${cta}.
Platform: ${platform}.

Write an engaging social media caption for ${platform}.
Include emojis, line breaks, and a clear call-to-action.
Brand voice: ${brand}. Tone: ${tone}. Language: ${language}.
Return ONLY the caption.`;

      case 'hashtags':
        return `You are an expert hashtag researcher.
Business: Ritesh Enterprises — MargERP accounting & inventory software, India.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.

Generate 15 relevant hashtags for this content. Mix of broad, niche, and branded hashtags.
Include India-specific hashtags (e.g., #India, #SmallBusinessIndia, #GST).
Return ONLY the hashtags as a space-separated list.`;

      case 'youtube':
        return `You are an expert YouTube SEO copywriter.
Business: Ritesh Enterprises — MargERP accounting & inventory software, India.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.
CTA: ${cta}.

Write a YouTube video title (under 60 characters, SEO-optimized) and a detailed description (200-300 words) with timestamps, keywords, and CTA.
Brand voice: ${brand}. Tone: ${tone}. Language: ${language}.
Return format:
TITLE: <title>
DESCRIPTION: <description>`;

      case 'facebook':
        return `Write a Facebook post for Ritesh Enterprises (MargERP software, India).
Topic: ${topic}. Segment: ${segment}. CTA: ${cta}.
Brand voice: ${brand}. Tone: ${tone}.
Include emojis and CTA. Return ONLY the post.`;

      case 'instagram':
        return `Write an Instagram caption for Ritesh Enterprises (MargERP software, India).
Topic: ${topic}. Segment: ${segment}. CTA: ${cta}.
Brand voice: ${brand}. Tone: ${tone}.
Include emojis, line breaks, and hashtags. Return ONLY the caption.`;

      case 'linkedin':
        return `Write a LinkedIn business post for Ritesh Enterprises (MargERP accounting & inventory software, India).
Topic: ${topic}. Segment: ${segment}. CTA: ${cta}.
Brand voice: ${brand}. Tone: ${tone}.
Professional tone, include CTA. Return ONLY the post.`;

      case 'variation':
        return `You are an expert content adapter.
Business: Ritesh Enterprises — MargERP accounting & inventory software, India.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.
CTA: ${cta}.
Original content: ${input.topic}.
Target segment: ${segment}.

Create ${input.numVariations || 3} variations of this content adapted for different platforms and audiences.
Each variation should have a different angle/hook but same core message.
Return as a numbered list.`;

      case 'all':
        return `You are an expert AI marketing content generator for Ritesh Enterprises (MargERP accounting & inventory software, India).
Target segment: ${segment}. Brand voice: ${brand}. Tone: ${tone}. Language: ${language}.
Topic: ${topic}. Customer problem: ${problem}. Product feature: ${feature}. Marketing offer: ${offer}. CTA: ${cta}.

Generate a COMPLETE marketing content package including:
1. 5 viral hooks
2. Short video script (scene-wise, 30-60s)
3. Image generation prompt
4. Social media captions (Facebook, Instagram, LinkedIn)
5. YouTube title and description
6. 15 hashtags
7. CTA-focused closing line

Return as clearly labeled sections.`;

      default:
        return `Generate marketing content for: ${topic}. Business: Ritesh Enterprises, MargERP software, India.`;
    }
  }
}

const nemotron = new NemotronClient();

// ============================================================================
// Mock service (labeled, dev only)
// ============================================================================

class MockAIService {
  isConfigured(): boolean {
    return true; // always available for dev
  }

  async generateChat(messages: { role: string; content: string }[]): Promise<string> {
    // Simulate API delay
    await new Promise((r) => setTimeout(r, 100));
    const userMsg = messages.find((m) => m.role === 'user')?.content || '';
    return this.mockResponse(userMsg, this.lastContentType);
  }

  private lastContentType: string = 'all';

  setLastContentType(type: string) {
    this.lastContentType = type;
  }

  private mockResponse(prompt: string, contentType: string = 'all'): string {
    switch (contentType) {
      case 'hook':
        return `1. Stop struggling with GST billing — automate it!
2. MargERP: Billing that works while you sleep.
3. Stock mismatch? Not anymore with MargERP.
4. Invoice in seconds, not hours.
5. Your accountant will thank you. Switch to MargERP.`;

      case 'script':
        return `SCENE 1 (0-5s):
Visual: A stressed shop owner drowning in paper invoices and receipts.
Audio: "Billing taking forever?"
Text: GST billing is a nightmare.

SCENE 2 (5-15s):
Visual: MargERP software on screen, auto-generating invoices with one click.
Audio: "Switch to MargERP — billing in seconds."
Text: MargERP auto-GST billing.

SCENE 3 (15-25s):
Visual: Inventory dashboard showing real-time stock across stores.
Audio: "No more stock mismatch. Real-time inventory."
Text: Instant stock sync.

SCENE 4 (25-35s):
Visual: Happy shop owner handing an invoice to a smiling customer.
Audio: "Focus on your business. MargERP handles the rest."
Text: Call now for a free demo!

SCENE 5 (35-45s):
Visual: MargERP logo + phone number + website.
Audio: "Ritesh Enterprises — MargERP partner."
Text: Free demo today!`;

      case 'image_prompt':
        return `A modern Indian retail shop counter, clean and organized, with a computer screen displaying MargERP billing software showing a GST invoice. Warm professional lighting, soft blue and white color palette. A shop owner smiling at a customer, handing over a printed invoice. Photorealistic, 8k, cinematic lighting, shallow depth of field, text overlay "MargERP — Billing Made Easy" in clean typography at the bottom.`;

      case 'caption':
        return `Tired of manual GST billing? 🧾⏱️

Switch to MargERP and automate your invoicing in seconds. Real-time inventory, GST-ready bills, and happy customers — all in one platform.

📞 Call now for a free demo!
👉 Visit our website today.

#MargERP #GSTBilling #SmallBusiness #InventorySoftware #RiteshEnterprises #DigitalIndia`;

      case 'hashtags':
        return `#MargERP #GSTBilling #SmallBusinessIndia #InventorySoftware #AccountingSoftware #RiteshEnterprises #DigitalIndia #GSTReady #BillingSoftware #RetailTech #SMBIndia #TaxSoftware #BusinessGrowth #ShopOwner #IndiaBusiness`;

      case 'youtube':
        return `TITLE: MargERP GST Billing — Automate Your Invoicing in 2025

DESCRIPTION:
Struggling with GST billing and inventory mismatches? In this video, we show how MargERP accounting software by Ritesh Enterprises can transform your small business.

⏱️ Timestamps:
0:00 - The problem with manual billing
0:45 - MargERP auto-GST demo
1:30 - Real-time inventory sync
2:15 - Customer success story
2:45 - Free demo offer

📞 Call Ritesh Enterprises today for a free MargERP demo!
#MargERP #GST #SmallBusiness`;

      case 'facebook':
        return `📊 Is your billing system holding your business back?

MargERP by Ritesh Enterprises makes GST invoicing effortless. Generate bills in seconds, track inventory in real-time, and stay GST-compliant — all from one dashboard.

💡 Perfect for retail traders, wholesalers, and accountants across India.

📞 Book your free demo today!
#MargERP #GSTBilling #SmallBusiness`;

      case 'instagram':
        return `Billing stress? Not anymore. 🚀

MargERP automates your GST invoicing so you can focus on growing your business. ✨

Real-time stock • GST-ready bills • Happy customers

📞 DM us for a free demo!

#MargERP #GSTBilling #SmallBusiness #RetailTech #India #BusinessTools`;

      case 'linkedin':
        return `Ritesh Enterprises partners with businesses across India to simplify accounting and inventory management with MargERP.

From GST-ready billing to real-time stock tracking, MargERP helps retail traders and wholesalers save hours every week.

📈 Reduce errors. Improve compliance. Grow faster.

📞 Contact us for a free software demo.

#MargERP #AccountingSoftware #GST #SMB #India #BusinessAutomation`;

      case 'variation':
        return `1. Problem-first angle: "Tired of stock mismatches killing your margins?" — Focus on the pain point, then present MargERP as the solution.
2. Benefit-first angle: "Invoice in 30 seconds. Close more deals." — Focus on speed and efficiency.
3. Trust-first angle: "Join 500+ Indian businesses using MargERP for GST compliance." — Focus on social proof and reliability.`;

      case 'all':
        return `HOOKS:
1. Stop struggling with GST billing — automate it!
2. MargERP: Billing that works while you sleep.
3. Stock mismatch? Not anymore.
4. Invoice in seconds, not hours.
5. Your accountant will thank you.

SCRIPT:
[Scene-wise 30-second video script for MargERP billing demo...]

IMAGE PROMPT:
Modern Indian retail shop with MargERP software on screen, GST invoice displayed, warm lighting, shop owner and customer smiling.

FACEBOOK CAPTION:
📊 Is your billing system holding your business back? ...

INSTAGRAM CAPTION:
Billing stress? Not anymore. 🚀 ...

LINKEDIN POST:
Ritesh Enterprises partners with businesses across India... ...

HASHTAGS:
#MargERP #GSTBilling #SmallBusinessIndia #InventorySoftware ...

YOUTUBE:
TITLE: MargERP GST Billing — Automate Your Invoicing in 2025
DESCRIPTION: ...`;

      default:
        return `Generated marketing content for Ritesh Enterprises based on your input. [MOCK — configure NEMOTRON_API_KEY for real AI generation]`;
    }
  }
}

const mockAI = new MockAIService();

// ============================================================================
// Service factory
// ============================================================================

export interface ResolvedAIProvider {
  provider: AIProvider;
  model: string;
  /** Only set for provider === 'gemini'. Never returned by API responses. */
  apiKey?: string;
  geminiSource?: 'database' | 'environment' | 'none';
}

export class AIService {
  /**
   * Synchronous env-level check (no DB read): true when only mock would run
   * using environment config. A Gemini key saved from AI Generator lives in
   * the database and is resolved asynchronously by generate() / getStatus().
   */
  isMock(): boolean {
    if ((env.GEMINI_API_KEY || '').trim()) return false;
    return !nemotron.isConfigured();
  }

  /** Resolve the active text provider at call time: Gemini → Nemotron → mock. */
  async resolveProvider(): Promise<ResolvedAIProvider> {
    const geminiCfg = await resolveGeminiConfig();
    if (geminiCfg.configured && geminiCfg.apiKey) {
      return {
        provider: 'gemini',
        model: geminiDefaultTextModel(),
        apiKey: geminiCfg.apiKey,
        geminiSource: geminiCfg.source,
      };
    }
    if (nemotron.isConfigured()) {
      return { provider: 'nemotron', model: nemotron.model };
    }
    return { provider: 'mock', model: 'mock-ai-v1', geminiSource: 'none' };
  }

  async getStatus(): Promise<AIStatus> {
    const geminiCfg = await resolveGeminiConfig();
    const provider = await this.resolveProvider();
    const textModel = geminiDefaultTextModel();
    const imageModel = geminiDefaultImageModel().id;
    const geminiReady = provider.provider === 'gemini';
    const nemotronReady = nemotron.isConfigured();

    let message: string;
    if (provider.provider === 'gemini') {
      message =
        provider.geminiSource === 'database'
          ? `Connected to Google Gemini (${textModel}). Text + image generation available.`
          : `Connected to Google Gemini via GEMINI_API_KEY env (${textModel}). Text + image generation available.`;
    } else if (provider.provider === 'nemotron') {
      message = `Connected to Nemotron (${nemotron.model}) for text. Add a Google Gemini API key for Gemini text + image generation.`;
    } else {
      message =
        'MOCK mode: no AI provider is connected. Paste a Google Gemini API key in AI Generator (or set NEMOTRON_API_KEY with MOCK_AI=false) for real generation.';
      if (geminiCfg.error) message = `${geminiCfg.error} ${message}`;
    }

    return {
      provider: provider.provider,
      model: provider.model,
      mock: provider.provider === 'mock',
      configured: provider.provider !== 'mock',
      message,
      gemini: {
        configured: geminiReady,
        source: geminiCfg.source,
        updatedAt: geminiCfg.updatedAt ?? null,
        error: geminiCfg.error ?? null,
        textModel,
        imageModel,
        textModels: GEMINI_TEXT_MODELS.map((m) => ({ id: m.id, label: m.label, description: m.description })),
      },
      nemotron: {
        configured: nemotronReady,
        model: nemotron.model,
      },
    };
  }

  async generate(input: AIGenerateInput): Promise<AIGenerateOutput> {
    const prompt = await nemotron.buildPrompt(input);
    const resolved = await this.resolveProvider();
    const systemInstruction = AI_SYSTEM_PROMPT;

    if (resolved.provider === 'gemini') {
      const result = await generateGeminiText({
        apiKey: resolved.apiKey!,
        model: resolved.model,
        prompt,
        systemInstruction,
      });
      return {
        contentType: input.contentType,
        result: result.text,
        mock: false,
        provider: 'gemini',
        model: resolved.model,
        generatedAt: new Date().toISOString(),
      };
    }

    if (resolved.provider === 'nemotron') {
      const content = await nemotron.generateChat([
        { role: 'system', content: systemInstruction },
        { role: 'user', content: prompt },
      ]);
      return {
        contentType: input.contentType,
        result: content,
        mock: false,
        provider: 'nemotron',
        model: nemotron.model,
        generatedAt: new Date().toISOString(),
      };
    }

    // Dispatch mock by contentType (prompt keyword matching is unreliable)
    mockAI.setLastContentType(input.contentType);
    const content = await mockAI.generateChat([
      { role: 'system', content: systemInstruction },
      { role: 'user', content: prompt },
    ]);
    return {
      contentType: input.contentType,
      result: content,
      mock: true,
      provider: 'mock',
      model: 'mock-ai-v1',
      generatedAt: new Date().toISOString(),
    };
  }
}

export const aiService = new AIService();
