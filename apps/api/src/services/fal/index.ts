/**
 * fal.ai multi-model image/video generation (queue API).
 *
 * Models:
 *  - Wan 2.2 (text-to-video)
 *  - LTX Video (text-to-video)
 *  - Nano Banana / Nano Banana Pro / Nano Banana 2 (text-to-image)
 *
 * Flow:
 *  1. POST https://queue.fal.run/{endpoint_id} with the user's prompt/options.
 *  2. Poll the returned status_url until status is COMPLETED.
 *  3. Fetch response_url to get the real generated media URL.
 *
 * No fake success: callers only mark media READY when fal returns a real
 * http(s) output URL.
 */

export type FalModelKind = 'image' | 'video';

export interface FalModelDefinition {
  id: string;
  label: string;
  kind: FalModelKind;
  endpointId: string;
  description: string;
  aspectRatios: string[];
  defaultAspectRatio?: string;
  resolutions: string[];
  defaultResolution?: string;
}

export const FAL_MODELS: FalModelDefinition[] = [
  {
    id: 'wan-2.2',
    label: 'Wan 2.2',
    kind: 'video',
    endpointId: 'fal-ai/wan/v2.2-a14b/text-to-video',
    description: 'Alibaba Wan 2.2 A14B — cinematic text-to-video with aspect ratio and 480p–720p options.',
    aspectRatios: ['16:9', '9:16', '1:1'],
    defaultAspectRatio: '16:9',
    resolutions: ['480p', '580p', '720p'],
    defaultResolution: '720p',
  },
  {
    id: 'ltx-video',
    label: 'LTX Video',
    kind: 'video',
    endpointId: 'fal-ai/ltx-video',
    description: 'Fast LTX text-to-video model. Uses its default framing (no aspect ratio/resolution input).',
    aspectRatios: [],
    resolutions: [],
  },
  {
    id: 'nano-banana',
    label: 'Nano Banana',
    kind: 'image',
    endpointId: 'fal-ai/nano-banana',
    description: 'Google Nano Banana — fast, prompt-accurate image generation.',
    aspectRatios: ['21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16'],
    defaultAspectRatio: '1:1',
    resolutions: [],
  },
  {
    id: 'nano-banana-pro',
    label: 'Nano Banana Pro',
    kind: 'image',
    endpointId: 'fal-ai/nano-banana-pro',
    description: 'Google Nano Banana Pro — higher quality images up to 4K resolution.',
    aspectRatios: ['auto', '21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16', '4:1', '1:4', '8:1', '1:8'],
    defaultAspectRatio: '1:1',
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '1K',
  },
  {
    id: 'nano-banana-2',
    label: 'Nano Banana 2',
    kind: 'image',
    endpointId: 'fal-ai/nano-banana-2',
    description: 'Latest Nano Banana 2 — sharper detail and flexible aspect ratio up to 4K.',
    aspectRatios: ['auto', '21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16', '4:1', '1:4', '8:1', '1:8'],
    defaultAspectRatio: 'auto',
    resolutions: ['0.5K', '1K', '2K', '4K'],
    defaultResolution: '1K',
  },
];

export function getFalModel(id: string): FalModelDefinition | undefined {
  return FAL_MODELS.find((m) => m.id === id);
}

export interface FalGenerationParams {
  model: FalModelDefinition;
  prompt: string;
  aspectRatio?: string;
  resolution?: string;
}

export type FalOptionsResult =
  | { ok: true; aspectRatio?: string; resolution?: string }
  | { ok: false; error: string };

export function resolveFalOptions(
  model: FalModelDefinition,
  aspectRatio?: string | null,
  resolution?: string | null
): FalOptionsResult {
  const arRaw = (aspectRatio || '').trim();
  const resRaw = (resolution || '').trim();

  let ar: string | undefined;
  if (model.aspectRatios.length > 0) {
    ar = arRaw || model.defaultAspectRatio;
    if (ar && !model.aspectRatios.includes(ar)) {
      return {
        ok: false,
        error: `${model.label} supports aspect ratio: ${model.aspectRatios.join(', ')}.`,
      };
    }
  } else if (arRaw) {
    return { ok: false, error: `${model.label} does not support a custom aspect ratio.` };
  }

  let res: string | undefined;
  if (model.resolutions.length > 0) {
    res = resRaw || model.defaultResolution;
    if (res && !model.resolutions.includes(res)) {
      return {
        ok: false,
        error: `${model.label} supports resolution: ${model.resolutions.join(', ')}.`,
      };
    }
  } else if (resRaw) {
    return { ok: false, error: `${model.label} does not support a custom resolution.` };
  }

  return { ok: true, aspectRatio: ar, resolution: res };
}

export function buildFalInput(params: FalGenerationParams): Record<string, unknown> {
  const { model, prompt } = params;
  const input: Record<string, unknown> = { prompt };

  if (model.aspectRatios.length > 0) {
    input.aspect_ratio = params.aspectRatio || model.defaultAspectRatio;
  }
  if (model.resolutions.length > 0) {
    input.resolution = params.resolution || model.defaultResolution;
  }

  if (model.kind === 'image') {
    input.num_images = 1;
    input.output_format = 'png';
  }

  return input;
}

export type FalErrorCode =
  | 'FAL_AUTH'
  | 'FAL_ACCOUNT_LOCKED'
  | 'FAL_RATE_LIMIT'
  | 'FAL_PROVIDER'
  | 'FAL_TRANSIENT'
  | 'FAL_NOT_FOUND'
  | 'FAL_BAD_RESPONSE';

/** Where the owner unlocks / tops up a fal.ai account whose balance is exhausted. */
export const FAL_BILLING_URL = 'https://fal.ai/dashboard/billing';

const FAL_ACCOUNT_LOCKED_RE =
  /user is locked|account (?:is )?locked|exhausted balance|insufficient (?:balance|credits?|funds)|top up your balance|balance (?:is )?(?:exhausted|empty|zero|too low)/i;

/**
 * fal.ai returns HTTP 403 {"detail":"User is locked. Reason: Exhausted balance."}
 * when the API key is valid but the account has no balance. That is NOT an
 * invalid key, so callers must show a billing action instead of "bad key".
 */
export function isFalAccountLockedError(rawText: string): boolean {
  return FAL_ACCOUNT_LOCKED_RE.test(String(rawText || ''));
}

export class FalApiError extends Error {
  code: FalErrorCode;
  /** HTTP status to send back to our client. */
  httpStatus: number;
  /** Raw status returned by fal (if any). */
  providerStatus?: number;

  constructor(message: string, httpStatus: number, code: FalErrorCode, providerStatus?: number) {
    super(message);
    this.name = 'FalApiError';
    this.httpStatus = httpStatus;
    this.code = code;
    this.providerStatus = providerStatus;
  }
}

/** Extract a human-readable error from fal's JSON/text error response. */
export function describeFalError(status: number, rawText: string): string {
  let detail = '';
  try {
    const data = JSON.parse(rawText);
    const d = data?.detail ?? data?.error ?? data?.message;
    if (typeof d === 'string') detail = d;
    else if (Array.isArray(d)) {
      detail = d
        .map((item: any) => (typeof item === 'string' ? item : item?.msg || item?.message || JSON.stringify(item)))
        .join('; ');
    } else if (d && typeof d === 'object') {
      detail = d.message || JSON.stringify(d);
    }
  } catch {
    detail = rawText;
  }
  const trimmed = String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (
    status === 402 ||
    ((status === 401 || status === 403) && isFalAccountLockedError(`${trimmed} ${rawText}`))
  ) {
    return (
      `fal.ai account is locked because the fal.ai balance is exhausted — your API key itself is valid. ` +
      `Top up the fal.ai account at ${FAL_BILLING_URL} and try again.` +
      (trimmed ? ` (fal.ai says: ${trimmed})` : '')
    );
  }
  if (status === 401 || status === 403) {
    return 'fal.ai API key is invalid or unauthorized. Update the key in Settings → AI Image & Video.';
  }
  if (status === 429) {
    return `fal.ai rate limit reached. Please wait and try again.${trimmed ? ` (${trimmed})` : ''}`;
  }
  if (status === 422 || status === 400) {
    return `fal.ai rejected the request: ${trimmed || 'invalid input'}`;
  }
  if (status >= 500) {
    return `fal.ai is temporarily unavailable (HTTP ${status}). Please try again.${trimmed ? ` (${trimmed})` : ''}`;
  }
  return `fal.ai error (HTTP ${status}): ${trimmed || 'unknown error'}`;
}

export function classifyHttpError(
  status: number,
  rawText = ''
): { httpStatus: number; code: FalErrorCode } {
  if (status === 402 || ((status === 401 || status === 403) && isFalAccountLockedError(rawText))) {
    return { httpStatus: 402, code: 'FAL_ACCOUNT_LOCKED' };
  }
  if (status === 401 || status === 403) return { httpStatus: 502, code: 'FAL_AUTH' };
  if (status === 429) return { httpStatus: 429, code: 'FAL_RATE_LIMIT' };
  if (status === 404) return { httpStatus: 404, code: 'FAL_NOT_FOUND' };
  if (status >= 500) return { httpStatus: 502, code: 'FAL_TRANSIENT' };
  return { httpStatus: 502, code: 'FAL_PROVIDER' };
}

async function fetchFal(
  url: string,
  apiKey: string,
  init: RequestInit = {},
  timeoutMs = 30000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Key ${apiKey}`,
      ...((init.headers as Record<string, string>) || {}),
    };
    return await fetch(url, { ...init, headers, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new FalApiError('fal.ai request timed out. Please try again.', 504, 'FAL_TRANSIENT');
    }
    throw new FalApiError(`Could not reach fal.ai: ${err?.message || 'network error'}`, 502, 'FAL_TRANSIENT');
  } finally {
    clearTimeout(timer);
  }
}

function isSafeFalUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw) return false;
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:' &&
      (u.hostname === 'fal.run' || u.hostname.endsWith('.fal.run'))
    );
  } catch {
    return false;
  }
}

function queueFallbackUrl(endpointId: string, requestId: string, suffix: 'status' | 'response'): string {
  const req = encodeURIComponent(requestId);
  const base = `https://queue.fal.run/${endpointId}/requests/${req}`;
  return suffix === 'status' ? `${base}/status` : base;
}

export function safeFalQueueUrl(
  raw: unknown,
  endpointId: string,
  requestId: string,
  suffix: 'status' | 'response'
): string {
  return isSafeFalUrl(raw) ? raw : queueFallbackUrl(endpointId, requestId, suffix);
}

export interface FalQueueSubmission {
  requestId: string;
  status: string;
  statusUrl: string;
  responseUrl: string;
  cancelUrl?: string;
  queuePosition: number | null;
}

export async function submitFalJob(
  apiKey: string,
  params: FalGenerationParams
): Promise<FalQueueSubmission> {
  const input = buildFalInput(params);
  const resp = await fetchFal(
    `https://queue.fal.run/${params.model.endpointId}`,
    apiKey,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Keep generated CDN files available for later WhatsApp approval/publishing.
        'X-Fal-Object-Lifecycle-Preference': JSON.stringify({ expiration_duration_seconds: null }),
      },
      body: JSON.stringify(input),
    },
    30000
  );

  const text = await resp.text();
  if (!resp.ok) {
    const { httpStatus, code } = classifyHttpError(resp.status, text);
    throw new FalApiError(describeFalError(resp.status, text), httpStatus, code, resp.status);
  }

  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new FalApiError('fal.ai returned an invalid queue response.', 502, 'FAL_BAD_RESPONSE');
  }

  const requestId = typeof data?.request_id === 'string' ? data.request_id.trim() : '';
  if (!requestId || !/^[A-Za-z0-9_-]{1,200}$/.test(requestId)) {
    throw new FalApiError('fal.ai did not return a valid request id.', 502, 'FAL_BAD_RESPONSE');
  }

  return {
    requestId,
    status: typeof data.status === 'string' ? data.status : 'IN_QUEUE',
    statusUrl: safeFalQueueUrl(data.status_url, params.model.endpointId, requestId, 'status'),
    responseUrl: safeFalQueueUrl(data.response_url, params.model.endpointId, requestId, 'response'),
    cancelUrl: isSafeFalUrl(data.cancel_url) ? data.cancel_url : undefined,
    queuePosition:
      typeof data.queue_position === 'number' && Number.isFinite(data.queue_position)
        ? data.queue_position
        : null,
  };
}

export interface FalJobStatus {
  status: string;
  queuePosition: number | null;
  responseUrl?: string;
  error?: string;
}

export async function getFalJobStatus(apiKey: string, statusUrl: string): Promise<FalJobStatus> {
  const resp = await fetchFal(statusUrl, apiKey, { method: 'GET' }, 25000);
  const text = await resp.text();
  if (!resp.ok) {
    const { httpStatus, code } = classifyHttpError(resp.status, text);
    throw new FalApiError(describeFalError(resp.status, text), httpStatus, code, resp.status);
  }
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new FalApiError('fal.ai returned an invalid status response.', 502, 'FAL_BAD_RESPONSE');
  }
  const status = String(data?.status || '').toUpperCase();
  if (!status) {
    throw new FalApiError('fal.ai status response was missing a status.', 502, 'FAL_BAD_RESPONSE');
  }
  return {
    status,
    queuePosition:
      typeof data.queue_position === 'number' && Number.isFinite(data.queue_position)
        ? data.queue_position
        : null,
    responseUrl: isSafeFalUrl(data.response_url) ? data.response_url : undefined,
    error:
      typeof data?.error === 'string'
        ? data.error
        : typeof data?.detail === 'string'
          ? data.detail
          : undefined,
  };
}

export async function getFalJobResponse(apiKey: string, responseUrl: string): Promise<any> {
  const resp = await fetchFal(responseUrl, apiKey, { method: 'GET' }, 30000);
  const text = await resp.text();
  if (!resp.ok) {
    const { httpStatus, code } = classifyHttpError(resp.status, text);
    throw new FalApiError(describeFalError(resp.status, text), httpStatus, code, resp.status);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new FalApiError('fal.ai returned an invalid output response.', 502, 'FAL_BAD_RESPONSE');
  }
}

export interface FalOutput {
  url: string;
  mimeType: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  fileSize?: number;
}

function numberOrUndefined(...values: unknown[]): number | undefined {
  for (const v of values) {
    const n = typeof v === 'string' ? Number(v) : v;
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return undefined;
}

function mimeForKind(kind: FalModelKind, item: any, url: string): string {
  const provided = String(item?.content_type || item?.mime_type || item?.mimeType || '').trim();
  if (provided && provided.includes('/')) return provided;
  if (kind === 'video') return 'video/mp4';
  const path = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return url.toLowerCase();
    }
  })();
  if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg';
  if (path.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

/** Extract the first real generated media URL + metadata from a fal output payload. */
export function extractFalOutput(data: any, kind: FalModelKind): FalOutput {
  if (!data || typeof data !== 'object') {
    throw new FalApiError('fal.ai returned an empty output.', 502, 'FAL_BAD_RESPONSE');
  }
  const videoItem = data.video ?? data.videos?.[0] ?? data.output?.video ?? data.output?.videos?.[0];
  const imageItem = data.images?.[0] ?? data.image ?? data.output?.images?.[0] ?? data.output?.image;
  const item = kind === 'video' ? videoItem : imageItem;

  const candidates: unknown[] = [
    typeof item === 'string' ? item : undefined,
    typeof item === 'object' && item !== null ? (item as any).url : undefined,
    typeof item === 'object' && item !== null ? (item as any).video_url : undefined,
    typeof item === 'object' && item !== null ? (item as any).image_url : undefined,
    typeof data.video === 'string' ? data.video : undefined,
    typeof data.image === 'string' ? data.image : undefined,
    data.video_url,
    data.image_url,
    data.url,
    data.output?.url,
  ];
  const url = candidates.find(
    (c): c is string => typeof c === 'string' && /^https?:\/\//i.test(c)
  );
  if (!url) {
    throw new FalApiError('fal.ai completed but returned no media URL.', 502, 'FAL_BAD_RESPONSE');
  }

  const metaItem = item && typeof item === 'object' ? item : {};
  return {
    url,
    mimeType: mimeForKind(kind, metaItem, url),
    width: numberOrUndefined(metaItem.width, data.width),
    height: numberOrUndefined(metaItem.height, data.height),
    durationSeconds:
      kind === 'video'
        ? numberOrUndefined(metaItem.duration, data.duration, metaItem.duration_seconds)
        : undefined,
    fileSize: numberOrUndefined(metaItem.file_size, metaItem.size, data.file_size),
  };
}
