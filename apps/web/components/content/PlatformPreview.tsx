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
  Check,
} from 'lucide-react';
import ContentMedia, { isVideoMedia } from './ContentMedia';
import {
  TONE_CLASSES,
  accountForPlatform,
  formatDateTime,
  getPlatformText,
  getPreviewMediaList,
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

const LIVE_PREVIEW_PLATFORMS = ['facebook', 'instagram'];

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
      className={`${size === 'sm' ? 'h-5 w-5 rounded text-[9px]' : 'h-7 w-7 rounded-md text-[11px]'} inline-flex shrink-0 items-center justify-center font-bold ${chrome.badgeClass}`}
      title={chrome.label}
    >
      {chrome.badgeText}
    </span>
  );
}

export function StatusPill({ status }: { status: PlatformStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONE_CLASSES[status.tone]}`}
    >
      {status.key === 'live' ? (
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-green-600" />
        </span>
      ) : status.key === 'pending' ? (
        <Clock className="h-3 w-3" />
      ) : status.key === 'approved' || status.key === 'approved_scheduled' || status.key === 'approved_due' ? (
        <CheckCircle2 className="h-3 w-3" />
      ) : status.key === 'failed' || status.key === 'rejected' ? (
        <AlertTriangle className="h-3 w-3" />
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
    size === 'xs' ? 'h-5 w-5 text-[9px]' : size === 'sm' ? 'h-7 w-7 text-[10px]' : 'h-9 w-9 text-xs';
  if (account?.profilePictureUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={account.profilePictureUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`${dims} shrink-0 rounded-full border border-slate-200 object-cover`}
      />
    );
  }
  return (
    <span
      className={`${dims} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 font-bold text-white`}
    >
      {(name || 'R').trim().charAt(0).toUpperCase() || 'R'}
    </span>
  );
}

function EmptyMedia({ label, icon }: { label: string; icon?: 'video' | 'image' }) {
  return (
    <div className="flex max-h-[220px] min-h-[130px] w-full flex-col items-center justify-center gap-1.5 border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-400">
      {icon === 'video' ? <Film className="h-7 w-7" /> : <ImageIcon className="h-7 w-7" />}
      <span>{label}</span>
    </div>
  );
}

function PreviewMediaGallery({ media, square }: { media: PreviewMedia[]; square?: boolean }) {
  const shown = media.slice(0, 4);
  const extra = media.length - shown.length;
  return (
    <div
      className={`grid grid-cols-2 gap-0.5 bg-slate-200 ${square ? 'aspect-square' : ''}`}
      data-preview-media-count={media.length}
    >
      {shown.map((m, idx) => (
        <div
          key={`${m.id}-${idx}`}
          className={`relative overflow-hidden bg-slate-100 ${square ? 'h-full min-h-0' : 'aspect-square'}`}
        >
          <ContentMedia media={m} variant="fill" />
          {idx === 3 && extra > 0 && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-lg font-bold text-white">
              +{extra}
            </span>
          )}
        </div>
      ))}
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
  media: PreviewMedia[];
  account: PreviewAccount | null;
}) {
  const multi = media.length > 1;
  const single = media[0] || null;
  const pres = getPlatformText('facebook', version, item);
  const name = account?.accountName || 'Ritesh Enterprises';
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 p-3">
        <AccountAvatar account={account} name={name} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
          <p className="flex items-center gap-1 text-[11px] text-slate-500">
            Just now · <Globe className="h-3 w-3" />
          </p>
        </div>
        <MoreHorizontal className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
      </div>
      {pres.text ? (
        <p className="whitespace-pre-wrap break-words px-3 pb-2 text-sm text-slate-800">{pres.text}</p>
      ) : (
        <p className="px-3 pb-2 text-xs italic text-slate-400">
          No caption yet — only media / link will be posted.
        </p>
      )}
      {multi ? (
        <div className="border-y border-slate-100 bg-slate-50">
          <PreviewMediaGallery media={media} />
        </div>
      ) : single ? (
        <div className="border-y border-slate-100 bg-slate-50">
          <ContentMedia media={single} variant="mock" />
        </div>
      ) : (
        <div className="border-y border-slate-100">
          <EmptyMedia label="No image or video attached yet" />
        </div>
      )}
      {item.targetUrl && (
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
          <Link2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate text-xs text-slate-600">{item.targetUrl}</span>
        </div>
      )}
      <div className="flex items-center justify-between px-3 py-2 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <ThumbsUp className="h-3.5 w-3.5" /> Like
        </span>
        <span className="flex items-center gap-1.5">
          <MessageCircle className="h-3.5 w-3.5" /> Comment
        </span>
        <span className="flex items-center gap-1.5">
          <Share2 className="h-3.5 w-3.5" /> Share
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
  media: PreviewMedia[];
  account: PreviewAccount | null;
}) {
  const pres = getPlatformText('instagram', version, item);
  const username = account?.instagramAccountUsername || account?.accountName || 'riteshenterprises';
  const multi = media.length > 1;
  const single = media[0] || null;
  const video = isVideoMedia(single);
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-100 p-2.5">
        <AccountAvatar account={account} name={username} size="sm" />
        <p className="truncate text-xs font-semibold text-slate-900">{username}</p>
        <span className="text-[11px] text-slate-400">· Just now</span>
        <MoreHorizontal className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
      </div>
      {multi ? (
        <div className="relative border-b border-slate-100">
          <PreviewMediaGallery media={media} square />
          <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
            1/{media.length}
          </span>
        </div>
      ) : single ? (
        video ? (
          <div className="bg-black">
            <ContentMedia media={single} variant="mock" />
          </div>
        ) : (
          <div className="flex aspect-square max-h-[360px] w-full items-center justify-center overflow-hidden bg-slate-100">
            <ContentMedia media={single} variant="fill" />
          </div>
        )
      ) : (
        <div className="border-b border-slate-100">
          <EmptyMedia label="Instagram needs an image or video — attach media before approval" icon="image" />
        </div>
      )}
      <div className="space-y-2 p-3">
        <div className="flex items-center gap-3 text-slate-700">
          <Heart className="h-4 w-4" />
          <MessageCircle className="h-4 w-4" />
          <Send className="h-4 w-4" />
          <Bookmark className="ml-auto h-4 w-4" />
        </div>
        {pres.text ? (
          <p className="whitespace-pre-wrap break-words text-xs text-slate-800">
            <span className="font-semibold">{username}</span> {pres.text}
          </p>
        ) : (
          <p className="text-xs italic text-slate-400">No caption yet.</p>
        )}
        {media.length === 0 && (
          <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700">
            Instagram publish fails without an image or video. Attach media to make this live.
          </p>
        )}
      </div>
    </div>
  );
}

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
  const [text, setText] = useState(() => {
    if (platform === 'facebook') return version?.facebookCaption || '';
    if (platform === 'instagram') return version?.instagramCaption || '';
    return '';
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const baseCaption = version?.caption || '';
  const baseFallbackText = withTargetUrl(baseCaption, item.targetUrl);
  const labelText = platform === 'facebook' ? 'Facebook caption' : 'Instagram caption';

  const save = async () => {
    setErr('');
    let patch: QuickEditPatch;
    if (platform === 'facebook') {
      patch = { facebook_caption: text.trim() ? text : null };
    } else if (platform === 'instagram') {
      patch = { instagram_caption: text.trim() ? text : null };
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
    <div className="space-y-2.5 rounded-md border border-blue-200 bg-blue-50/50 p-3" data-inline-editor={platform}>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
        <Pencil className="h-3.5 w-3.5 text-blue-600" /> Correct {labelText}
      </p>
      <div>
        <label
          className="mb-1 block text-[11px] font-medium text-slate-600"
          htmlFor={`edit-text-${platform}-${item.id}`}
        >
          {labelText}
        </label>
        <textarea
          id={`edit-text-${platform}-${item.id}`}
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Leave blank to use the base caption. Current base fallback: ${baseFallbackText || '(empty)'}`}
          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
        />
        <p className="mt-1 text-[10px] text-slate-500">
          Leave blank to use the base caption. The target URL is appended automatically when posting.
        </p>
      </div>
      {item.status === 'PUBLISHED' && (
        <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
          This content is already live. Saving creates a new DRAFT version — the live post is not changed automatically.
        </p>
      )}
      <p className="text-[11px] text-slate-500">
        Saving clears any earlier approval — send the updated content for a fresh approval before publishing.
      </p>
      {err && (
        <p className="flex items-start gap-1.5 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {err}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          disabled={saving}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          data-save-correction={platform}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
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
  if (!LIVE_PREVIEW_PLATFORMS.includes(platform)) return null;
  const version = latestVersionOf(item);
  const media = getPreviewMediaList(item);
  const account = accountForPlatform(item, platform);
  const chrome = chromeFor(platform);
  const status = previewStatusFor(item, platform);

  const mock: ReactNode =
    platform === 'facebook' ? (
      <FacebookMock item={item} version={version} media={media} account={account} />
    ) : (
      <InstagramMock item={item} version={version} media={media} account={account} />
    );

  const accountLine = account ? (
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
    <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-700">
      No {chrome.short} account connected yet. Connect it on the Social page to publish there.
    </p>
  );

  return (
    <div
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
      data-preview-platform={platform}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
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

      {status.detail && <p className="text-xs leading-relaxed text-slate-600">{status.detail}</p>}

      {status.key === 'live' && status.liveUrl && (
        <a
          href={status.liveUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-green-700 hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" /> View live post
        </a>
      )}

      {status.key !== 'live' && status.earlierLiveUrl && (
        <p className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
          Earlier version{status.earlierLiveVersion ? ` v${status.earlierLiveVersion}` : ''} is already live
          {status.earlierLiveAt ? ` since ${formatDateTime(status.earlierLiveAt)}` : ''}.{' '}
          <a
            href={status.earlierLiveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
          >
            View live post <ExternalLink className="h-3 w-3" />
          </a>
        </p>
      )}

      {accountLine}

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
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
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
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Pencil className="h-3.5 w-3.5" /> {editing ? 'Editing...' : 'Correct here'}
              </button>
            )}
            {onEditAll && (
              <button
                type="button"
                onClick={onEditAll}
                data-edit-full={platform}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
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
  const ordered = (platforms
    ? platforms.filter((p) => LIVE_PREVIEW_PLATFORMS.includes(p))
    : orderedPlatforms(item).filter((p) => LIVE_PREVIEW_PLATFORMS.includes(p))) as PreviewPlatform[];

  if (ordered.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
        No target platforms selected for this content yet.
        {onEditAll && (
          <button
            type="button"
            onClick={onEditAll}
            className="mx-auto mt-3 block rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Edit platforms
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2" data-preview-grid>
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
