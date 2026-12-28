import { describe, it, expect, vi, afterEach } from 'vitest';
import { env } from '../src/config';
import {
  GEMINI_API_KEY_URL,
  GEMINI_DEFAULT_IMAGE_MODEL,
  GEMINI_DEFAULT_TEXT_MODEL,
  GEMINI_IMAGE_MODELS,
  GEMINI_TEXT_MODELS,
  GeminiApiError,
  assertGeminiModelId,
  buildGeminiImageBody,
  buildGeminiTextBody,
  classifyGeminiHttpError,
  describeGeminiError,
  extractGeminiImage,
  extractGeminiText,
  geminiApiBaseUrl,
  geminiDefaultImageModel,
  geminiDefaultTextModel,
  generateGeminiImage,
  generateGeminiText,
  getGeminiImageModel,
  resolveGeminiImageOptions,
  verifyGeminiConnection,
} from '../src/services/gemini';

const SECRET_KEY = 'AIzaSyTEST_SECRET_KEY_1234567890';
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PNG_B64 = PNG_BYTES.toString('base64');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function errorBody(message: string, status = 'INVALID_ARGUMENT', reason = '') {
  return {
    error: {
      code: 400,
      message,
      status,
      details: reason ? [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason }] : [],
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Gemini model registry', () => {
  it('registers text and image models with the documented defaults', () => {
    expect(GEMINI_TEXT_MODELS.map((m) => m.id)).toEqual(
      expect.arrayContaining(['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-helium'])
    );
    expect(GEMINI_IMAGE_MODELS.map((m) => m.id)).toEqual(
      expect.arrayContaining([
        'gemini-nano-banana-3',
        'gemini-nano-banana-2.1',
        'gemini-3.1-flash-image',
        'gemini-3.1-flash-lite-image',
        'gemini-3-pro-image',
        'gemini-2.5-flash-image',
      ])
    );
    expect(GEMINI_DEFAULT_TEXT_MODEL).toBe('gemini-3.5-flash-lite');
    expect(GEMINI_DEFAULT_IMAGE_MODEL).toBe('gemini-3.1-flash-image');
    expect(geminiDefaultTextModel()).toBe('gemini-3.5-flash-lite');
    expect(geminiDefaultImageModel().id).toBe('gemini-3.1-flash-image');
    expect(GEMINI_API_KEY_URL).toBe('https://aistudio.google.com/app/apikey');
    expect(geminiApiBaseUrl()).toBe('https://generativelanguage.googleapis.com');
  });

  it('every Gemini image model is marked provider gemini + kind image', () => {
    for (const m of GEMINI_IMAGE_MODELS) {
      expect(m.provider).toBe('gemini');
      expect(m.kind).toBe('image');
      expect(m.aspectRatios.length).toBeGreaterThan(0);
      expect(m.aspectRatios).toContain(m.defaultAspectRatio);
    }
  });

  it('falls back to the default image model when GEMINI_IMAGE_MODEL is unknown', () => {
    const original = env.GEMINI_IMAGE_MODEL;
    try {
      (env as any).GEMINI_IMAGE_MODEL = 'not-a-real-model';
      expect(geminiDefaultImageModel().id).toBe(GEMINI_DEFAULT_IMAGE_MODEL);
      (env as any).GEMINI_IMAGE_MODEL = 'gemini-nano-banana-3';
      expect(geminiDefaultImageModel().id).toBe('gemini-nano-banana-3');
    } finally {
      (env as any).GEMINI_IMAGE_MODEL = original;
    }
  });

  it('getGeminiImageModel only resolves registered Gemini models', () => {
    expect(getGeminiImageModel('gemini-3.1-flash-image')?.provider).toBe('gemini');
    expect(getGeminiImageModel('nano-banana-pro')).toBeUndefined(); // fal.ai id, not Gemini
    expect(getGeminiImageModel('gemini-nope')).toBeUndefined();
  });

  it('advertises the documented aspect ratios and resolutions per model', () => {
    const nb3 = getGeminiImageModel('gemini-nano-banana-3')!;
    expect(nb3.aspectRatios).toEqual(expect.arrayContaining(['1:4', '4:1', '1:8', '8:1', '21:9']));
    expect(nb3.resolutions).toEqual(['1K', '2K', '4K', '8K']);
    const flash = getGeminiImageModel('gemini-3.1-flash-image')!;
    expect(flash.aspectRatios).toEqual(expect.arrayContaining(['1:4', '8:1']));
    expect(flash.resolutions).toEqual(['0.5K', '1K', '2K', '4K']);
    const lite = getGeminiImageModel('gemini-3.1-flash-lite-image')!;
    expect(lite.resolutions).toEqual(['1K']);
    expect(lite.aspectRatios).toHaveLength(14);
    const pro = getGeminiImageModel('gemini-3-pro-image')!;
    expect(pro.aspectRatios).not.toContain('1:4');
    expect(pro.resolutions).toEqual(['1K', '2K', '4K']);
    const legacy = getGeminiImageModel('gemini-2.5-flash-image')!;
    expect(legacy.resolutions).toEqual([]);
  });
});

describe('resolveGeminiImageOptions', () => {
  it('applies defaults and validates aspect ratio + resolution', () => {
    const flash = getGeminiImageModel('gemini-3.1-flash-image')!;
    expect(resolveGeminiImageOptions(flash, undefined, undefined)).toEqual({
      ok: true,
      aspectRatio: '1:1',
      resolution: '1K',
    });
    expect(resolveGeminiImageOptions(flash, '9:16', '2K')).toEqual({
      ok: true,
      aspectRatio: '9:16',
      resolution: '2K',
    });
    const badAspect = resolveGeminiImageOptions(flash, '7:3', '1K');
    expect(badAspect.ok).toBe(false);
    if (!badAspect.ok) expect(badAspect.error).toContain('supports aspect ratio');
    const badRes = resolveGeminiImageOptions(flash, '1:1', '8K');
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) expect(badRes.error).toContain('supports resolution');
  });

  it('rejects unsupported extended ratios on Nano Banana Pro and any resolution on 2.5 Flash Image', () => {
    const pro = getGeminiImageModel('gemini-3-pro-image')!;
    expect(resolveGeminiImageOptions(pro, '1:4', undefined).ok).toBe(false);
    expect(resolveGeminiImageOptions(pro, '16:9', '4K').ok).toBe(true);
    const legacy = getGeminiImageModel('gemini-2.5-flash-image')!;
    expect(resolveGeminiImageOptions(legacy, '4:5', undefined)).toEqual({
      ok: true,
      aspectRatio: '4:5',
      resolution: undefined,
    });
    expect(resolveGeminiImageOptions(legacy, '4:5', '1K').ok).toBe(false);
  });

  it('rejects 2K/4K/8K for Flash Lite Image and accepts 0.5K only for 3.1 Flash Image', () => {
    const lite = getGeminiImageModel('gemini-3.1-flash-lite-image')!;
    expect(resolveGeminiImageOptions(lite, '1:1', '2K').ok).toBe(false);
    expect(resolveGeminiImageOptions(lite, '1:8', '1K').ok).toBe(true);
    const nb3 = getGeminiImageModel('gemini-nano-banana-3')!;
    expect(resolveGeminiImageOptions(nb3, '1:1', '0.5K').ok).toBe(false);
    expect(resolveGeminiImageOptions(nb3, '1:1', '8K').ok).toBe(true);
  });
});

describe('Gemini request/response builders', () => {
  it('builds a text request body with prompt, system instruction and generationConfig', () => {
    const body = buildGeminiTextBody({ prompt: 'Write 5 hooks', systemInstruction: 'You are a marketer' });
    expect(body).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'Write 5 hooks' }] }],
      systemInstruction: { parts: [{ text: 'You are a marketer' }] },
      generationConfig: { temperature: 0.7, maxOutputTokens: 4096 },
    });
  });

  it('builds an image request body with TEXT+IMAGE modalities and optional imageConfig', () => {
    expect(
      buildGeminiImageBody({ prompt: 'A shop poster', aspectRatio: '4:5', resolution: '2K' })
    ).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'A shop poster' }] }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: '4:5', imageSize: '2K' },
      },
    });
    expect(buildGeminiImageBody({ prompt: 'Only prompt' })).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'Only prompt' }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    });
  });

  it('extracts text and skips thought parts', () => {
    const out = extractGeminiText({
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              { text: 'internal reasoning', thought: true },
              { text: 'Hook one\n' },
              { text: 'Hook two' },
            ],
          },
        },
      ],
      responseId: 'resp-1',
      modelVersion: 'gemini-3.5-flash-lite',
      usageMetadata: { totalTokenCount: 42 },
    });
    expect(out.text).toBe('Hook one\nHook two');
    expect(out.finishReason).toBe('STOP');
    expect(out.responseId).toBe('resp-1');
    expect(out.usage).toEqual({ totalTokenCount: 42 });
  });

  it('returns only non-thought text when thoughts come after the answer', () => {
    const out = extractGeminiText({
      candidates: [{ content: { parts: [{ text: 'Answer', thought: false }, { text: 'thinking', thought: true }] } }],
    });
    expect(out.text).toBe('Answer');
  });

  it.each([
    [{ promptFeedback: { blockReason: 'SAFETY' } }, 'GEMINI_BLOCKED', 422, /blocked this prompt/i],
    [{ candidates: [{ finishReason: 'PROHIBITED_CONTENT', content: { parts: [] } }] }, 'GEMINI_BLOCKED', 422, /blocked the response/i],
    [{ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [] } }] }, 'GEMINI_BAD_RESPONSE', 502, /MAX_TOKENS/],
    [{ candidates: [{ content: { parts: [{ text: '   ' }] } }] }, 'GEMINI_BAD_RESPONSE', 502, /empty response/i],
    [{}, 'GEMINI_BAD_RESPONSE', 502, /empty response/i],
  ])('extractGeminiText rejects unusable responses (%#)', (payload, code, httpStatus, pattern) => {
    try {
      extractGeminiText(payload);
      throw new Error('expected extractGeminiText to throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(GeminiApiError);
      expect(err.code).toBe(code);
      expect(err.httpStatus).toBe(httpStatus);
      expect(err.message).toMatch(pattern);
    }
  });

  it('extracts the first non-thought inline image (inlineData and inline_data) plus text', () => {
    const out = extractGeminiImage({
      candidates: [
        {
          finishReason: 'STOP',
          content: {
            parts: [
              { thought: true, inlineData: { mimeType: 'image/png', data: Buffer.from('thought').toString('base64') } },
              { text: 'Here is your poster.' },
              { inlineData: { mimeType: 'image/png', data: PNG_B64 } },
              { inlineData: { mimeType: 'image/png', data: PNG_B64 } },
            ],
          },
        },
      ],
    });
    expect(out.buffer.equals(PNG_BYTES)).toBe(true);
    expect(out.mimeType).toBe('image/png');
    expect(out.text).toBe('Here is your poster.');

    const snake = extractGeminiImage({
      candidates: [{ content: { parts: [{ inline_data: { mime_type: 'image/jpeg', data: PNG_B64 } }] } }],
    });
    expect(snake.mimeType).toBe('image/jpeg');
    expect(snake.buffer.equals(PNG_BYTES)).toBe(true);
    expect(snake.text).toBeUndefined();
  });

  it('normalizes image/jpg to image/jpeg', () => {
    const out = extractGeminiImage({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/jpg', data: PNG_B64 } }] } }],
    });
    expect(out.mimeType).toBe('image/jpeg');
  });

  it('reports blocked/no-image/unsafe Gemini image responses honestly', () => {
    expect(() => extractGeminiImage({ promptFeedback: { blockReason: 'SAFETY' } })).toThrow(/blocked the image prompt/i);
    try {
      extractGeminiImage({
        candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [{ text: 'cannot draw this' }] } }],
      });
      throw new Error('expected throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(GeminiApiError);
      expect(err.code).toBe('GEMINI_BLOCKED');
      expect(err.httpStatus).toBe(422);
      expect(err.message).toMatch(/cannot draw this/);
    }
    try {
      extractGeminiImage({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'I can only reply with text.' }] } }],
      });
      throw new Error('expected throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(GeminiApiError);
      expect(err.code).toBe('GEMINI_BAD_RESPONSE');
      expect(err.message).toMatch(/did not return an image/i);
      expect(err.message).toMatch(/I can only reply with text/);
    }
    expect(() => extractGeminiImage({ candidates: [] })).toThrow(/returned no image/i);
  });

  it('rejects empty, oversized or unsupported image payloads', () => {
    expect(() =>
      extractGeminiImage({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: '' } }] } }],
      })
    ).toThrow(/no image|empty image/i);
    expect(() =>
      extractGeminiImage({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/gif', data: PNG_B64 } }] } }],
      })
    ).toThrow(/unsupported image type/i);
    expect(() =>
      extractGeminiImage({
        candidates: [
          { content: { parts: [{ inlineData: { mimeType: 'image/png', data: Buffer.alloc(26 * 1024 * 1024).toString('base64') } }] } },
        ],
      })
    ).toThrow(/larger than 25 MB/i);
  });
});

describe('Gemini HTTP error classification + messages', () => {
  it('maps an API-disabled / restricted key 403 to GEMINI_AUTH without leaking the key', () => {
    const body = JSON.stringify(
      errorBody(
        'Generative Language API has not been used in project 12345 before or it is disabled.',
        'PERMISSION_DENIED',
        'SERVICE_DISABLED'
      )
    );
    expect(classifyGeminiHttpError(403, body)).toEqual({ httpStatus: 502, code: 'GEMINI_AUTH' });
    const msg = describeGeminiError(403, body);
    expect(msg).toMatch(/not enabled|restricted/i);
    expect(msg).toContain('Google AI Studio');
    expect(msg).not.toContain(SECRET_KEY);
  });

  it('maps invalid key responses to GEMINI_AUTH even when Google returns 400', () => {
    const body = JSON.stringify(errorBody('API key not valid. Please pass a valid API key.', 'INVALID_ARGUMENT', 'API_KEY_INVALID'));
    expect(classifyGeminiHttpError(400, body)).toEqual({ httpStatus: 502, code: 'GEMINI_AUTH' });
    expect(describeGeminiError(400, body)).toMatch(/invalid, expired or not authorized/i);
    expect(classifyGeminiHttpError(401, '')).toEqual({ httpStatus: 502, code: 'GEMINI_AUTH' });
    expect(classifyGeminiHttpError(403, '{"error":{"message":"Forbidden"}}')).toEqual({
      httpStatus: 502,
      code: 'GEMINI_AUTH',
    });
  });

  it('maps 404/429/400/5xx and unknown errors', () => {
    expect(classifyGeminiHttpError(404, '')).toEqual({ httpStatus: 502, code: 'GEMINI_MODEL_NOT_FOUND' });
    expect(describeGeminiError(404, '')).toMatch(/not found or is not available/i);

    const quota = JSON.stringify(
      errorBody('Quota exceeded for quota metric. Please check your plan and billing details.', 'RESOURCE_EXHAUSTED')
    );
    expect(classifyGeminiHttpError(429, quota)).toEqual({ httpStatus: 429, code: 'GEMINI_RATE_LIMIT' });
    const quotaMsg = describeGeminiError(429, quota);
    expect(quotaMsg).toMatch(/rate limit reached/i);
    expect(quotaMsg).toMatch(/billing/i);
    const plainQuotaMsg = describeGeminiError(429, errorBody('Too many requests', 'RESOURCE_EXHAUSTED'));
    expect(plainQuotaMsg).not.toMatch(/billing/i);

    const bad = JSON.stringify(errorBody('Invalid JSON payload received. Unknown name "foo".', 'INVALID_ARGUMENT'));
    expect(classifyGeminiHttpError(400, bad)).toEqual({ httpStatus: 400, code: 'GEMINI_BAD_REQUEST' });
    expect(describeGeminiError(400, bad)).toMatch(/rejected the request.*Unknown name "foo"/i);

    expect(classifyGeminiHttpError(503, '')).toEqual({ httpStatus: 502, code: 'GEMINI_TRANSIENT' });
    expect(describeGeminiError(503, '')).toMatch(/temporarily unavailable/i);
    expect(classifyGeminiHttpError(418, 'teapot')).toEqual({ httpStatus: 502, code: 'GEMINI_PROVIDER' });
  });

  it('explains a zero-quota / free-tier 429 as a billing block, not a retry-later rate limit', () => {
    const zeroQuotaBody = JSON.stringify(
      errorBody(
        "You exceeded your current quota, please check your plan and billing details. * Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-3.1-flash-image, description: Generate content requests per minute limit exceeded on Free Tier.",
        'RESOURCE_EXHAUSTED'
      )
    );
    const msg = describeGeminiError(429, zeroQuotaBody);
    expect(msg).toMatch(/quota\/rate limit reached/i);
    expect(msg).toMatch(/limit 0/i);
    expect(msg).toMatch(/waiting will not help/i);
    expect(msg).toMatch(/billing/i);
    expect(msg).toMatch(/Free Tier/i);
  });

  it('validates model ids before building request paths', () => {
    expect(assertGeminiModelId(' gemini-3.5-flash-lite ')).toBe('gemini-3.5-flash-lite');
    expect(() => assertGeminiModelId('../models?key=x')).toThrow(GeminiApiError);
    expect(() => assertGeminiModelId('')).toThrow(GeminiApiError);
  });
});

describe('generateGeminiText (mocked fetch)', () => {
  it('calls generateContent with header auth and returns the text', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                { text: 'thinking...', thought: true },
                { text: '1. GST billing made easy' },
              ],
            },
          },
        ],
        modelVersion: 'gemini-3.5-flash-lite',
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await generateGeminiText({
      apiKey: `  ${SECRET_KEY}  `,
      prompt: 'Write hooks for MargERP',
      systemInstruction: 'You are an expert marketer',
      temperature: 0.4,
      maxOutputTokens: 512,
    });

    expect(result.text).toBe('1. GST billing made easy');
    expect(result.model).toBe('gemini-3.5-flash-lite');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as any[];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
    );
    expect(url).not.toContain(SECRET_KEY);
    expect(init.method).toBe('POST');
    expect(init.headers['x-goog-api-key']).toBe(SECRET_KEY);
    expect(init.headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(init.body);
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'Write hooks for MargERP' }] }]);
    expect(body.systemInstruction).toEqual({ parts: [{ text: 'You are an expert marketer' }] });
    expect(body.generationConfig).toEqual({ temperature: 0.4, maxOutputTokens: 512 });
  });

  it('honours a custom model and GEMINI_BASE_URL env', async () => {
    const original = env.GEMINI_BASE_URL;
    try {
      (env as any).GEMINI_BASE_URL = 'https://gemini-proxy.example.test/';
      const fetchMock = vi.fn(async () => jsonResponse({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }));
      vi.stubGlobal('fetch', fetchMock);
      await generateGeminiText({ apiKey: SECRET_KEY, model: 'gemini-3.8-flash', prompt: 'hi' });
      expect((fetchMock.mock.calls[0] as any[])[0]).toBe(
        'https://gemini-proxy.example.test/v1beta/models/gemini-3.8-flash:generateContent'
      );
    } finally {
      (env as any).GEMINI_BASE_URL = original;
    }
  });

  it('throws GEMINI_NOT_CONFIGURED without calling fetch when key is empty', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(generateGeminiText({ apiKey: '   ', prompt: 'hi' })).rejects.toMatchObject({
      code: 'GEMINI_NOT_CONFIGURED',
      httpStatus: 503,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps a Google 400 invalid-key response to GeminiApiError (no key leak)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(errorBody('API key not valid. Please pass a valid API key.', 'INVALID_ARGUMENT', 'API_KEY_INVALID'), 400)
      )
    );
    try {
      await generateGeminiText({ apiKey: SECRET_KEY, prompt: 'hi' });
      throw new Error('expected throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(GeminiApiError);
      expect(err.code).toBe('GEMINI_AUTH');
      expect(err.httpStatus).toBe(502);
      expect(err.providerStatus).toBe(400);
      expect(err.message).toMatch(/invalid, expired or not authorized/i);
      expect(err.message).not.toContain(SECRET_KEY);
    }
  });

  it('maps 404 to GEMINI_MODEL_NOT_FOUND and 429 to GEMINI_RATE_LIMIT', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(errorBody('models/foo is not found for API version v1beta', 'NOT_FOUND'), 404))
    );
    await expect(generateGeminiText({ apiKey: SECRET_KEY, model: 'gemini-x', prompt: 'hi' })).rejects.toMatchObject({
      code: 'GEMINI_MODEL_NOT_FOUND',
      httpStatus: 502,
      providerStatus: 404,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(errorBody('Quota exceeded', 'RESOURCE_EXHAUSTED'), 429))
    );
    await expect(generateGeminiText({ apiKey: SECRET_KEY, prompt: 'hi' })).rejects.toMatchObject({
      code: 'GEMINI_RATE_LIMIT',
      httpStatus: 429,
      providerStatus: 429,
    });
  });

  it('maps invalid JSON and network / timeout errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>oops</html>', { status: 200 })));
    await expect(generateGeminiText({ apiKey: SECRET_KEY, prompt: 'hi' })).rejects.toMatchObject({
      code: 'GEMINI_BAD_RESPONSE',
      httpStatus: 502,
    });

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    await expect(generateGeminiText({ apiKey: SECRET_KEY, prompt: 'hi' })).rejects.toMatchObject({
      code: 'GEMINI_TRANSIENT',
      httpStatus: 502,
    });

    const abort = new Error('aborted');
    abort.name = 'AbortError';
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(abort)));
    await expect(generateGeminiText({ apiKey: SECRET_KEY, prompt: 'hi' })).rejects.toMatchObject({
      code: 'GEMINI_TRANSIENT',
      httpStatus: 504,
    });
  });
});

describe('generateGeminiImage (mocked fetch)', () => {
  it('posts responseModalities + imageConfig and returns decoded image bytes', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                { text: 'prompt thoughts', thought: true },
                { inlineData: { mimeType: 'image/png', data: PNG_B64 } },
                { text: 'Poster ready.' },
              ],
            },
          },
        ],
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    const model = getGeminiImageModel('gemini-3.1-flash-image')!;
    const result = await generateGeminiImage({
      apiKey: SECRET_KEY,
      model,
      prompt: 'MargERP diwali offer poster',
      aspectRatio: '4:5',
      resolution: '2K',
    });

    expect(result.buffer.equals(PNG_BYTES)).toBe(true);
    expect(result.mimeType).toBe('image/png');
    expect(result.text).toBe('Poster ready.');
    expect(result.model).toBe('gemini-3.1-flash-image');

    const [url, init] = fetchMock.mock.calls[0] as any[];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent'
    );
    expect(init.method).toBe('POST');
    expect(init.headers['x-goog-api-key']).toBe(SECRET_KEY);
    const body = JSON.parse(init.body);
    expect(body.generationConfig).toEqual({
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: { aspectRatio: '4:5', imageSize: '2K' },
    });
    expect(body.generationConfig.maxOutputTokens).toBeUndefined();
  });

  it('omits imageConfig when no aspect ratio or resolution is given', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG_B64 } }] } }] })
    );
    vi.stubGlobal('fetch', fetchMock);
    const model = getGeminiImageModel('gemini-2.5-flash-image')!;
    await generateGeminiImage({ apiKey: SECRET_KEY, model, prompt: 'A poster' });
    const body = JSON.parse((fetchMock.mock.calls[0] as any[])[1].body);
    expect(body.generationConfig).toEqual({ responseModalities: ['TEXT', 'IMAGE'] });
  });

  it('throws GEMINI_NOT_CONFIGURED when no key is given', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      generateGeminiImage({ apiKey: '', model: getGeminiImageModel('gemini-3.1-flash-image')!, prompt: 'x' })
    ).rejects.toMatchObject({ code: 'GEMINI_NOT_CONFIGURED', httpStatus: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces a Google 403 (API disabled) as GEMINI_AUTH', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          errorBody('Generative Language API has not been used in project 999 before or it is disabled.', 'PERMISSION_DENIED', 'SERVICE_DISABLED'),
          403
        )
      )
    );
    await expect(
      generateGeminiImage({
        apiKey: SECRET_KEY,
        model: getGeminiImageModel('gemini-nano-banana-3')!,
        prompt: 'x',
      })
    ).rejects.toMatchObject({ code: 'GEMINI_AUTH', httpStatus: 502, providerStatus: 403 });
  });
});

describe('verifyGeminiConnection (mocked fetch)', () => {
  it('returns a failed checklist and makes no request without a key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await verifyGeminiConnection({ apiKey: '' });
    expect(res.ok).toBe(false);
    expect(res.keyValid).toBe(false);
    expect(res.checks.map((c) => c.id)).toEqual(['key', 'text_model', 'image_model']);
    expect(res.checks.every((c) => c.ok === false)).toBe(true);
    expect(res.error).toMatch(/no gemini api key/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('passes key + live text generation + live image generation checks on success', async () => {
    const fetchMock = vi.fn(async (url: any, init: any) => {
      expect(init.headers['x-goog-api-key']).toBe(SECRET_KEY);
      const u = String(url);
      if (u.includes('/models?pageSize=1')) {
        return jsonResponse({ models: [{ name: 'models/gemini-3.5-flash-lite' }] });
      }
      if (u.endsWith('/models/gemini-3.5-flash-lite:generateContent')) {
        const body = JSON.parse(String(init.body));
        expect(body.generationConfig.maxOutputTokens).toBe(512);
        expect(body.contents[0].parts[0].text).toMatch(/reply/i);
        return jsonResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'OK' }] } }] });
      }
      if (u.endsWith('/models/gemini-3.1-flash-image:generateContent')) {
        const body = JSON.parse(String(init.body));
        expect(body.generationConfig.responseModalities).toEqual(['TEXT', 'IMAGE']);
        expect(body.generationConfig.imageConfig).toEqual({ aspectRatio: '1:1' });
        return jsonResponse({
          candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG_B64 } }] } }],
        });
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await verifyGeminiConnection({
      apiKey: SECRET_KEY,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
    expect(res.ok).toBe(true);
    expect(res.keyValid).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.checks).toHaveLength(3);
    expect(res.checks.every((c) => c.ok)).toBe(true);
    expect(res.checks[0].detail).toContain('accepted');
    expect(res.checks[1].detail).toMatch(/live text generation succeeded/i);
    expect(res.checks[2].detail).toMatch(/live image generation succeeded/i);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const urls = fetchMock.mock.calls.map((c: any[]) => String(c[0]));
    expect(urls[0]).toBe('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1');
    expect(urls[1]).toContain('/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(urls[2]).toContain('/v1beta/models/gemini-3.1-flash-image:generateContent');
    expect(JSON.stringify(res)).not.toContain(SECRET_KEY);
  });

  it('stops after an invalid key and marks the model checks skipped', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(errorBody('API key not valid. Please pass a valid API key.', 'INVALID_ARGUMENT', 'API_KEY_INVALID'), 400)
    );
    vi.stubGlobal('fetch', fetchMock);
    const res = await verifyGeminiConnection({
      apiKey: SECRET_KEY,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
    expect(res.ok).toBe(false);
    expect(res.keyValid).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.checks[0].ok).toBe(false);
    expect(res.checks[0].detail).toMatch(/invalid, expired or not authorized/i);
    expect(res.checks[1].detail).toMatch(/skipped/i);
    expect(res.checks[2].detail).toMatch(/skipped/i);
    expect(res.error).toMatch(/invalid, expired or not authorized/i);
    expect(JSON.stringify(res)).not.toContain(SECRET_KEY);
  });

  it('fails honestly when one model is not available (404) while the key is valid', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/models?pageSize=1')) return jsonResponse({ models: [] });
        if (u.endsWith('/models/gemini-3.5-flash-lite:generateContent')) {
          return jsonResponse({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] });
        }
        return jsonResponse(
          { error: { code: 404, message: 'models/gemini-3.1-flash-image is not found', status: 'NOT_FOUND' } },
          404
        );
      })
    );
    const res = await verifyGeminiConnection({
      apiKey: SECRET_KEY,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
    expect(res.ok).toBe(false);
    expect(res.keyValid).toBe(true);
    expect(res.checks[0].ok).toBe(true);
    expect(res.checks[1].ok).toBe(true);
    expect(res.checks[2].ok).toBe(false);
    expect(res.checks[2].detail).toMatch(/model was not found/i);
    expect(res.error).toMatch(/Text generation works/i);
    expect(res.error).toMatch(/image generation failed/i);
    expect(res.error).toMatch(/not found/i);
  });

  it('reports partial verification honestly when text works but image hits zero free-tier quota (429)', async () => {
    const freeTierBody = {
      error: {
        code: 429,
        message:
          'You exceeded your current quota, please check your plan and billing details. * Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-3.1-flash-image, description: Generate content requests per minute limit exceeded on Free Tier.',
        status: 'RESOURCE_EXHAUSTED',
        details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'RATE_LIMIT_EXCEEDED' }],
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/models?pageSize=1')) return jsonResponse({ models: [] });
        if (u.endsWith('/models/gemini-3.5-flash-lite:generateContent')) {
          return jsonResponse({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] });
        }
        return jsonResponse(freeTierBody, 429);
      })
    );
    const res = await verifyGeminiConnection({
      apiKey: SECRET_KEY,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
    expect(res.ok).toBe(false);
    expect(res.keyValid).toBe(true);
    expect(res.checks[1].ok).toBe(true);
    expect(res.checks[2].ok).toBe(false);
    expect(res.checks[2].detail).toMatch(/rate limit reached/i);
    expect(res.checks[2].detail).toMatch(/limit 0/i);
    expect(res.checks[2].detail).toMatch(/waiting will not help/i);
    expect(res.checks[2].detail).toMatch(/billing/i);
    expect(res.error).toMatch(/Text generation works/i);
    expect(res.error).toMatch(/image generation failed/i);
    expect(JSON.stringify(res)).not.toContain(SECRET_KEY);
  });

  it('reports partial verification honestly when image works but text generation fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: any) => {
        const u = String(url);
        if (u.includes('/models?pageSize=1')) return jsonResponse({ models: [] });
        if (u.endsWith('/models/gemini-3.1-flash-image:generateContent')) {
          return jsonResponse({
            candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG_B64 } }] } }],
          });
        }
        return jsonResponse(errorBody('Too many requests', 'RESOURCE_EXHAUSTED'), 429);
      })
    );
    const res = await verifyGeminiConnection({
      apiKey: SECRET_KEY,
      textModel: 'gemini-3.5-flash-lite',
      imageModel: 'gemini-3.1-flash-image',
    });
    expect(res.ok).toBe(false);
    expect(res.checks[1].ok).toBe(false);
    expect(res.checks[2].ok).toBe(true);
    expect(res.error).toMatch(/Image generation works/i);
    expect(res.error).toMatch(/text generation failed/i);
  });

  it('reports a network failure on the key check without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    const res = await verifyGeminiConnection({ apiKey: SECRET_KEY });
    expect(res.ok).toBe(false);
    expect(res.keyValid).toBe(false);
    expect(res.checks[0].detail).toMatch(/could not reach gemini/i);
  });
});
