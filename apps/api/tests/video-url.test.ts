import { describe, it, expect } from 'vitest';
import { isKnownVideoPageUrl } from '../src/lib/video-url';

describe('isKnownVideoPageUrl', () => {
  it('detects YouTube Shorts, watch, youtu.be, embed and live URLs', () => {
    expect(isKnownVideoPageUrl('https://www.youtube.com/shorts/rwpqiM59znk')).toBe(true);
    expect(isKnownVideoPageUrl('https://youtube.com/shorts/rwpqiM59znk?feature=share')).toBe(true);
    expect(isKnownVideoPageUrl('https://www.youtube.com/watch?v=rwpqiM59znk')).toBe(true);
    expect(isKnownVideoPageUrl('https://m.youtube.com/watch?v=rwpqiM59znk&t=10s')).toBe(true);
    expect(isKnownVideoPageUrl('https://youtu.be/rwpqiM59znk')).toBe(true);
    expect(isKnownVideoPageUrl('https://www.youtube.com/embed/rwpqiM59znk')).toBe(true);
    expect(isKnownVideoPageUrl('https://www.youtube.com/live/rwpqiM59znk')).toBe(true);
  });

  it('detects Vimeo video URLs', () => {
    expect(isKnownVideoPageUrl('https://vimeo.com/123456789')).toBe(true);
    expect(isKnownVideoPageUrl('https://player.vimeo.com/video/123456789')).toBe(true);
  });

  it('does not classify image URLs or YouTube channel/search pages as videos', () => {
    expect(isKnownVideoPageUrl('https://cdn.example.com/banner.jpg')).toBe(false);
    expect(isKnownVideoPageUrl('https://www.youtube.com/@riteshenterprises')).toBe(false);
    expect(isKnownVideoPageUrl('https://www.youtube.com/results?search_query=test')).toBe(false);
    expect(isKnownVideoPageUrl('not a url')).toBe(false);
    expect(isKnownVideoPageUrl(null)).toBe(false);
  });
});
