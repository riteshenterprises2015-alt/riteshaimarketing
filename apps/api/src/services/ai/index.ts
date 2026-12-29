/**
 * AI Content Generation Service
 * Providers (resolved at call time, in order):
 *  1. Google Gemini — owner-saved encrypted key in Social → Setup & Keys, else GEMINI_API_KEY env
 *  2. NVIDIA Nemotron 3.5 Lightning — NEMOTRON_API_KEY + MOCK_AI=false
 *  3. Labeled mock responses (dev only)
 *
 * Every request is enriched with the owner-managed Business Profile knowledge
 * base (business info, contacts, items, segments, topics, FAQs, photos) and any
 * documents attached by the user (text is injected in the prompt; PDFs/images
 * are sent to Gemini as inline parts).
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
  isGeminiInlineDocumentMime,
  type GeminiInlineDocument,
} from '../gemini';
import { resolveGeminiConfig } from '../integrations';
import {
  buildBusinessKnowledgeText,
  buildBusinessSystemPrompt,
  getBusinessProfile,
  type BusinessProfileData,
} from '../business-profile';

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

export interface AIDocumentInput {
  name: string;
  mimeType: string;
  /** Plain text extracted in the browser for txt/md/csv/json files. */
  text?: string;
  /** Base64 bytes for PDF/image documents (sent inline to Gemini). */
  dataBase64?: string;
}

export interface AIGenerateInput {
  /** Legacy structured mode. Optional — prompt mode defaults to 'all'. */
  contentType?: ContentType;
  /** Simple mode: free-form instructions from the user. */
  prompt?: string;
  /** Optional reference documents attached by the user. */
  documents?: AIDocumentInput[];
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
  /** Owner of the request: scopes the business profile context to this user. */
  userId?: string;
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

const MAX_DOC_TEXT_PER_FILE = 20000;
const MAX_DOC_TEXT_TOTAL = 60000;
const MAX_INLINE_DOCS = 6;
const MAX_INLINE_BASE64_TOTAL = 7_000_000;

/** Build the documents section injected into text prompts. */
function buildDocumentsSection(docs: AIDocumentInput[], inlineSupported: boolean): string {
  if (!docs.length) return '';
  const blocks: string[] = [];
  const summary: string[] = [];
  let remaining = MAX_DOC_TEXT_TOTAL;

  docs.forEach((doc, idx) => {
    const name = doc.name || `document-${idx + 1}`;
    const mime = (doc.mimeType || 'application/octet-stream').toLowerCase();
    const text = typeof doc.text === 'string' ? doc.text.trim() : '';
    if (text) {
      const chunk = remaining > 0 ? text.slice(0, Math.min(MAX_DOC_TEXT_PER_FILE, remaining)) : '';
      remaining -= chunk.length;
      summary.push(`${idx + 1}. ${name} (${mime}) — text included below${chunk.length < text.length ? ', truncated' : ''}`);
      if (chunk) {
        blocks.push(`--- Attached document: ${name} (${mime}) ---\n${chunk}`);
      }
    } else if (doc.dataBase64) {
      if (inlineSupported && isGeminiInlineDocumentMime(mime)) {
        summary.push(`${idx + 1}. ${name} (${mime}) — attached inline as a file part`);
      } else if (inlineSupported) {
        summary.push(`${idx + 1}. ${name} (${mime}) — attached file type not readable; rely on the business profile`);
      } else {
        summary.push(
          `${idx + 1}. ${name} (${mime}) — binary file attached; this provider cannot view binary files, so do not invent its contents`
        );
      }
    } else {
      summary.push(`${idx + 1}. ${name} (${mime}) — empty attachment`);
    }
  });

  return `Attached files:\n${summary.join('\n')}${blocks.length ? `\n\n${blocks.join('\n\n')}` : ''}`;
}

// ============================================================================
// Nemotron (real) client + shared prompt builder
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

  /**
   * Build the user prompt for either mode:
   *  - Prompt mode (simplified UI): free-form prompt + attached documents.
   *  - Legacy structured mode: content-type template filled from the profile.
   * In both modes the full Business Profile knowledge base is injected.
   */
  buildPrompt(
    input: AIGenerateInput,
    profile: BusinessProfileData,
    opts: { inlineDocuments: boolean }
  ): string {
    const businessContext = buildBusinessKnowledgeText(profile);
    const documentsSection = buildDocumentsSection(input.documents || [], opts.inlineDocuments);
    const knowledge = [
      'BUSINESS PROFILE & KNOWLEDGE BASE (owner-managed — use as the single source of truth):',
      businessContext,
      documentsSection ? `\n${documentsSection}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    // ---------- Simple prompt mode ----------
    const freePrompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
    if (freePrompt) {
      const extras: string[] = [];
      if (input.topic && input.topic.trim()) extras.push(`Topic: ${input.topic.trim()}`);
      if (input.businessSegment) extras.push(`Target segment: ${input.businessSegment}`);
      if (input.platform) extras.push(`Platform: ${input.platform}`);
      if (input.language) extras.push(`Language: ${input.language}`);
      if (input.cta && input.cta.trim()) extras.push(`CTA to use if suitable: ${input.cta.trim()}`);
      return `${knowledge}

OWNER REQUEST:
${freePrompt}
${extras.length ? `\n${extras.join('\n')}` : ''}

Use the business profile, FAQs, items, contacts and attached documents wherever relevant. Follow the owner's request exactly. Return only ready-to-use content (no meta commentary); use clear headings if multiple pieces are requested.`;
    }

    // ---------- Legacy structured content-type mode ----------
    const contentType: ContentType = input.contentType || 'all';
    const businessName = profile.businessName;
    const descriptor = profile.businessCategory || profile.businessType || 'business';
    const brand = input.brandVoice || profile.brandVoice || 'professional, trustworthy, helpful';
    const cta = input.cta || profile.ctaText || 'Call now for a free demo';
    const segment = input.businessSegment || profile.businessSegments[0] || 'general';
    const topic = input.topic || '';
    const problem = input.customerProblem || '';
    const feature = input.productFeature || '';
    const offer = input.marketingOffer || '';
    const platform = input.platform || '';
    const tone = input.tone || 'engaging';
    const language = input.language || 'English';
    const contextBlock = `${knowledge}\n\nBusiness: ${businessName} — ${descriptor}${profile.location ? `, ${profile.location}` : ''}.`;

    const withContext = (body: string) => `${contextBlock}\n\n${body}`;

    switch (contentType) {
      case 'hook':
        return withContext(`You are an expert marketing copywriter for "${brand}" voice.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.
CTA: ${cta}.

Write 5 viral-style marketing hooks (one-liners, under 12 words each) that grab attention instantly for this business.
Tone: ${tone}. Language: ${language}.
Return ONLY the hooks as a numbered list, no intro, no outro.`);

      case 'script':
        return withContext(`You are an expert short-video scriptwriter.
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
Return as a structured script with clear scene breaks.`);

      case 'image_prompt':
        return withContext(`You are an expert AI image prompt engineer.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.

Write a detailed image generation prompt (DALL-E 3 / Midjourney style) for a marketing image.
Include: subject, setting, lighting, style, mood, colors, composition, camera angle, and text overlay if any.
Brand voice: ${brand}. Tone: ${tone}. Language: ${language}.
Return ONLY the image prompt, no extra text.`);

      case 'caption':
        return withContext(`You are an expert social media caption writer.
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
Return ONLY the caption.`);

      case 'hashtags':
        return withContext(`You are an expert hashtag researcher.
Target segment: ${segment}.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.

Generate 15 relevant hashtags for this content. Mix of broad, niche, and branded hashtags.
Include India-specific hashtags (e.g., #India, #SmallBusinessIndia, #GST).
Return ONLY the hashtags as a space-separated list.`);

      case 'youtube':
        return withContext(`You are an expert YouTube SEO copywriter.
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
DESCRIPTION: <description>`);

      case 'facebook':
        return withContext(`Write a Facebook post for ${businessName} (${descriptor}).
Topic: ${topic}. Segment: ${segment}. CTA: ${cta}.
Brand voice: ${brand}. Tone: ${tone}.
Include emojis and CTA. Return ONLY the post.`);

      case 'instagram':
        return withContext(`Write an Instagram caption for ${businessName} (${descriptor}).
Topic: ${topic}. Segment: ${segment}. CTA: ${cta}.
Brand voice: ${brand}. Tone: ${tone}.
Include emojis, line breaks, and hashtags. Return ONLY the caption.`);

      case 'linkedin':
        return withContext(`Write a LinkedIn business post for ${businessName} (${descriptor}).
Topic: ${topic}. Segment: ${segment}. CTA: ${cta}.
Brand voice: ${brand}. Tone: ${tone}.
Professional tone, include CTA. Return ONLY the post.`);

      case 'variation':
        return withContext(`You are an expert content adapter.
Topic: ${topic}.
Customer problem: ${problem}.
Product feature: ${feature}.
Marketing offer: ${offer}.
CTA: ${cta}.
Original content: ${input.topic}.
Target segment: ${segment}.

Create ${input.numVariations || 3} variations of this content adapted for different platforms and audiences.
Each variation should have a different angle/hook but same core message.
Return as a numbered list.`);

      case 'all':
        return withContext(`You are an expert AI marketing content generator for ${businessName} (${descriptor}).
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

Return as clearly labeled sections.`);

      default:
        return withContext(`Generate marketing content for: ${topic}.`);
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
    await new Promise((r) => setTimeout(r, 20));
    const userMsg = messages.find((m) => m.role === 'user')?.content || '';
    return this.mockResponse(userMsg, this.lastContentType);
  }

  async generatePromptMock(prompt: string, businessName: string): Promise<string> {
    await new Promise((r) => setTimeout(r, 20));
    const excerpt = prompt.trim().slice(0, 400);
    return `[MOCK AI — simulated output, no real AI provider is connected]

Business: ${businessName}
Your request: ${excerpt}

This is a placeholder response. Save a Google Gemini API key in Social → Setup & Keys → Google Gemini API Connection (or set NEMOTRON_API_KEY with MOCK_AI=false) to generate real content from your prompt, attached documents and business profile.`;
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
        return `Generated marketing content for Ritesh Enterprises based on your input. [MOCK — configure a real AI provider for real generation]`;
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
   * using environment config. A Gemini key saved from Social → Setup & Keys
   * lives in the database and is resolved asynchronously by generate() / getStatus().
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
          ? `Connected to Google Gemini (${textModel}) for text generation. Image model: ${imageModel}. Run "Verify connection" in Social → Setup & Keys to test text + image live (Google quota/billing must be active for images).`
          : `Connected to Google Gemini via GEMINI_API_KEY env (${textModel}) for text generation. Image model: ${imageModel}. Run "Verify connection" in Social → Setup & Keys to test text + image live (Google quota/billing must be active for images).`;
    } else if (provider.provider === 'nemotron') {
      message = `Connected to Nemotron (${nemotron.model}) for text. Add a Google Gemini API key for Gemini text + image generation.`;
    } else {
      message =
        'MOCK mode: no AI provider is connected. Paste a Google Gemini API key in Social → Setup & Keys → Google Gemini API Connection (or set NEMOTRON_API_KEY with MOCK_AI=false) for real generation.';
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
    const resolved = await this.resolveProvider();
    const { profile } = await getBusinessProfile(input.userId);
    const contentType: ContentType = input.contentType || 'all';
    const documents = Array.isArray(input.documents) ? input.documents : [];
    const promptMode = !!(typeof input.prompt === 'string' && input.prompt.trim() && !input.contentType);

    const prompt = nemotron.buildPrompt(input, profile, { inlineDocuments: resolved.provider === 'gemini' });
    const systemInstruction = buildBusinessSystemPrompt(profile);

    if (resolved.provider === 'gemini') {
      const inlineDocuments: GeminiInlineDocument[] = [];
      let inlineTotal = 0;
      for (const doc of documents) {
        if (inlineDocuments.length >= MAX_INLINE_DOCS) break;
        const mimeType = String(doc.mimeType || '').toLowerCase().trim();
        if (!isGeminiInlineDocumentMime(mimeType)) continue;
        const data = String(doc.dataBase64 || '').replace(/\s+/g, '');
        if (!data) continue;
        if (inlineTotal + data.length > MAX_INLINE_BASE64_TOTAL) continue;
        inlineTotal += data.length;
        inlineDocuments.push({ name: doc.name, mimeType, dataBase64: data });
      }

      const result = await generateGeminiText({
        apiKey: resolved.apiKey!,
        model: resolved.model,
        prompt,
        systemInstruction,
        ...(inlineDocuments.length ? { documents: inlineDocuments } : {}),
      });
      return {
        contentType,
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
        contentType,
        result: content,
        mock: false,
        provider: 'nemotron',
        model: nemotron.model,
        generatedAt: new Date().toISOString(),
      };
    }

    // Mock: prompt mode returns a clearly labeled placeholder; legacy mode keeps
    // the per-content-type sample (dispatched by contentType, not prompt keywords).
    let content: string;
    if (promptMode) {
      content = await mockAI.generatePromptMock(input.prompt!.trim(), profile.businessName);
    } else {
      mockAI.setLastContentType(contentType);
      content = await mockAI.generateChat([
        { role: 'system', content: systemInstruction },
        { role: 'user', content: prompt },
      ]);
    }
    return {
      contentType,
      result: content,
      mock: true,
      provider: 'mock',
      model: 'mock-ai-v1',
      generatedAt: new Date().toISOString(),
    };
  }
}

export const aiService = new AIService();
