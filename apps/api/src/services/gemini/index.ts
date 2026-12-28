/**
 * Google Gemini API client — text generation + native image generation.
 *
 * Uses the stable REST generateContent API:
 *   POST {base}/v1beta/models/{model}:generateContent   (header: x-goog-api-key)
 *   GET  {base}/v1beta/models/{model}                   (key / model checks)
 *
 * The API key is resolved by callers (owner-saved encrypted IntegrationConfig
 * row first, GEMINI_API_KEY env fallback) and is never logged or returned.
 * Failures are surfaced honestly with Google's own error detail — no fake
 * success and no silent fallback to another provider.
 */
import { env } from '../../config';

export const GEMINI_API_VERSION = 'v1beta';
export const GEMINI_DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';
export const GEMINI_DEFAULT_TEXT_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_DEFAULT_IMAGE_MODEL = 'gemini-3.1-flash-image';
/** Where the owner creates / copies a Gemini API key. */
export const GEMINI_API_KEY_URL = 'https://aistudio.google.com/app/apikey';

// ============================================================================
// Model registry
// ============================================================================

export interface GeminiTextModelDefinition {
  id: string;
  label: string;
  description: string;
}

export const GEMINI_TEXT_MODELS: GeminiTextModelDefinition[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Fast, low-cost default for marketing copy.',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Balanced quality and speed for richer campaigns.',
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    description: 'Higher-quality reasoning model for complex briefs.',
  },
];

const GEMINI_STANDARD_ASPECT_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
const GEMINI_EXTENDED_ASPECT_RATIOS = [
  ...GEMINI_STANDARD_ASPECT_RATIOS,
  '1:4',
  '4:1',
  '1:8',
  '8:1',
];

export interface GeminiImageModelDefinition {
  id: string;
  label: string;
  provider: 'gemini';
  kind: 'image';
  description: string;
  aspectRatios: string[];
  defaultAspectRatio?: string;
  resolutions: string[];
  defaultResolution?: string;
}

export const GEMINI_IMAGE_MODELS: GeminiImageModelDefinition[] = [
  {
    id: 'gemini-3.1-flash-image',
    label: 'Nano Banana 2 (Gemini 3.1 Flash Image)',
    provider: 'gemini',
    kind: 'image',
    description: 'Fast, high-efficiency Gemini image model with 0.5K–4K output and flexible aspect ratios.',
    aspectRatios: GEMINI_EXTENDED_ASPECT_RATIOS,
    defaultAspectRatio: '1:1',
    resolutions: ['0.5K', '1K', '2K', '4K'],
    defaultResolution: '1K',
  },
  {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Nano Banana 2 Lite',
    provider: 'gemini',
    kind: 'image',
    description: 'Fastest, lowest-cost Gemini image model — 1K output for quick social creatives.',
    aspectRatios: GEMINI_EXTENDED_ASPECT_RATIOS,
    defaultAspectRatio: '1:1',
    resolutions: ['1K'],
    defaultResolution: '1K',
  },
  {
    id: 'gemini-nano-banana-3',
    label: 'Nano Banana 3',
    provider: 'gemini',
    kind: 'image',
    description: "Google's latest Gemini image model — sharp text rendering, strong prompt following, 1K–8K output.",
    aspectRatios: GEMINI_EXTENDED_ASPECT_RATIOS,
    defaultAspectRatio: '1:1',
    resolutions: ['1K', '2K', '4K', '8K'],
    defaultResolution: '1K',
  },
  {
    id: 'gemini-nano-banana-2.1',
    label: 'Nano Banana 2.1',
    provider: 'gemini',
    kind: 'image',
    description: 'High-efficiency Gemini image model with improved typography, text rendering and editing (1K–4K).',
    aspectRatios: GEMINI_EXTENDED_ASPECT_RATIOS,
    defaultAspectRatio: '1:1',
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '1K',
  },
  {
    id: 'gemini-3-pro-image',
    label: 'Nano Banana Pro (Gemini 3 Pro Image)',
    provider: 'gemini',
    kind: 'image',
    description: 'Premium design engine for studio-quality visuals, complex layouts and precise text (1K–4K).',
    aspectRatios: GEMINI_STANDARD_ASPECT_RATIOS,
    defaultAspectRatio: '1:1',
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '1K',
  },
  {
    id: 'gemini-2.5-flash-image',
    label: 'Nano Banana (Gemini 2.5 Flash Image)',
    provider: 'gemini',
    kind: 'image',
    description: 'Legacy Gemini 2.5 Flash Image model — aspect ratio only, no resolution selector.',
    aspectRatios: GEMINI_STANDARD_ASPECT_RATIOS,
    defaultAspectRatio: '1:1',
    resolutions: [],
  },
];

export function getGeminiImageModel(id: string): GeminiImageModelDefinition | undefined {
  return GEMINI_IMAGE_MODELS.find((m) => m.id === id);
}

export function geminiDefaultTextModel(): string {
  return (env.GEMINI_TEXT_MODEL || GEMINI_DEFAULT_TEXT_MODEL).trim() || GEMINI_DEFAULT_TEXT_MODEL;
}

export function geminiDefaultImageModel(): GeminiImageModelDefinition {
  const fromEnv = (env.GEMINI_IMAGE_MODEL || '').trim();
  return (fromEnv && getGeminiImageModel(fromEnv)) || getGeminiImageModel(GEMINI_DEFAULT_IMAGE_MODEL)!;
}

export type GeminiOptionsResult =
  | { ok: true; aspectRatio?: string; resolution?: string }
  | { ok: false; error: string };

/** Validate aspect ratio / resolution against a Gemini image model's limits. */
export function resolveGeminiImageOptions(
  model: GeminiImageModelDefinition,
  aspectRatio?: string | null,
  resolution?: string | null
): GeminiOptionsResult {
  const arRaw = (aspectRatio || '').trim();
  const resRaw = (resolution || '').trim();

  let ar: string | undefined;
  if (model.aspectRatios.length > 0) {
    ar = arRaw || model.defaultAspectRatio;
    if (ar && !model.aspectRatios.includes(ar)) {
      return { ok: false, error: `${model.label} supports aspect ratio: ${model.aspectRatios.join(', ')}.` };
    }
  } else if (arRaw) {
    return { ok: false, error: `${model.label} does not support a custom aspect ratio.` };
  }

  let res: string | undefined;
  if (model.resolutions.length > 0) {
    res = resRaw || model.defaultResolution;
    if (res && !model.resolutions.includes(res)) {
      return { ok: false, error: `${model.label} supports resolution: ${model.resolutions.join(', ')}.` };
    }
  } else if (resRaw) {
    return { ok: false, error: `${model.label} does not support a custom resolution.` };
  }

  return { ok: true, aspectRatio: ar, resolution: res };
}

// ============================================================================
// Errors
// ============================================================================

export type GeminiErrorCode =
  | 'GEMINI_NOT_CONFIGURED'
  | 'GEMINI_AUTH'
  | 'GEMINI_RATE_LIMIT'
  | 'GEMINI_MODEL_NOT_FOUND'
  | 'GEMINI_BLOCKED'
  | 'GEMINI_BAD_REQUEST'
  | 'GEMINI_TRANSIENT'
  | 'GEMINI_BAD_RESPONSE'
  | 'GEMINI_PROVIDER';

export class GeminiApiError extends Error {
  code: GeminiErrorCode;
  /** HTTP status our API should send back to the browser. */
  httpStatus: number;
  /** Raw HTTP status returned by Google (if any). */
  providerStatus?: number;

  constructor(message: string, httpStatus: number, code: GeminiErrorCode, providerStatus?: number) {
    super(message);
    this.name = 'GeminiApiError';
    this.httpStatus = httpStatus;
    this.code = code;
    this.providerStatus = providerStatus;
  }
}

interface ParsedGeminiError {
  detail: string;
  apiStatus: string;
  reason: string;
}

function parseGeminiError(rawText: string): ParsedGeminiError {
  let detail = '';
  let apiStatus = '';
  let reason = '';
  try {
    const data = JSON.parse(rawText);
    const first = Array.isArray(data) ? data[0] : data;
    const err = first?.error;
    if (err && typeof err === 'object') {
      if (typeof err.message === 'string') detail = err.message;
      if (typeof err.status === 'string') apiStatus = err.status;
      if (Array.isArray(err.details)) {
        for (const d of err.details) {
          if (d && typeof d === 'object' && typeof d.reason === 'string' && d.reason) {
            reason = d.reason;
            break;
          }
        }
      }
    } else if (typeof err === 'string') {
      detail = err;
    }
  } catch {
    detail = rawText;
  }
  return {
    detail: String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 500),
    apiStatus: apiStatus.trim(),
    reason: reason.trim(),
  };
}

const GEMINI_INVALID_KEY_RE =
  /api[_ ]?key[_ ]?(not valid|invalid|expired|missing)|invalid api key|api_key_invalid|expected one of.*x-goog-api-key/i;
const GEMINI_API_DISABLED_RE =
  /generative language api.*(not been used|disabled|not enabled)|service_disabled|access_not_configured|api.*not enabled/i;
const GEMINI_BILLING_RE =
  /billing|free[_ ]tier|free tier|plan and billing|limit:\s*0|quota.*0\b/i;

/** Classify a Gemini HTTP failure into a stable code + HTTP status for our API. */
export function classifyGeminiHttpError(
  status: number,
  rawText = ''
): { httpStatus: number; code: GeminiErrorCode } {
  const parsed = parseGeminiError(rawText);
  const combined = `${parsed.apiStatus} ${parsed.reason} ${parsed.detail}`;
  const lower = combined.toLowerCase();

  if (GEMINI_API_DISABLED_RE.test(lower)) return { httpStatus: 502, code: 'GEMINI_AUTH' };
  if (GEMINI_INVALID_KEY_RE.test(lower)) return { httpStatus: 502, code: 'GEMINI_AUTH' };
  if (status === 401 || status === 403) return { httpStatus: 502, code: 'GEMINI_AUTH' };
  if (status === 404) return { httpStatus: 502, code: 'GEMINI_MODEL_NOT_FOUND' };
  if (status === 429) return { httpStatus: 429, code: 'GEMINI_RATE_LIMIT' };
  if (status === 400 || status === 422) return { httpStatus: 400, code: 'GEMINI_BAD_REQUEST' };
  if (status >= 500) return { httpStatus: 502, code: 'GEMINI_TRANSIENT' };
  return { httpStatus: 502, code: 'GEMINI_PROVIDER' };
}

/** Turn a Gemini error response body into an actionable owner-facing message. */
export function describeGeminiError(status: number, rawText: string): string {
  const { detail, apiStatus, reason } = parseGeminiError(rawText);
  const combined = `${apiStatus} ${reason} ${detail}`;
  const lower = combined.toLowerCase();
  const suffix = detail ? ` (Google says: ${detail})` : '';

  if (GEMINI_API_DISABLED_RE.test(lower)) {
    return (
      'The Generative Language API (Gemini API) is not enabled for this Google Cloud project, or the API key is restricted. ' +
      'Enable "Generative Language API" in Google Cloud Console (or create a new key in Google AI Studio) and try again.' +
      suffix
    );
  }
  if (GEMINI_INVALID_KEY_RE.test(lower)) {
    return (
      'Gemini API key is invalid, expired or not authorized. Paste a fresh key from Google AI Studio in Social → Setup & Keys → Google Gemini API Connection.' +
      suffix
    );
  }
  if (status === 401) {
    return `Gemini API key is invalid or not authorized. Update the key in Social → Setup & Keys → Google Gemini API Connection.${suffix}`;
  }
  if (status === 403) {
    return (
      'Gemini denied this request (permission or billing restriction). Check that the API key is valid, the Generative Language API is enabled and billing is active for its project.' +
      suffix
    );
  }
  if (status === 429) {
    if (GEMINI_BILLING_RE.test(lower)) {
      const zeroQuota = /limit:\s*0\b|free[_ ]tier/i.test(lower);
      const billingHint = zeroQuota
        ? " Google reports a limit 0 / Free Tier block for this model on the API key's project, so waiting will not help: enable billing or upgrade the plan for that Google Cloud / AI Studio project, then verify again."
        : ' This model may need billing enabled on the Google Cloud project (or your free-tier quota for it is zero) — check plan & billing in Google AI Studio.';
      return `Gemini quota/rate limit reached.${billingHint}${suffix}`;
    }
    return `Gemini quota/rate limit reached. Wait a moment and try again.${suffix}`;
  }
  if (status === 404) {
    return `Gemini model was not found or is not available for this API key.${suffix}`;
  }
  if (status === 400 || status === 422) {
    return `Gemini rejected the request: ${detail || 'invalid input'}`;
  }
  if (status >= 500) {
    return `Gemini is temporarily unavailable (HTTP ${status}). Please try again.${detail ? ` (${detail})` : ''}`;
  }
  return `Gemini error (HTTP ${status}): ${detail || 'unknown error'}`;
}

// ============================================================================
// Low-level REST helpers
// ============================================================================

const MODEL_ID_RE = /^[A-Za-z0-9._-]{1,100}$/;

export function assertGeminiModelId(model: string): string {
  const id = String(model || '').trim();
  if (!MODEL_ID_RE.test(id)) {
    throw new GeminiApiError('Invalid Gemini model name.', 400, 'GEMINI_BAD_REQUEST');
  }
  return id;
}

export function geminiApiBaseUrl(): string {
  return String(env.GEMINI_BASE_URL || GEMINI_DEFAULT_BASE_URL).replace(/\/+$/, '');
}

async function geminiFetch(
  apiKey: string,
  path: string,
  init: RequestInit = {},
  timeoutMs = 45000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'x-goog-api-key': apiKey,
      ...((init.headers as Record<string, string>) || {}),
    };
    return await fetch(`${geminiApiBaseUrl()}${path}`, { ...init, headers, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new GeminiApiError('Gemini request timed out. Please try again.', 504, 'GEMINI_TRANSIENT');
    }
    throw new GeminiApiError(`Could not reach Gemini: ${err?.message || 'network error'}`, 502, 'GEMINI_TRANSIENT');
  } finally {
    clearTimeout(timer);
  }
}

async function geminiGenerateContent(
  apiKey: string,
  model: string,
  body: unknown,
  timeoutMs: number
): Promise<any> {
  const id = assertGeminiModelId(model);
  const path = `/${GEMINI_API_VERSION}/models/${encodeURIComponent(id)}:generateContent`;
  const resp = await geminiFetch(
    apiKey,
    path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    timeoutMs
  );
  const text = await resp.text();
  if (!resp.ok) {
    const { httpStatus, code } = classifyGeminiHttpError(resp.status, text);
    throw new GeminiApiError(describeGeminiError(resp.status, text), httpStatus, code, resp.status);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiApiError('Gemini returned an invalid response.', 502, 'GEMINI_BAD_RESPONSE');
  }
}

// ============================================================================
// Text generation
// ============================================================================

export interface GeminiTextResult {
  text: string;
  finishReason?: string;
  responseId?: string;
  modelVersion?: string;
  usage?: Record<string, any>;
}

export interface GeminiInlineDocument {
  name?: string;
  mimeType: string;
  /** Base64 (no data: prefix) bytes of the PDF/image to send inline. */
  dataBase64: string;
}

const GEMINI_INLINE_DOC_MIME_RE = /^(application\/pdf|image\/(png|jpeg|jpg|webp|gif))$/i;

/** True for file types Gemini generateContent accepts as inlineData parts. */
export function isGeminiInlineDocumentMime(mimeType: string): boolean {
  return GEMINI_INLINE_DOC_MIME_RE.test(String(mimeType || '').trim().toLowerCase());
}

export function buildGeminiTextBody(params: {
  prompt: string;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  documents?: GeminiInlineDocument[];
}) {
  const parts: Array<Record<string, any>> = [{ text: params.prompt }];
  for (const doc of params.documents || []) {
    const mimeType = String(doc?.mimeType || '').trim().toLowerCase();
    const data = String(doc?.dataBase64 || '').replace(/\s+/g, '');
    if (!data || !GEMINI_INLINE_DOC_MIME_RE.test(mimeType)) continue;
    parts.push({
      inlineData: {
        mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
        data,
      },
    });
  }
  const body: Record<string, any> = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: params.temperature ?? 0.7,
      maxOutputTokens: params.maxOutputTokens ?? 4096,
    },
  };
  if (params.systemInstruction) {
    body.systemInstruction = { parts: [{ text: params.systemInstruction }] };
  }
  return body;
}

const GEMINI_BLOCKED_FINISH_RE =
  /^(SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII|RECITATION|IMAGE_SAFETY|IMAGE_PROHIBITED_CONTENT)$/i;

export function extractGeminiText(data: any): GeminiTextResult {
  const blockReason = data?.promptFeedback?.blockReason;
  const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
  const candidate = candidates[0];
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const text = parts
    .filter((p: any) => p && p.thought !== true && typeof p.text === 'string')
    .map((p: any) => p.text)
    .join('')
    .trim();
  const finishReason = typeof candidate?.finishReason === 'string' ? candidate.finishReason : undefined;

  if (!text) {
    if (blockReason && blockReason !== 'BLOCK_REASON_UNSPECIFIED') {
      throw new GeminiApiError(
        `Gemini blocked this prompt (${String(blockReason).toLowerCase().replace(/_/g, ' ')}). Please rephrase the topic and try again.`,
        422,
        'GEMINI_BLOCKED'
      );
    }
    if (finishReason && GEMINI_BLOCKED_FINISH_RE.test(finishReason)) {
      throw new GeminiApiError(
        `Gemini blocked the response (${finishReason.toLowerCase().replace(/_/g, ' ')}). Please rephrase the topic and try again.`,
        422,
        'GEMINI_BLOCKED'
      );
    }
    if (finishReason && /MAX_TOKENS/i.test(finishReason)) {
      throw new GeminiApiError(
        'Gemini response ended before any text was produced (MAX_TOKENS). Please try again.',
        502,
        'GEMINI_BAD_RESPONSE'
      );
    }
    throw new GeminiApiError('Gemini returned an empty response. Please try again or rephrase the prompt.', 502, 'GEMINI_BAD_RESPONSE');
  }

  return {
    text,
    finishReason,
    responseId: typeof data?.responseId === 'string' ? data.responseId : undefined,
    modelVersion: typeof data?.modelVersion === 'string' ? data.modelVersion : undefined,
    usage: data?.usageMetadata && typeof data.usageMetadata === 'object' ? data.usageMetadata : undefined,
  };
}

export interface GeminiTextRequest {
  apiKey: string;
  model?: string;
  prompt: string;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  /** Optional PDF/image attachments sent as inlineData parts. */
  documents?: GeminiInlineDocument[];
}

export async function generateGeminiText(params: GeminiTextRequest): Promise<GeminiTextResult & { model: string }> {
  const apiKey = String(params.apiKey || '').trim();
  if (!apiKey) throw new GeminiApiError('Gemini API key is not configured.', 503, 'GEMINI_NOT_CONFIGURED');
  const model = (params.model || geminiDefaultTextModel()).trim() || GEMINI_DEFAULT_TEXT_MODEL;
  const body = buildGeminiTextBody(params);
  const data = await geminiGenerateContent(apiKey, model, body, params.timeoutMs ?? 45000);
  const parsed = extractGeminiText(data);
  return { ...parsed, model };
}

// ============================================================================
// Image generation (native image output)
// ============================================================================

const MAX_GEMINI_IMAGE_BYTES = 25 * 1024 * 1024;
const SUPPORTED_IMAGE_MIME_RE = /^image\/(png|jpeg|jpg|webp)$/i;

export interface GeminiImageResult {
  buffer: Buffer;
  mimeType: string;
  text?: string;
  finishReason?: string;
  responseId?: string;
  modelVersion?: string;
  usage?: Record<string, any>;
}

export function buildGeminiImageBody(params: {
  prompt: string;
  aspectRatio?: string;
  resolution?: string;
}) {
  const imageConfig: Record<string, string> = {};
  if (params.aspectRatio) imageConfig.aspectRatio = params.aspectRatio;
  if (params.resolution) imageConfig.imageSize = params.resolution;
  const generationConfig: Record<string, any> = { responseModalities: ['TEXT', 'IMAGE'] };
  if (Object.keys(imageConfig).length > 0) generationConfig.imageConfig = imageConfig;
  return {
    contents: [{ role: 'user', parts: [{ text: params.prompt }] }],
    generationConfig,
  };
}

export function extractGeminiImage(data: any): GeminiImageResult {
  const blockReason = data?.promptFeedback?.blockReason;
  const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
  const candidate = candidates[0];
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const finishReason = typeof candidate?.finishReason === 'string' ? candidate.finishReason : undefined;

  const texts: string[] = [];
  let imagePart: { data: string; mimeType?: string } | undefined;
  for (const part of parts) {
    if (!part || part.thought === true) continue;
    if (typeof part.text === 'string' && part.text.trim()) texts.push(part.text.trim());
    const inline = part.inlineData || part.inline_data;
    if (!imagePart && inline && typeof inline.data === 'string' && inline.data.length > 0) {
      imagePart = { data: inline.data, mimeType: inline.mimeType || inline.mime_type };
    }
  }
  const text = texts.join('\n').trim();

  if (!imagePart) {
    if (blockReason && blockReason !== 'BLOCK_REASON_UNSPECIFIED') {
      throw new GeminiApiError(
        `Gemini blocked the image prompt (${String(blockReason).toLowerCase().replace(/_/g, ' ')}). Please rephrase the prompt and try again.`,
        422,
        'GEMINI_BLOCKED'
      );
    }
    if (finishReason && GEMINI_BLOCKED_FINISH_RE.test(finishReason)) {
      throw new GeminiApiError(
        `Gemini blocked this image (${finishReason.toLowerCase().replace(/_/g, ' ')}). Please rephrase the prompt and try again.` +
          (text ? ` Gemini says: ${text.slice(0, 300)}` : ''),
        422,
        'GEMINI_BLOCKED'
      );
    }
    if (text) {
      throw new GeminiApiError(
        `Gemini did not return an image. It replied: "${text.slice(0, 300)}"`,
        502,
        'GEMINI_BAD_RESPONSE'
      );
    }
    throw new GeminiApiError('Gemini returned no image. Please try again or rephrase the prompt.', 502, 'GEMINI_BAD_RESPONSE');
  }

  const buffer = Buffer.from(String(imagePart.data).replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0) {
    throw new GeminiApiError('Gemini returned an empty image.', 502, 'GEMINI_BAD_RESPONSE');
  }
  if (buffer.length > MAX_GEMINI_IMAGE_BYTES) {
    throw new GeminiApiError('Gemini returned an image larger than 25 MB.', 502, 'GEMINI_BAD_RESPONSE');
  }
  const mimeType = String(imagePart.mimeType || 'image/png').toLowerCase();
  if (!SUPPORTED_IMAGE_MIME_RE.test(mimeType)) {
    throw new GeminiApiError(`Gemini returned an unsupported image type (${mimeType}).`, 502, 'GEMINI_BAD_RESPONSE');
  }

  return {
    buffer,
    mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
    text: text || undefined,
    finishReason,
    responseId: typeof data?.responseId === 'string' ? data.responseId : undefined,
    modelVersion: typeof data?.modelVersion === 'string' ? data.modelVersion : undefined,
    usage: data?.usageMetadata && typeof data.usageMetadata === 'object' ? data.usageMetadata : undefined,
  };
}

export interface GeminiImageRequest {
  apiKey: string;
  model: GeminiImageModelDefinition;
  prompt: string;
  aspectRatio?: string;
  resolution?: string;
  timeoutMs?: number;
}

export async function generateGeminiImage(
  params: GeminiImageRequest
): Promise<GeminiImageResult & { model: string }> {
  const apiKey = String(params.apiKey || '').trim();
  if (!apiKey) throw new GeminiApiError('Gemini API key is not configured.', 503, 'GEMINI_NOT_CONFIGURED');
  const body = buildGeminiImageBody(params);
  const data = await geminiGenerateContent(apiKey, params.model.id, body, params.timeoutMs ?? 90000);
  const parsed = extractGeminiImage(data);
  return { ...parsed, model: params.model.id };
}

// ============================================================================
// Connection verification (owner "Verify connection" button)
// ============================================================================

export interface GeminiVerifyCheck {
  id: 'key' | 'text_model' | 'image_model';
  label: string;
  ok: boolean;
  detail: string;
}

export interface GeminiVerifyResult {
  ok: boolean;
  keyValid: boolean;
  textModel: string;
  imageModel: string;
  checks: GeminiVerifyCheck[];
  error?: string;
}

const VERIFY_TEXT_PROMPT = 'Reply with exactly: OK';
const VERIFY_IMAGE_PROMPT = 'A single red apple on a plain white background, simple product photo.';

/**
 * Live text probe. Metadata checks (GET /models/{id}) pass even when the
 * project's quota/billing blocks the model, so verification must do a real
 * minimal generateContent call and report the provider's answer honestly.
 */
async function checkGeminiTextGeneration(
  apiKey: string,
  label: string,
  modelId: string
): Promise<GeminiVerifyCheck> {
  try {
    const safeId = assertGeminiModelId(modelId);
    const result = await generateGeminiText({
      apiKey,
      model: safeId,
      prompt: VERIFY_TEXT_PROMPT,
      temperature: 0,
      maxOutputTokens: 512,
      timeoutMs: 30000,
    });
    if (!result.text) {
      return {
        id: 'text_model',
        label,
        ok: false,
        detail: 'Google accepted the request but returned no text. Try again or choose another text model.',
      };
    }
    return {
      id: 'text_model',
      label,
      ok: true,
      detail: `Live text generation succeeded (${safeId} replied).`,
    };
  } catch (err: any) {
    return {
      id: 'text_model',
      label,
      ok: false,
      detail: err?.message || 'Could not reach Google Gemini.',
    };
  }
}

/** Live image probe (one small 1:1 image) with the same error mapping as Media Studio. */
async function checkGeminiImageGeneration(
  apiKey: string,
  label: string,
  modelId: string
): Promise<GeminiVerifyCheck> {
  try {
    const safeId = assertGeminiModelId(modelId);
    const model = { ...geminiDefaultImageModel(), id: safeId };
    const result = await generateGeminiImage({
      apiKey,
      model,
      prompt: VERIFY_IMAGE_PROMPT,
      aspectRatio: '1:1',
      timeoutMs: 60000,
    });
    const kb = Math.max(1, Math.round(result.buffer.length / 1024));
    return {
      id: 'image_model',
      label,
      ok: true,
      detail: `Live image generation succeeded (${safeId}, ${kb} KB ${result.mimeType}).`,
    };
  } catch (err: any) {
    return {
      id: 'image_model',
      label,
      ok: false,
      detail: err?.message || 'Could not reach Google Gemini.',
    };
  }
}

export async function verifyGeminiConnection(params: {
  apiKey: string;
  textModel?: string;
  imageModel?: string;
}): Promise<GeminiVerifyResult> {
  const apiKey = String(params.apiKey || '').trim();
  const textModel = (params.textModel || geminiDefaultTextModel()).trim();
  const imageModel = (params.imageModel || geminiDefaultImageModel().id).trim();
  const checks: GeminiVerifyCheck[] = [];

  if (!apiKey) {
    const error = 'No Gemini API key is configured. Save a key first.';
    return {
      ok: false,
      keyValid: false,
      textModel,
      imageModel,
      checks: [
        { id: 'key', label: 'Gemini API key', ok: false, detail: error },
        { id: 'text_model', label: `Text model (${textModel})`, ok: false, detail: 'Skipped — no API key.' },
        { id: 'image_model', label: `Image model (${imageModel})`, ok: false, detail: 'Skipped — no API key.' },
      ],
      error,
    };
  }

  let keyValid = false;
  let keyDetail = '';
  try {
    const resp = await geminiFetch(apiKey, `/${GEMINI_API_VERSION}/models?pageSize=1`, { method: 'GET' }, 20000);
    const text = await resp.text();
    if (resp.ok) {
      keyValid = true;
      keyDetail = 'API key accepted by Google Gemini.';
    } else {
      keyDetail = describeGeminiError(resp.status, text);
    }
  } catch (err: any) {
    keyDetail = err?.message || 'Could not reach Google Gemini.';
  }
  checks.push({ id: 'key', label: 'Gemini API key', ok: keyValid, detail: keyDetail });

  if (!keyValid) {
    checks.push({ id: 'text_model', label: `Text model (${textModel})`, ok: false, detail: 'Skipped — fix the API key first.' });
    checks.push({ id: 'image_model', label: `Image model (${imageModel})`, ok: false, detail: 'Skipped — fix the API key first.' });
    return { ok: false, keyValid: false, textModel, imageModel, checks, error: keyDetail };
  }

  const [textCheck, imageCheck] = await Promise.all([
    checkGeminiTextGeneration(apiKey, `Text model (${textModel})`, textModel),
    checkGeminiImageGeneration(apiKey, `Image model (${imageModel})`, imageModel),
  ]);
  checks.push(textCheck, imageCheck);

  const ok = keyValid && textCheck.ok && imageCheck.ok;
  let error: string | undefined;
  if (!ok) {
    if (!textCheck.ok && !imageCheck.ok) {
      error = `Text generation failed (${textModel}): ${textCheck.detail} Image generation failed (${imageModel}): ${imageCheck.detail}`;
    } else if (!textCheck.ok) {
      error = `Image generation works, but text generation failed (${textModel}): ${textCheck.detail}`;
    } else {
      error = `Text generation works, but image generation failed (${imageModel}): ${imageCheck.detail}`;
    }
  }
  return {
    ok,
    keyValid,
    textModel,
    imageModel,
    checks,
    ...(error ? { error } : {}),
  };
}
