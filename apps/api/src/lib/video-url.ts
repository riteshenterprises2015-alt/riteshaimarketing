/**
 * URL helpers for video media detection. YouTube Shorts / watch / youtu.be /
 * embed / live pages and Vimeo pages are playable videos even though their URL
 * has no .mp4 extension, so they must never be classified or rendered as images.
 */
export function isKnownVideoPageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    const host = u.hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/^m\./, '')
      .replace(/^music\./, '');
    if (host === 'youtu.be') {
      return /^\/[A-Za-z0-9_-]{6,}/.test(u.pathname);
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch' && u.searchParams.get('v')) return true;
      return /^\/(shorts|embed|live|v)\/[A-Za-z0-9_-]{6,}/.test(u.pathname);
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      return /^\/(video\/)?\d+/.test(u.pathname);
    }
    return false;
  } catch {
    return false;
  }
}
