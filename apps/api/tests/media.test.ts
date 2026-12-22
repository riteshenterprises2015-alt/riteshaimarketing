import { describe, it, expect } from 'vitest';
import { mediaService } from '../src/services/media';

describe('Media Generation Service', () => {
  it('mediaService is initialized', () => {
    expect(mediaService).toBeDefined();
    expect(typeof mediaService.generate).toBe('function');
    expect(typeof mediaService.isMock).toBe('function');
  });

  it('runs in mock mode in dev', () => {
    expect(mediaService.isMock()).toBe(true);
  });

  it('generates mock image with real file URL', async () => {
    const result = await mediaService.generate({
      contentItemId: 'test-item-1',
      kind: 'image',
      prompt: 'MargERP billing software on computer screen',
    });

    expect(result.mock).toBe(true);
    expect(result.kind).toBe('image');
    expect(result.status).toBe('ready');
    expect(result.fileUrl).toBeDefined();
    expect(result.fileUrl.length).toBeGreaterThan(0);
    // Real-file rule: ready status must have a real file URL
    if (result.status === 'ready') {
      expect(result.fileUrl).toContain('http');
    }
  });

  it('generates mock video with real file URL', async () => {
    const result = await mediaService.generate({
      contentItemId: 'test-item-2',
      kind: 'video',
      prompt: 'Shop owner using MargERP software',
    });

    expect(result.mock).toBe(true);
    expect(result.kind).toBe('video');
    expect(result.status).toBe('ready');
    expect(result.fileUrl).toBeDefined();
    expect(result.fileUrl.length).toBeGreaterThan(0);
    // Video must have a real .mp4 URL when ready
    if (result.status === 'ready') {
      expect(result.fileUrl).toMatch(/\.mp4|\.mov/);
    }
  });

  it('generates mock voiceover', async () => {
    const result = await mediaService.generate({
      contentItemId: 'test-item-3',
      kind: 'voiceover',
      script: 'Welcome to MargERP billing automation',
    });

    expect(result.mock).toBe(true);
    expect(result.kind).toBe('voiceover');
    expect(result.status).toBe('ready');
    expect(result.fileUrl).toBeDefined();
  });

  it('generates subtitles locally', async () => {
    const result = await mediaService.generate({
      contentItemId: 'test-item-4',
      kind: 'subtitle',
      script: 'Scene 1: Billing problem.\nScene 2: MargERP solution.\nScene 3: Happy customer.',
      subtitleFormat: 'srt',
    });

    expect(result.kind).toBe('subtitle');
    expect(result.status).toBe('ready');
    expect(result.fileUrl).toBeDefined();
    expect(result.mimeType).toContain('subrip');
  });

  it('generates thumbnail', async () => {
    const result = await mediaService.generate({
      contentItemId: 'test-item-5',
      kind: 'thumbnail',
      prompt: 'YouTube thumbnail for MargERP software',
      width: 1280,
      height: 720,
    });

    expect(result.kind).toBe('thumbnail');
    expect(result.status).toBe('ready');
    expect(result.fileUrl).toBeDefined();
    expect(result.width).toBe(1280);
    expect(result.height).toBe(720);
  });
});
