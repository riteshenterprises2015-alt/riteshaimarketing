'use client';

import { useEffect, useState } from 'react';
import { Film, Image as ImageIcon, ExternalLink, AlertTriangle, Play } from 'lucide-react';
import { resolveMediaUrl } from '@/lib/api';

export interface MediaLike {
  id: string;
  mediaType?: string | null;
  fileUrl?: string | null;
  provider?: string | null;
  filePath?: string | null;
  mimeType?: string | null;
  isUploaded?: boolean | null;
  originalName?: string | null;
  status?: string | null;
  width?: number | null;
  height?: number | null;
  updatedAt?: string | null;
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|ogv)(\?|#|$)/i;

/** Extract the YouTube video id from shorts / watch / youtu.be / embed / live URLs. */
export function getYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/^m\./, '')
      .replace(/^music\./, '');
    let id = '';
    if (host === 'youtu.be') {
      id = u.pathname.split('/')[1] || '';
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') {
        id = u.searchParams.get('v') || '';
      } else {
        const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([A-Za-z0-9_-]{6,})/);
        if (m) id = m[2];
      }
    }
    return /^[A-Za-z0-9_-]{6,}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Extract the numeric id from vimeo.com / player.vimeo.com URLs. */
export function getVimeoVideoId(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = u.pathname.match(/^\/(?:video\/)?(\d+)/);
      if (m) return m[1];
    }
    return null;
  } catch {
    return null;
  }
}

/** True for YouTube / Vimeo page URLs that must be embedded, not shown as an image. */
export function isEmbedVideoUrl(url?: string | null): boolean {
  return !!(getYouTubeVideoId(url) || getVimeoVideoId(url));
}

/** Resolve the real playable/viewable URL for an uploaded or external media row. */
export function resolveMediaSrc(media?: MediaLike | null): string {
  if (!media) return '';
  const provider = String(media.provider || '').toLowerCase();
  const storedInDb =
    media.isUploaded === true ||
    provider === 'upload' ||
    String(media.filePath || '').startsWith('db:');
  if (storedInDb) {
    return resolveMediaUrl(`/api/media/public/${media.id}`);
  }
  return resolveMediaUrl(media.fileUrl || '');
}

export function isVideoMedia(media?: MediaLike | null): boolean {
  if (!media) return false;
  const type = String(media.mediaType || '').toUpperCase();
  const mime = String(media.mimeType || '').toLowerCase();
  const url = String(media.fileUrl || '');
  if (type === 'VIDEO') return true;
  if (mime.startsWith('video/')) return true;
  if (VIDEO_EXT_RE.test(url)) return true;
  if (isEmbedVideoUrl(url)) return true;
  return false;
}

interface ContentMediaProps {
  media?: MediaLike | null;
  /** full = content detail / mockup, mock = inside platform preview card, thumb = compact list tile, fill = sized wrapper thumbnail */
  variant?: 'full' | 'mock' | 'thumb' | 'fill';
  className?: string;
  alt?: string;
  /** Hide caption/link fallback text; used inside thumbnails */
  silentFallback?: boolean;
}

/**
 * Renders an image or video properly (never cropped: object-contain) and
 * shows a clear "open original" fallback when the remote file cannot load.
 */
export default function ContentMedia({
  media,
  variant = 'full',
  className = '',
  alt,
  silentFallback = false,
}: ContentMediaProps) {
  const [failed, setFailed] = useState(false);
  const src = resolveMediaSrc(media);
  const mediaKey = `${media?.id || ''}:${media?.fileUrl || ''}:${media?.updatedAt || ''}`;

  useEffect(() => {
    setFailed(false);
  }, [mediaKey]);

  if (!media) return null;
  const video = isVideoMedia(media);
  const label = alt || media.originalName || (video ? 'Video preview' : 'Image preview');

  const base =
    variant === 'thumb'
      ? `h-16 w-16 rounded-md border border-slate-200 object-cover bg-slate-100 ${className}`
      : variant === 'fill'
      ? `block w-full h-full object-contain ${video ? 'bg-black' : 'bg-slate-50'} ${className}`
      : variant === 'mock'
      ? `block w-full max-h-[360px] ${
          video ? 'bg-black object-contain' : 'bg-slate-100 object-contain'
        } ${className}`
      : `block w-full max-h-[460px] rounded-md border border-slate-200 ${
          video ? 'bg-black object-contain' : 'bg-slate-50 object-contain'
        } ${className}`;

  if (!src) {
    if (silentFallback) return null;
    return (
      <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">
        Media URL missing.
      </div>
    );
  }

  if (failed) {
    if (variant === 'thumb' || variant === 'fill') {
      return (
        <div className={`${base} flex items-center justify-center text-slate-400`} title="Media could not load">
          {video ? <Film className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
        </div>
      );
    }
    return (
      <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">
              {video ? 'Video' : 'Image'} preview is not loading here. The file may be private, removed or in an unsupported format.
            </p>
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline break-all"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" /> Open original file
            </a>
          </div>
        </div>
      </div>
    );
  }

  const youtubeId = getYouTubeVideoId(media.fileUrl);
  const vimeoId = youtubeId ? null : getVimeoVideoId(media.fileUrl);
  if (youtubeId || vimeoId) {
    if (variant === 'thumb') {
      return (
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          title="Open video"
          className={`${base} relative flex items-center justify-center overflow-hidden bg-slate-900`}
        >
          {youtubeId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`}
              alt={label}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          ) : (
            <Film className="w-5 h-5 text-white" />
          )}
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center">
              <Play className="w-3 h-3" />
            </span>
          </span>
        </a>
      );
    }
    const embedUrl = youtubeId
      ? `https://www.youtube-nocookie.com/embed/${youtubeId}?playsinline=1&rel=0`
      : `https://player.vimeo.com/video/${vimeoId}?playsinline=1`;
    const wrapperClass =
      variant === 'mock'
        ? `block w-full bg-black overflow-hidden ${className}`
        : variant === 'fill'
          ? `block w-full h-full bg-black overflow-hidden ${className}`
          : `block w-full rounded-md border border-slate-200 bg-black overflow-hidden ${className}`;
    const frameClass =
      variant === 'fill'
        ? 'block w-full h-full min-h-[180px] bg-black'
        : 'block w-full aspect-video max-h-[420px] bg-black';
    return (
      <div className={wrapperClass}>
        <iframe
          key={embedUrl}
          src={embedUrl}
          title={label}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className={frameClass}
        />
      </div>
    );
  }

  if (video) {
    return (
      <video
        key={src}
        src={src}
        controls={variant !== 'thumb'}
        playsInline
        preload="metadata"
        onError={() => setFailed(true)}
        className={base}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={src}
      alt={label}
      loading="lazy"
      onError={() => setFailed(true)}
      className={base}
    />
  );
}
