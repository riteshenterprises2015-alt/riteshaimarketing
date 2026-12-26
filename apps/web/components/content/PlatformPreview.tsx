'use client';

import { useState, type ReactNode } from 'react';
import {
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  ThumbsUp,
  Share2,
  MoreHorizontal,
  Play,
  ExternalLink,
  Globe,
  Pencil,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Film,
  Image as ImageIcon,
  Link2,
  Repeat2,
  Check,
} from 'lucide-react';
import ContentMedia, { isVideoMedia } from './ContentMedia';
import {
  TONE_CLASSES,
  accountForPlatform,
  formatDateTime,
  getPlatformText,
  getPrimaryMedia,
  latestVersionOf,
  orderedPlatforms,
  previewStatusFor,
  withTargetUrl,
  type PlatformStatus,
  type PreviewAccount,
  type PreviewItem,
  type PreviewMedia,
  type PreviewPlatform,
  type PreviewVersion,
} from '@/lib/content-preview';

export type QuickEditPatch = Record<string, any>;
export type QuickEditHandler = (patch: QuickEditPatch) => Promise<void> | void;

const PLATFORM_CHROME: Record<
  string,
  { label: string; short: string; badgeText: string; badgeClass: string; sub: string }
> = {
  facebook: {
    label: 'Facebook Page',
    short: 'Facebook',
    badgeText: 'f',
    badgeClass: 'bg-[#1877F2] text-white',
    sub: 'Feed post preview',
  },
  instagram: {
    label: 'Instagram',
    short: 'Instagram',
    badgeText: 'IG',
    badgeClass: 'bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 text-white',
    sub: 'Feed / Reel preview',
  },
  youtube: {
    label: 'YouTube',
    short: 'YouTube',
    badgeText: 'YT',
    badgeClass: 'bg-[#FF0000] text-white',
    sub: 'Video post preview',
  },
  linkedin: {
    label: 'LinkedIn',
    short: 'LinkedIn',
    badgeText: 'in',
    badgeClass: 'bg-[#0A66C2] text-white',
    sub: 'Feed post preview',
  },
  google_ads: {
    label: 'Google Ads',
    short: 'Google Ads',
    badgeText: 'G',
    badgeClass: 'bg-white text-[#1a73e8] border border-slate-300',
    sub: 'Search / Display ad preview',
  },
  meta_ads: {
    label: 'Meta Ads',
    short: 'Meta Ads',
    badgeText: 'M',
    badgeClass: 'bg-[#0866FF] text-white',
    sub: 'Sponsored feed ad preview',
  },
};

function chromeFor(platform: string) {
  return (
    PLATFORM_CHROME[platform] || {
      label: platform.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      short: platform,
      badgeText: platform.slice(0, 2).toUpperCase(),
      badgeClass: 'bg-slate-700 text-white',
      sub: 'Preview',
    }
  );
}

export function PlatformBadge({ platform, size = 'md' }: { platform: string; size?: 'sm' | 'md' }) {
  const chrome = chromeFor(platform);
  return (
    <span
      className={`${size === 'sm' ? 'w-5 h-5 text-[9px] rounded' : 'w-7 h-7 text-[11px] rounded-md'} inline-flex items-center justify-center font-bold shrink-0 ${chrome.badgeClass}`}
      title={chrome.label}
    >
      {chrome.badgeText}
    </span>
  );
}

export function StatusPill({ status }: { status: PlatformStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${TONE_CLASSES[status.tone]}`}
    >
      {status.key === 'live' ? (
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-green-600" />
        </span>
      ) : status.key === 'pending' ? (
        <Clock className="w-3 h-3" />
      ) : status.key === 'approved' || status.key === 'approved_scheduled' || status.key === 'approved_due' ? (
        <CheckCircle2 className="w-3 h-3" />
      ) : status.key === 'failed' || status.key === 'rejected' ? (
        <AlertTriangle className="w-3 h-3" />
      ) : null}
      {status.label}
    </span>
  );
}

function AccountAvatar({
  account,
  name,
  size = 'md',
}: {
  account?: PreviewAccount | null;
  name: string;
  size?: 'xs' | 'sm' | 'md';
}) {
  const [broken, setBroken] = useState(false);
  const dims =
    size === 'xs'
      ? 'w-5 h-5 text-[9px]'
      : size === 'sm'
      ? 'w-7 h-7 text-[10px]'
      : 'w-9 h-9 text-xs';
  if (account?.profilePictureUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={account.profilePictureUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`${dims} rounded-full object-cover border border-slate-200 shrink-0`}
      />
    );
  }
  return (
    <span
      className={`${dims} rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 text-white font-bold flex items-center justify-center shrink-0`}
    >
      {(name || 'R').trim().charAt(0).toUpperCase() || 'R'}
    </span>
  );
}

function EmptyMedia({ label, icon }: { label: string; icon?: 'video' | 'image' }) {
  return (
    <div className="w-full min-h-[130px] max-h-[220px] bg-slate-50 border border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400 text-xs gap-1.5 p-4 text-center">
      {icon === 'video' ? <Film className="w-7 h-7" /> : <ImageIcon className="w-7 h-7" />}
      <span>{label}</span>
    </div>
  );
}

function FacebookMock({
  item,
  version,
  media,
  account,
}: {
  item: PreviewItem;
  version: PreviewVersion | null;
  media: PreviewMedia | null;
  account: PreviewAccount | null;
}) {
  const pres = getPlatformText('facebook', version, item);
  const name = account?.accountName || 'Ritesh Enterprises';
  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="p-3 flex items-center gap-2">
        <AccountAvatar account={account} name={name} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">{name}</p>
          <p className="text-[11px] text-slate-500 flex items-center gap-1">
            Just now · <Globe className="w-3 h-3" />
          </p>
        </div>
        <MoreHorizontal className="ml-auto w-4 h-4 text-slate-400 shrink-0" />
      </div>
      {pres.text ? (
        <p className="px-3 pb-2 text-sm text-slate-800 whitespace-pre-wrap break-words">{pres.text}</p>
      ) : (
        <p className="px-3 pb-2 text-xs italic text-slate-400">
          No caption yet — only media / link will be posted.
        </p>
      )}
      {media ? (
        <div className="border-y border-slate-100 bg-slate-50">
          <ContentMedia media={media} variant="mock" />
        </div>
      ) : (
        <div className="border-y border-slate-100">
          <EmptyMedia label="No image or video attached yet" />
        </div>
      )}
      {item.targetUrl && (
        <div className="px-3 py-2 flex items-center gap-2 border-b border-slate-100 bg-slate-50/70">
          <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="text-xs text-slate-600 truncate">{item.targetUrl}</span>
        </div>
      )}
      <div className="px-3 py-2 flex items-center justify-between text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <ThumbsUp className="w-3.5 h-3.5" /> Like
        </span>
        <span className="flex items-center gap-1.5">
          <MessageCircle className="w-3.5 h-3.5" /> Comment
        </span>
        <span className="flex items-center gap-1.5">
          <Share2 className="w-3.5 h-3.5" /> Share
        </span>
      </div>
    </div>
  );
}

function InstagramMock({
  item,
  version,
  media,
  account,
}: {
  item: PreviewItem;
  version: PreviewVersion | null;
  media: PreviewMedia | null;
  account: PreviewAccount | null;
}) {
  const pres = getPlatformText('instagram', version, item);
  const username =
    account?.instagramAccountUsername || account?.accountName || 'riteshenterprises';
  const video = isVideoMedia(media);
  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="p-2.5 flex items-center gap-2 border-b border-slate-100">
        <AccountAvatar account={account} name={username} size="sm" />
        <p className="text-xs font-semibold text-slate-900 truncate">{username}</p>
        <span className="text-[11px] text-slate-400">· Just now</span>
        <MoreHorizontal className="ml-auto w-4 h-4 text-slate-400 shrink-0" />
      </div>
      {media ? (
        video ? (
          <div className="bg-black">
            <ContentMedia media={media} variant="mock" />
          </div>
        ) : (
          <div className="bg-slate-100 flex items-center justify-center aspect-square max-h-[360px] w-full overflow-hidden">
            <ContentMedia media={media} variant="fill" />
          </div>
        )
      ) : (
        <div className="border-b border-slate-100">
          <EmptyMedia label="Instagram needs an image or video — attach media before approval" icon="image" />
        </div>
      )}
      <div className="p-3 space-y-2">
        <div className="flex items-center gap-3 text-slate-700">
          <Heart className="w-4 h-4" />
          <MessageCircle className="w-4 h-4" />
          <Send className="w-4 h-4" />
          <Bookmark className="w-4 h-4 ml-auto" />
        </div>
        {pres.text ? (
          <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
            <span className="font-semibold">{username}</span> {pres.text}
          </p>
        ) : (
          <p className="text-xs italic text-slate-400">No caption yet.</p>
        )}
        {!media && (
          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
            Instagram publish fails without an image or video. Attach media to make this live.
          </p>
        )}
      </div>
    </div>
  );
}

function LinkedInMock({
  item,
  version,
  media,
  account,
}: {
  item: PreviewItem;
  version: PreviewVersion | null;
  media: PreviewMedia | null;
  account: PreviewAccount | null;
}) {
  const pres = getPlatformText('linkedin', version, item);
  const name = account?.accountName || 'Ritesh Enterprises';
  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="p-3 flex items-start gap-2">
        <AccountAvatar account={account} name={name} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">{name}</p>
          <p className="text-[11px] text-slate-500 truncate">Ritesh Enterprises · 1st</p>
          <p className="text-[11px] text-slate-400 flex items-center gap-1">
            Just now · <Globe className="w-3 h-3" />
          </p>
        </div>
        <MoreHorizontal className="ml-auto w-4 h-4 text-slate-400 shrink-0" />
      </div>
      {pres.text ? (
        <p className="px-3 pb-2 text-sm text-slate-800 whitespace-pre-wrap break-words">{pres.text}</p>
      ) : (
        <p className="px-3 pb-2 text-xs italic text-slate-400">No post text yet.</p>
      )}
      {media ? (
        <div className="border-y border-slate-100 bg-slate-50">
          <ContentMedia media={media} variant="mock" />
        </div>
      ) : (
        <div className="border-y border-slate-100">
          <EmptyMedia label="No image or video attached yet" />
        </div>
      )}
      {item.targetUrl && (
        <div className="px-3 py-2 flex items-center gap-2 border-b border-slate-100 bg-slate-50/70">
          <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="text-xs text-slate-600 truncate">{item.targetUrl}</span>
        </div>
      )}
      <div className="px-3 py-2 flex items-center justify-between text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <ThumbsUp className="w-3.5 h-3.5" /> Like
        </span>
        <span className="flex items-center gap-1.5">
          <MessageCircle className="w-3.5 h-3.5" /> Comment
        </span>
        <span className="flex items-center gap-1.5">
          <Repeat2 className="w-3.5 h-3.5" /> Repost
        </span>
        <span className="flex items-center gap-1.5">
          <Send className="w-3.5 h-3.5" /> Send
        </span>
      </div>
    </div>
  );
}

function YouTubeMock({
  item,
  version,
  media,
  account,
}: {
  item: PreviewItem;
  version: PreviewVersion | null;
  media: PreviewMedia | null;
  account: PreviewAccount | null;
}) {
  const pres = getPlatformText('youtube', version, item);
  const channelName = account?.accountName || 'Ritesh Enterprises';
  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="relative bg-black flex items-center justify-center min-h-[150px] max-h-[300px] overflow-hidden">
        {media ? (
          <ContentMedia media={media} variant="mock" />
        ) : (
          <div className="w-full h-40 bg-gradient-to-br from-slate-800 to-slate-950 flex flex-col items-center justify-center text-slate-300 text-xs gap-2">
            <Film className="w-7 h-7" />
            <span>Video / image not attached yet</span>
          </div>
        )}
        {media && !isVideoMedia(media) && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="w-11 h-11 rounded-full bg-black/70 flex items-center justify-center">
              <Play className="w-5 h-5 text-white fill-white ml-0.5" />
            </span>
          </div>
        )}
      </div>
      <div className="p-3 space-y-1.5">
        <p className="text-sm font-semibold text-slate-900 leading-snug break-words">{pres.title}</p>
        <div className="flex items-center gap-2">
          <AccountAvatar account={account} name={channelName} size="xs" />
          <span className="text-xs text-slate-600 truncate">{channelName}</span>
        </div>
        {pres.description && (
          <p className="text-xs text-slate-600 whitespace-pre-wrap break-words line-clamp-4">
            {pres.description}
          </p>
        )}
        {version?.hashtags && version.hashtags.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {version.hashtags.slice(0, 8).map((tag) => (
              <span key={tag} className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] border border-blue-100">
                {tag}
              </span>
            ))}
          </div>
        )}
        {!media && (
          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
            Attach a video or image so the post has media.
          </p>
        )}
      </div>
    </div>
  );
}

function domainOf(url?: string | null): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : ''}`;
  } catch {
    return url;
  }
}

function GoogleAdsMock({
  item,
  version,
  media,
}: {
  item: PreviewItem;
  version: PreviewVersion | null;
  media: PreviewMedia | null;
}) {
  const pres = getPlatformText('google_ads', version, item);
  const headline = (version?.youtubeTitle || item.title || 'Your headline').slice(0, 70);
  const displayUrl = domainOf(item.targetUrl) || 'riteshenterprises.in';
  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm p-3 space-y-2.5">
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5">
          Sponsored
        </span>
        <span className="text-[11px] text-slate-500">Google Search / Display ad</span>
      </div>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs text-slate-600 break-all">{displayUrl}</p>
          <p className="text-base font-medium text-[#1a0dab] leading-snug break-words">{headline}</p>
          <p className="text-xs text-slate-700 whitespace-pre-wrap break-words line-clamp-5">
            {pres.text || '(No description yet — add a caption.)'}
          </p>
        </div>
        {media && (
          <div className="w-28 h-24 shrink-0 rounded-md overflow-hidden border border-slate-200 bg-slate-50">
            <ContentMedia media={media} variant="fill" />
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
        <span className="text-xs font-semibold text-blue-700">Learn more →</span>
        {item.targetUrl && (
          <span className="text-[11px] text-slate-500 truncate">{item.targetUrl}</span>
        )}
      </div>
    </div>
  );
}

function MetaAdsMock({
  item,
  version,
  media,
  account,
}: {
  item: PreviewItem;
  version: PreviewVersion | null;
  media: PreviewMedia | null;
  account: PreviewAccount | null;
}) {
  const pres = getPlatformText('meta_ads', version, item);
  const name = account?.accountName || 'Ritesh Enterprises';
  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="p-3 flex items-center gap-2">
        <AccountAvatar account={account} name={name} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">{name}</p>
          <p className="text-[11px] text-slate-500 flex items-center gap-1">
            Sponsored · <Globe className="w-3 h-3" />
          </p>
        </div>
        <MoreHorizontal className="ml-auto w-4 h-4 text-slate-400 shrink-0" />
      </div>
      {pres.text ? (
        <p className="px-3 pb-2 text-sm text-slate-800 whitespace-pre-wrap break-words">{pres.text}</p>
      ) : (
        <p className="px-3 pb-2 text-xs italic text-slate-400">No ad copy yet.</p>
      )}
      {media ? (
        <div className="border-y border-slate-100 bg-slate-50">
          <ContentMedia media={media} variant="mock" />
        </div>
      ) : (
        <div className="border-y border-slate-100">
          <EmptyMedia label="No creative attached yet" />
        </div>
      )}
      <div className="p-3 bg-slate-50 flex items-center gap-3 border-b border-slate-100">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-wide text-slate-500 truncate">
            {domainOf(item.targetUrl) || 'riteshenterprises.in'}
          </p>
          <p className="text-sm font-semibold text-slate-900 truncate">
            {version?.youtubeTitle || item.title || 'Your headline'}
          </p>
        </div>
        <span className="px-3 py-1.5 bg-[#1877F2] text-white text-xs font-semibold rounded-md whitespace-nowrap">
          Learn more
        </span>
      </div>
      <div className="px-3 py-2 flex items-center justify-between text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <ThumbsUp className="w-3.5 h-3.5" /> Like
        </span>
        <span className="flex items-center gap-1.5">
          <MessageCircle className="w-3.5 h-3.5" /> Comment
        </span>
        <span className="flex items-center gap-1.5">
          <Share2 className="w-3.5 h-3.5" /> Share
        </span>
      </div>
    </div>
  );
}

/**
 * Inline correction editor: edits the exact platform-specific caption field the
 * publisher uses. Saving goes through the content edit API which clears any
 * earlier approval (and creates a DRAFT revision when the content is live).
 */
function InlineCorrection({
  item,
  version,
  platform,
  onQuickEdit,
  onDone,
}: {
  item: PreviewItem;
  version: PreviewVersion | null;
  platform: string;
  onQuickEdit: QuickEditHandler;
  onDone: () => void;
}) {
  const isYouTube = platform === 'youtube';
  const isAds = platform === 'google_ads' || platform === 'meta_ads';
  const [text, setText] = useState(() => {
    if (platform === 'facebook') return version?.facebookCaption || '';
    if (platform === 'instagram') return version?.instagramCaption || '';
    if (platform === 'linkedin') return version?.linkedinPost || '';
    if (isAds) return version?.caption || '';
    return '';
  });
  const [ytTitle, setYtTitle] = useState(version?.youtubeTitle || '');
  const [ytDescription, setYtDescription] = useState(version?.youtubeDescription || '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const baseCaption = version?.caption || '';
  const baseFallbackText = withTargetUrl(baseCaption, item.targetUrl);
  const ytTitleFallback = baseCaption || 'Untitled';
  const ytDescFallback = withTargetUrl(version?.youtubeDescription || baseCaption, item.targetUrl);

  const labelText = isYouTube
    ? 'YouTube title & description'
    : platform === 'facebook'
    ? 'Facebook caption'
    : platform === 'instagram'
    ? 'Instagram caption'
    : platform === 'linkedin'
    ? 'LinkedIn post text'
    : 'Base caption (used by ads & as fallback for all platforms)';

  const save = async () => {
    setErr('');
    let patch: QuickEditPatch;
    if (isYouTube) {
      patch = {
        youtube_title: ytTitle.trim() ? ytTitle.trim() : null,
        youtube_description: ytDescription.trim() ? ytDescription : null,
      };
    } else if (platform === 'facebook') {
      patch = { facebook_caption: text.trim() ? text : null };
    } else if (platform === 'instagram') {
      patch = { instagram_caption: text.trim() ? text : null };
    } else if (platform === 'linkedin') {
      patch = { linkedin_post: text.trim() ? text : null };
    } else {
      patch = { caption: text.trim() ? text : null };
    }
    setSaving(true);
    try {
      await onQuickEdit(patch);
      onDone();
    } catch (e: any) {
      setErr(e?.message || 'Could not save the correction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-md border border-blue-200 bg-blue-50/50 p-3 space-y-2.5" data-inline-editor={platform}>
      <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
        <Pencil className="w-3.5 h-3.5 text-blue-600" /> Correct {labelText}
      </p>
      {isYouTube ? (
        <>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1" htmlFor={`yt-title-${item.id}`}>
              YouTube title
            </label>
            <input
              id={`yt-title-${item.id}`}
              value={ytTitle}
              onChange={(e) => setYtTitle(e.target.value)}
              placeholder={ytTitleFallback}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1" htmlFor={`yt-desc-${item.id}`}>
              YouTube description
            </label>
            <textarea
              id={`yt-desc-${item.id}`}
              rows={3}
              value={ytDescription}
              onChange={(e) => setYtDescription(e.target.value)}
              placeholder={ytDescFallback}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-sm"
            />
          </div>
        </>
      ) : (
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1" htmlFor={`edit-text-${platform}-${item.id}`}>
            {labelText}
          </label>
          <textarea
            id={`edit-text-${platform}-${item.id}`}
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              isAds
                ? 'Base caption (target URL is added automatically when posting)'
                : `Leave blank to use the base caption. Current base fallback: ${baseFallbackText || '(empty)'}`
            }
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-sm"
          />
          <p className="text-[10px] text-slate-500 mt-1">
            {isAds
              ? 'This edits the base caption shared by all platforms.'
              : 'Leave blank to use the base caption. The target URL is appended automatically when posting.'}
          </p>
        </div>
      )}
      {item.status === 'PUBLISHED' && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
          This content is already live. Saving creates a new DRAFT version — the live post is not changed automatically.
        </p>
      )}
      <p className="text-[11px] text-slate-500">
        Saving clears any earlier approval — send the updated content for a fresh WhatsApp approval before publishing.
      </p>
      {err && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5 flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {err}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          disabled={saving}
          className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          data-save-correction={platform}
          className="px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          {saving ? 'Saving...' : 'Save correction'}
        </button>
      </div>
    </div>
  );
}

export function PlatformPreviewCard({
  item,
  platform,
  onQuickEdit,
  onEditAll,
}: {
  item: PreviewItem;
  platform: PreviewPlatform | string;
  onQuickEdit?: QuickEditHandler;
  onEditAll?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const version = latestVersionOf(item);
  const media = getPrimaryMedia(item);
  const account = accountForPlatform(item, platform);
  const chrome = chromeFor(platform);
  const status = previewStatusFor(item, platform);
  const isSocial = ['facebook', 'instagram', 'youtube', 'linkedin'].includes(platform);

  let mock: ReactNode;
  if (platform === 'facebook') mock = <FacebookMock item={item} version={version} media={media} account={account} />;
  else if (platform === 'instagram') mock = <InstagramMock item={item} version={version} media={media} account={account} />;
  else if (platform === 'linkedin') mock = <LinkedInMock item={item} version={version} media={media} account={account} />;
  else if (platform === 'youtube') mock = <YouTubeMock item={item} version={version} media={media} account={account} />;
  else if (platform === 'google_ads') mock = <GoogleAdsMock item={item} version={version} media={media} />;
  else if (platform === 'meta_ads') mock = <MetaAdsMock item={item} version={version} media={media} account={account} />;
  else mock = <GoogleAdsMock item={item} version={version} media={media} />;

  const accountLine = isSocial ? (
    account ? (
      <p className="text-[11px] text-slate-500">
        Publishing account:{' '}
        <span className="font-medium text-slate-700">{account.accountName}</span>
        {account.source === 'creator'
          ? ' (creator’s connected account)'
          : account.source === 'owner'
          ? ' (owner account)'
          : ' (your account — manual publish only)'}
      </p>
    ) : (
      <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
        No {chrome.short} account connected yet. Connect it on the Social page to publish there.
      </p>
    )
  ) : (
    <p className="text-[11px] text-violet-700 bg-violet-50 border border-violet-200 rounded px-2 py-1">
      {chrome.short} preview — launch ad campaigns from the Ads section; ads are not auto-published by the social pipeline.
    </p>
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 shadow-sm" data-preview-platform={platform}>
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <PlatformBadge platform={platform} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">{chrome.label}</p>
            <p className="text-[11px] text-slate-500">
              {chrome.sub}
              {version ? ` · v${version.versionNumber}` : ''}
            </p>
          </div>
        </div>
        <StatusPill status={status} />
      </div>

      {status.detail && <p className="text-xs text-slate-600 leading-relaxed">{status.detail}</p>}

      {status.key === 'live' && status.liveUrl && (
        <a
          href={status.liveUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-green-700 hover:underline"
        >
          <ExternalLink className="w-3.5 h-3.5" /> View live post
        </a>
      )}

      {status.key !== 'live' && status.earlierLiveUrl && (
        <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
          Earlier version{status.earlierLiveVersion ? ` v${status.earlierLiveVersion}` : ''} is already live
          {status.earlierLiveAt ? ` since ${formatDateTime(status.earlierLiveAt)}` : ''}.{' '}
          <a
            href={status.earlierLiveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
          >
            View live post <ExternalLink className="w-3 h-3" />
          </a>
        </p>
      )}

      {accountLine}

      {platform === 'youtube' && version && (
        <p className="text-[11px] text-slate-500">
          <span className="font-medium text-slate-700">Title:</span> {version.youtubeTitle || version.caption || 'Untitled'}
        </p>
      )}

      {mock}

      {onQuickEdit && version && editing && (
        <InlineCorrection
          key={`${platform}-${version.id}`}
          item={item}
          version={version}
          platform={platform}
          onQuickEdit={onQuickEdit}
          onDone={() => setEditing(false)}
        />
      )}

      {(onQuickEdit || onEditAll) && (
        <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
          <p className="text-[11px] text-slate-500">
            Correct anything here — the preview updates instantly and old approval is cleared.
          </p>
          <div className="flex items-center gap-2">
            {onQuickEdit && version && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                data-edit-preview={platform}
                disabled={editing}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" /> {editing ? 'Editing...' : 'Correct here'}
              </button>
            )}
            {onEditAll && (
              <button
                type="button"
                onClick={onEditAll}
                data-edit-full={platform}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 inline-flex items-center gap-1.5"
              >
                Full edit
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlatformPreviewGrid({
  item,
  onQuickEdit,
  onEditAll,
  platforms,
}: {
  item: PreviewItem;
  onQuickEdit?: QuickEditHandler;
  onEditAll?: () => void;
  platforms?: string[];
}) {
  const ordered = platforms
    ? (platforms as PreviewPlatform[])
    : orderedPlatforms(item);

  if (ordered.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
        No target platforms selected for this content yet.
        {onEditAll && (
          <button
            type="button"
            onClick={onEditAll}
            className="mt-3 block mx-auto px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white"
          >
            Edit platforms
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5" data-preview-grid>
      {ordered.map((platform) => (
        <PlatformPreviewCard
          key={platform}
          item={item}
          platform={platform}
          onQuickEdit={onQuickEdit}
          onEditAll={onEditAll}
        />
      ))}
    </div>
  );
}
