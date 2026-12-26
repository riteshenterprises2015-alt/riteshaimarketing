import { describe, it, expect } from 'vitest';
import {
  FAL_BILLING_URL,
  FAL_MODELS,
  FalApiError,
  buildFalInput,
  classifyHttpError,
  describeFalError,
  extractFalOutput,
  getFalModel,
  resolveFalOptions,
  safeFalQueueUrl,
} from '../src/services/fal';

describe('fal.ai model registry', () => {
  it('registers Wan 2.2, LTX Video and Nano Banana models', () => {
    const ids = FAL_MODELS.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(['wan-2.2', 'ltx-video', 'nano-banana', 'nano-banana-pro']));
    expect(getFalModel('wan-2.2')).toMatchObject({
      kind: 'video',
      endpointId: 'fal-ai/wan/v2.2-a14b/text-to-video',
    });
    expect(getFalModel('ltx-video')).toMatchObject({ kind: 'video', endpointId: 'fal-ai/ltx-video' });
    expect(getFalModel('nano-banana')).toMatchObject({ kind: 'image', endpointId: 'fal-ai/nano-banana' });
    expect(getFalModel('missing-model')).toBeUndefined();
  });
});

describe('resolveFalOptions', () => {
  it('applies and validates Wan 2.2 aspect ratio + resolution', () => {
    const model = getFalModel('wan-2.2')!;
    expect(resolveFalOptions(model, undefined, undefined)).toEqual({
      ok: true,
      aspectRatio: '16:9',
      resolution: '720p',
    });
    expect(resolveFalOptions(model, '9:16', '480p')).toEqual({
      ok: true,
      aspectRatio: '9:16',
      resolution: '480p',
    });
    const badAspect = resolveFalOptions(model, '4:3', '720p');
    expect(badAspect.ok).toBe(false);
    const badRes = resolveFalOptions(model, '16:9', '1080p');
    expect(badRes.ok).toBe(false);
  });

  it('rejects unsupported options for LTX Video', () => {
    const model = getFalModel('ltx-video')!;
    expect(resolveFalOptions(model, undefined, undefined)).toEqual({
      ok: true,
      aspectRatio: undefined,
      resolution: undefined,
    });
    expect(resolveFalOptions(model, '16:9', undefined).ok).toBe(false);
    expect(resolveFalOptions(model, undefined, '720p').ok).toBe(false);
  });

  it('supports Nano Banana Pro auto aspect and 4K resolution', () => {
    const model = getFalModel('nano-banana-pro')!;
    expect(resolveFalOptions(model, 'auto', '4K')).toEqual({
      ok: true,
      aspectRatio: 'auto',
      resolution: '4K',
    });
    expect(resolveFalOptions(model, '1:1', '8K').ok).toBe(false);
    expect(resolveFalOptions(getFalModel('nano-banana')!, '1:1', '1K').ok).toBe(false);
  });
});

describe('buildFalInput', () => {
  it('builds Wan 2.2 video input', () => {
    const input = buildFalInput({
      model: getFalModel('wan-2.2')!,
      prompt: 'A product launch video',
      aspectRatio: '9:16',
      resolution: '580p',
    });
    expect(input).toEqual({
      prompt: 'A product launch video',
      aspect_ratio: '9:16',
      resolution: '580p',
    });
  });

  it('builds image input with png + single image', () => {
    const input = buildFalInput({
      model: getFalModel('nano-banana')!,
      prompt: 'Poster',
      aspectRatio: '4:5',
    });
    expect(input).toEqual({
      prompt: 'Poster',
      aspect_ratio: '4:5',
      num_images: 1,
      output_format: 'png',
    });
  });

  it('builds LTX input with prompt only', () => {
    const input = buildFalInput({ model: getFalModel('ltx-video')!, prompt: 'Ocean waves' });
    expect(input).toEqual({ prompt: 'Ocean waves' });
  });
});

describe('extractFalOutput', () => {
  it('extracts video output URL from fal File object', () => {
    const out = extractFalOutput(
      { video: { url: 'https://v3.fal.media/files/abc/out.mp4', content_type: 'video/mp4', width: 1280, height: 720 } },
      'video'
    );
    expect(out.url).toBe('https://v3.fal.media/files/abc/out.mp4');
    expect(out.mimeType).toBe('video/mp4');
    expect(out.width).toBe(1280);
    expect(out.height).toBe(720);
  });

  it('extracts image output URL from images array', () => {
    const out = extractFalOutput(
      { images: [{ url: 'https://v3.fal.media/files/img/out.png', content_type: 'image/png' }] },
      'image'
    );
    expect(out.url).toBe('https://v3.fal.media/files/img/out.png');
    expect(out.mimeType).toBe('image/png');
  });

  it('accepts plain string video URLs', () => {
    const out = extractFalOutput({ video: 'https://fal.media/x.mp4' }, 'video');
    expect(out.url).toBe('https://fal.media/x.mp4');
  });

  it('throws when no output URL exists', () => {
    expect(() => extractFalOutput({ images: [] }, 'image')).toThrow(FalApiError);
    expect(() => extractFalOutput(null, 'video')).toThrow(FalApiError);
  });
});

describe('fal error mapping + queue URL safety', () => {
  it('maps auth and validation errors to actionable messages', () => {
    expect(describeFalError(401, '{"detail":"bad key"}')).toContain('invalid or unauthorized');
    expect(describeFalError(422, '{"detail":[{"msg":"bad aspect"}]}')).toContain('bad aspect');
    expect(describeFalError(500, 'oops')).toContain('temporarily unavailable');
  });

  it('reports a locked/exhausted-balance account as billing, not an invalid key', () => {
    const lockedBody = JSON.stringify({
      detail: 'User is locked. Reason: Exhausted balance. Top up your balance at fal.ai/dashboard/billing.',
    });
    const message = describeFalError(403, lockedBody);
    expect(message).toContain('balance is exhausted');
    expect(message).toContain(FAL_BILLING_URL);
    expect(message).not.toContain('invalid or unauthorized');
    expect(classifyHttpError(403, lockedBody)).toEqual({
      httpStatus: 402,
      code: 'FAL_ACCOUNT_LOCKED',
    });
    // A plain 403 (no locked/balance detail) is still treated as an auth problem.
    expect(classifyHttpError(403, '{"detail":"Forbidden"}')).toEqual({
      httpStatus: 502,
      code: 'FAL_AUTH',
    });
    expect(classifyHttpError(401, '{"detail":"bad key"}').code).toBe('FAL_AUTH');
    expect(classifyHttpError(429, '').code).toBe('FAL_RATE_LIMIT');
    expect(classifyHttpError(503, '').code).toBe('FAL_TRANSIENT');
  });

  it('only trusts fal.run URLs and otherwise builds queue fallback URLs', () => {
    expect(
      safeFalQueueUrl('https://evil.example/x', 'fal-ai/ltx-video', 'req-1', 'status')
    ).toBe('https://queue.fal.run/fal-ai/ltx-video/requests/req-1/status');
    expect(
      safeFalQueueUrl('https://queue.fal.run/fal-ai/ltx-video/requests/req-1', 'fal-ai/ltx-video', 'req-1', 'response')
    ).toBe('https://queue.fal.run/fal-ai/ltx-video/requests/req-1');
  });
});
