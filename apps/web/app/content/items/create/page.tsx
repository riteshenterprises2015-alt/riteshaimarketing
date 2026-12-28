'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Send,
  Image as ImageIcon,
  Film,
  Plus,
  X,
  Sparkles,
  Eye,
  ChevronDown,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { CONTENT_FORMAT_OPTIONS, PLATFORMS } from '@/lib/content-options';
import MediaAttachModal, { type DraftMediaPick } from '@/components/content/MediaAttachModal';
import { PlatformPreviewCard } from '@/components/content/PlatformPreview';
import type { PreviewAccount, PreviewItem, PreviewMedia, PreviewVersion } from '@/lib/content-preview';

interface TopicOption {
  id: string;
  title: string;
  businessSegment?: string;
  isActive: boolean;
}

interface SocialAccountRow {
  id: string;
  platform: string;
  accountName?: string | null;
  accountId?: string | null;
  pageId?: string | null;
  profilePictureUrl?: string | null;
  instagramAccountUsername?: string | null;
  isVerified?: boolean | null;
  isActive?: boolean | null;
}

const SOCIAL_PLATFORMS = PLATFORMS;

// One-click starters for common posts. Clicking a template only sets the
// content type / platforms and fills the fields that are still empty.
const QUICK_TEMPLATES: Array<{
  key: string;
  label: string;
  hint: string;
  format: string;
  platforms: string[];
  message: string;
  hashtags: string;
}> = [
  {
    key: 'offer',
    label: 'Offer / Scheme Post',
    hint: 'Announce a discount or scheme',
    format: 'image_post',
    platforms: ['facebook', 'instagram'],
    message:
      'New offer: [Offer name]\n\n[Describe the offer in 2 lines — what the customer gets, who it is for, and how long it is valid]\n\nCall today to book: [phone number]\nWebsite: [website]',
    hashtags: '#MargERP #Offer',
  },
  {
    key: 'feature',
    label: 'Product Feature Post',
    hint: 'One feature and its benefit',
    format: 'text_post',
    platforms: ['facebook', 'instagram'],
    message:
      'Feature of the day: [Feature name]\n\n[Explain the benefit in 1-2 lines — how it saves the customer time or money]\n\nCall for a free demo: [phone number]',
    hashtags: '#MargERP #Business',
  },
  {
    key: 'reel',
    label: 'Reel / Short Video',
    hint: 'Short video script',
    format: 'reel',
    platforms: ['facebook', 'instagram'],
    message:
      'Hook: [First line that makes the viewer stop scrolling]\n\nShow in the video:\n1. [Point 1]\n2. [Point 2]\n3. [Point 3]\n\nCTA: [Call / contact number]',
    hashtags: '#Reels #MargERP',
  },
  {
    key: 'greeting',
    label: 'Festival / Greeting Post',
    hint: 'Festival or special day wish',
    format: 'image_post',
    platforms: ['facebook', 'instagram'],
    message:
      'Happy [Festival / Occasion]!\n\n[One line about your business and a thank-you to your customers]\n\n[phone number]',
    hashtags: '#Festival #MargERP',
  },
];

function parseHashtags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`))
    )
  ).slice(0, 40);
}

function validateHttpUrl(value: string, label: string): string | null {
  if (!value.trim()) return null;
  try {
    const u = new URL(value.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return `${label} must start with http:// or https://`;
    }
  } catch {
    return `${label} is not a valid URL`;
  }
  return null;
}

function pickKindLabel(kind: DraftMediaPick['kind']): string {
  if (kind === 'library') return 'Media Library';
  if (kind === 'upload') return 'Computer upload';
  return 'Direct link';
}

function PendingPickThumb({ pick }: { pick: DraftMediaPick }) {
  const src = pick.fileUrl || '';
  if (!src || pick.mediaType === 'VIDEO') {
    return <Film className="h-6 w-6 text-slate-400" />;
  }
  const resolved = pick.kind === 'upload' ? src : resolveMediaUrl(src);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={resolved} alt={pick.label} className="h-full w-full object-cover" />
  );
}

export default function CreateContentPage() {
  const router = useRouter();
  const query = useQueryParams();
  const initialTopicId = query?.get('topicId') || '';

  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [accounts, setAccounts] = useState<PreviewAccount[]>([]);
  const [title, setTitle] = useState('');
  const [topicId, setTopicId] = useState('');
  const [format, setFormat] = useState('image_post');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['facebook', 'instagram']);
  const [message, setMessage] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [pendingMedia, setPendingMedia] = useState<DraftMediaPick[]>([]);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('');
  const [priority, setPriority] = useState(3);
  const [loading, setLoading] = useState<'draft' | 'approval' | null>(null);
  const [error, setError] = useState('');
  const [createdItemId, setCreatedItemId] = useState('');

  // Track object URLs created for local upload previews so they can be revoked.
  const objectUrlsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    api
      .get<{ topics: TopicOption[] }>('/api/content/topics')
      .then((data) => {
        if (!mounted) return;
        const list = (data.topics || []).filter((t) => t.isActive !== false);
        setTopics(list);
        if (initialTopicId && list.some((t) => t.id === initialTopicId)) {
          setTopicId(initialTopicId);
        }
      })
      .catch(() => {
        if (mounted) setTopics([]);
      });
    // Connected accounts are only used to show the real account name/logo in
    // the live preview. Failure here must not block creating content.
    api
      .get<{ accounts?: SocialAccountRow[] }>('/api/social/accounts')
      .then((data) => {
        if (!mounted) return;
        const mapped: PreviewAccount[] = (data.accounts || [])
          .filter((a) => a.isActive !== false)
          .filter((a) => ['facebook', 'instagram'].includes(String(a.platform || '').toLowerCase()))
          .map((a) => ({
            id: a.id,
            platform: String(a.platform || '').toLowerCase(),
            accountName: a.accountName || '',
            accountId: a.accountId || null,
            pageId: a.pageId || null,
            profilePictureUrl: a.profilePictureUrl || null,
            instagramAccountUsername: a.instagramAccountUsername || null,
            isVerified: a.isVerified ?? null,
          }));
        setAccounts(mapped);
      })
      .catch(() => {
        if (mounted) setAccounts([]);
      });
    return () => {
      mounted = false;
    };
  }, [initialTopicId]);

  const togglePlatform = (platform: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

  const applyTemplate = (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    setFormat(tpl.format);
    setSelectedPlatforms(
      tpl.platforms.filter((p) => SOCIAL_PLATFORMS.some((sp) => sp.value === p))
    );
    if (!message.trim()) setMessage(tpl.message);
    if (!hashtags.trim()) setHashtags(tpl.hashtags);
    setError('');
  };

  const addPicks = async (picks: DraftMediaPick[]) => {
    const prepared = picks.map((pick) => {
      if (pick.kind === 'upload' && pick.file) {
        const blobUrl = URL.createObjectURL(pick.file);
        objectUrlsRef.current.add(blobUrl);
        return { ...pick, fileUrl: blobUrl };
      }
      return pick;
    });
    setPendingMedia((prev) => [...prev, ...prepared]);
    setError('');
  };

  const removePick = (id: string) => {
    setPendingMedia((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.kind === 'upload' && target.fileUrl && objectUrlsRef.current.has(target.fileUrl)) {
        URL.revokeObjectURL(target.fileUrl);
        objectUrlsRef.current.delete(target.fileUrl);
      }
      return prev.filter((p) => p.id !== id);
    });
  };

  // Live Facebook / Instagram preview built from the current form values.
  const draftPreview: PreviewItem = useMemo(() => {
    const tags = parseHashtags(hashtags);
    const previewMedia: PreviewMedia[] = pendingMedia
      .filter((pick) => !!pick.fileUrl)
      .map((pick) => ({
        id: `draft-media-${pick.id}`,
        mediaType: pick.mediaType,
        status: 'READY',
        fileUrl: pick.fileUrl,
        originalName: pick.label,
      }));
    const versions: PreviewVersion[] = message.trim()
      ? [{ id: 'draft', versionNumber: 1, caption: message, hashtags: tags }]
      : [];
    return {
      id: 'draft-preview',
      title: title.trim() || 'Untitled draft',
      format,
      status: 'DRAFT',
      targetPlatforms: selectedPlatforms,
      targetUrl: targetUrl.trim() || null,
      priority: Number(priority),
      versions,
      approvals: [],
      media: previewMedia,
      previewAccounts: accounts,
    };
  }, [title, format, selectedPlatforms, targetUrl, priority, message, hashtags, pendingMedia, accounts]);

  const previewPlatforms = SOCIAL_PLATFORMS.filter((p) => selectedPlatforms.includes(p.value));

  const handleSubmit = async (action: 'draft' | 'approval') => {
    setError('');
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    if (selectedPlatforms.length === 0) {
      setError('Select at least one target platform.');
      return;
    }
    if (action === 'approval' && !message.trim()) {
      setError('Write the post text first — the owner approves the exact message shown here.');
      return;
    }
    const urlErr = validateHttpUrl(targetUrl, 'Link');
    if (urlErr) {
      setError(urlErr);
      return;
    }
    if (scheduledFor) {
      const when = new Date(scheduledFor);
      if (Number.isNaN(when.getTime())) {
        setError('The scheduled publish time is invalid.');
        return;
      }
      if (when.getTime() <= Date.now()) {
        setError('The scheduled publish time must be in the future.');
        return;
      }
    }

    setLoading(action);
    let itemId = createdItemId;
    const picksSnapshot = [...pendingMedia];
    try {
      if (!itemId) {
        const payload: any = {
          title: title.trim(),
          format,
          target_platforms: selectedPlatforms,
          priority: Number(priority),
        };
        if (topicId) payload.topic_id = topicId;
        if (message.trim()) payload.caption = message.trim();
        if (targetUrl.trim()) payload.target_url = targetUrl.trim();
        const tags = parseHashtags(hashtags);
        if (tags.length > 0) payload.hashtags = tags;
        if (scheduledFor) payload.scheduled_for = new Date(scheduledFor).toISOString();

        const res = await api.post<{ item: { id: string } }>('/api/content/items', payload);
        itemId = res.item.id;
        setCreatedItemId(itemId);
      }

      // Attach every pending media item (library, computer upload or direct link)
      // one by one so a single bad item never blocks the rest.
      if (picksSnapshot.length > 0) {
        const succeededIds = new Set<string>();
        const failures: string[] = [];
        for (const pick of picksSnapshot) {
          try {
            if (pick.kind === 'library' && pick.mediaId) {
              await api.post(`/api/media/${pick.mediaId}/attach`, { content_item_id: itemId });
              succeededIds.add(pick.id);
            } else if (pick.kind === 'upload' && pick.file) {
              const fd = new FormData();
              fd.append('content_item_id', itemId!);
              fd.append('file', pick.file);
              await apiUpload('/api/media/upload', fd);
              succeededIds.add(pick.id);
            } else if (pick.kind === 'url' && pick.fileUrl) {
              await api.patch(`/api/content/items/${itemId}`, {
                media_url: pick.fileUrl,
                media_type: pick.mediaType.toLowerCase(),
              });
              succeededIds.add(pick.id);
            }
          } catch (err: any) {
            failures.push(`${pick.label}: ${err?.message || 'failed'}`);
          }
        }
        if (succeededIds.size > 0) {
          setPendingMedia((prev) => {
            const remaining = prev.filter((p) => !succeededIds.has(p.id));
            prev.forEach((p) => {
              if (succeededIds.has(p.id) && p.kind === 'upload' && p.fileUrl && objectUrlsRef.current.has(p.fileUrl)) {
                URL.revokeObjectURL(p.fileUrl);
                objectUrlsRef.current.delete(p.fileUrl);
              }
            });
            return remaining;
          });
        }
        if (failures.length > 0) {
          throw new Error(`Some media could not be attached: ${failures.join('; ')}`);
        }
      }

      if (action === 'approval') {
        const sched = await api.post<any>(`/api/content/items/${itemId}/schedule`, {
          send_for_approval: true,
        });
        const requested = !!sched.approvalRequested;
        const mock = !!sched.approval?.mock;
        const manual = !!sched.approval?.manual;
        const notice = encodeURIComponent(
          requested
            ? manual
              ? 'Approval request created. No automatic message was sent — review and approve it on this page.'
              : mock
                ? 'Approval request created in test mode (simulated, not delivered). Approve it on the Approvals page.'
                : 'Approval request sent to the owner. The post goes live only after approval.'
            : 'Saved. Send the content for approval before it can be published.'
        );
        router.push(`/content/items/${itemId}?approval=${requested ? 'requested' : 'pending'}&mock=${mock ? '1' : '0'}&manual=${manual ? '1' : '0'}&notice=${notice}`);
        return;
      }

      router.push(`/content/items/${itemId}`);
    } catch (err: any) {
      setError(
        createdItemId || itemId
          ? `The content was saved, but the next step failed: ${err?.message || 'unknown error'}. Open the content item and try again.`
          : err?.message || 'Could not save the content.'
      );
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="app-page">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Link href="/content/items" className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-brand-700">
          <ArrowLeft className="w-4 h-4" /> Content Library
        </Link>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
          {/* ---------------- Form ---------------- */}
          <div className="card p-6 sm:p-8">
            <span className="eyebrow">New post</span>
            <h1 className="page-title mt-1 mb-1">Create New Content</h1>
            <p className="mb-5 text-sm leading-relaxed text-slate-600">
              Just add a <strong>title and post text</strong> and, if you like, attach <strong>photos or videos</strong> —
              the <strong>live Facebook / Instagram preview</strong> updates on the right as you type. The post goes live
              only after the owner approves it.
            </p>

            {/* Quick start templates */}
            <div className="mb-6 rounded-2xl border border-brand-200 bg-brand-50/60 p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Sparkles className="w-4 h-4 text-brand-600" /> Quick Start — what do you want to create?
              </p>
              <p className="mt-0.5 mb-3 text-xs text-slate-600">
                Pick an option to set the content type and platforms automatically, and fill an empty message with a ready sample.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.key}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="rounded-xl border border-brand-100 bg-white px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50"
                  >
                    <span className="block text-sm font-medium text-slate-900">{tpl.label}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">{tpl.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="mb-5 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
              </div>
            )}
            {createdItemId && (
              <div className="mb-5 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Draft saved.{' '}
                  <Link href={`/content/items/${createdItemId}`} className="font-medium underline">
                    Open the content item
                  </Link>{' '}
                  to attach media or send it for approval.
                </span>
              </div>
            )}

            <div className="space-y-5">
              <div>
                <label htmlFor="content-title" className="mb-2 block text-sm font-medium text-slate-700">
                  1. Title * <span className="font-normal text-slate-500">(for identifying it in the library)</span>
                </label>
                <input
                  id="content-title"
                  type="text"
                  required
                  className="input"
                  placeholder="e.g. MargERP FMCG billing — Near-expiry alert post"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <p className="mt-1 text-xs text-slate-500">This is only for you to recognise the content — customers do not see it.</p>
              </div>

              <div>
                <label htmlFor="content-message" className="mb-2 block text-sm font-medium text-slate-700">
                  2. Post text / caption *
                </label>
                <textarea
                  id="content-message"
                  rows={5}
                  className="input"
                  placeholder="Write the exact post text here — this is what customers will see and what the owner approves..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
                <p className="mt-1 text-xs text-slate-500">
                  The owner approves exactly what you write here. It appears in the preview on the right straight away.
                </p>
              </div>

              {/* Media */}
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-slate-700">3. Photos / Videos (optional)</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Attach images or videos from the Media Library, upload from your computer, or paste a direct link.
                      You can add several images for one post.
                    </p>
                  </div>
                  <button
                    type="button"
                    id="create-open-media-modal"
                    onClick={() => setMediaModalOpen(true)}
                    className="btn-secondary btn-sm whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" /> Attach media
                  </button>
                </div>

                {pendingMedia.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-white/70 px-4 py-5 text-center">
                    <ImageIcon className="mx-auto h-7 w-7 text-slate-300" />
                    <p className="mt-1.5 text-xs text-slate-500">
                      No media attached yet. Click <strong>Attach media</strong> to add photos, videos or a direct link.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-600">
                      {pendingMedia.length} media item{pendingMedia.length === 1 ? '' : 's'} ready — attached automatically when the content is saved.
                    </p>
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-pending-media-list>
                      {pendingMedia.map((pick) => (
                        <li
                          key={pick.id}
                          data-pending-media={pick.kind}
                          className="flex items-center gap-3 rounded-xl border border-brand-200 bg-white p-2.5"
                        >
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                            <PendingPickThumb pick={pick} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-800" title={pick.label}>
                              {pick.label}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {pickKindLabel(pick.kind)} · {pick.mediaType === 'VIDEO' ? 'Video' : 'Image'}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${pick.label}`}
                            onClick={() => removePick(pick.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          >
                            <X className="h-3.5 w-3.5" /> Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="content-topic" className="mb-2 block text-sm font-medium text-slate-700">
                    Topic <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <select
                    id="content-topic"
                    className="input"
                    value={topicId}
                    onChange={(e) => setTopicId(e.target.value)}
                  >
                    <option value="">No topic (standalone content)</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-500">A topic can hold multiple pieces of content.</p>
                </div>
                <div>
                  <span className="mb-2 block text-sm font-medium text-slate-700">
                    Where should it be published? *
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {SOCIAL_PLATFORMS.map((p) => {
                      const active = selectedPlatforms.includes(p.value);
                      return (
                        <button
                          key={p.value}
                          type="button"
                          onClick={() => togglePlatform(p.value)}
                          aria-pressed={active}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                            active
                              ? 'border-brand-300 bg-brand-50 text-brand-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300'
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 items-center justify-center rounded border text-[10px] ${
                              active ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300'
                            }`}
                          >
                            {active ? '✓' : ''}
                          </span>
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-2 block text-sm font-medium text-slate-700">Content type *</span>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                  {CONTENT_FORMAT_OPTIONS.map((fmt) => (
                    <button
                      key={fmt.value}
                      type="button"
                      onClick={() => setFormat(fmt.value)}
                      className={`rounded-lg border px-3 py-2 text-left text-sm font-medium transition ${
                        format === fmt.value
                          ? 'border-brand-300 bg-brand-50 text-brand-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300'
                      }`}
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="content-target-url" className="mb-2 block text-sm font-medium text-slate-700">
                  Link <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="content-target-url"
                  type="url"
                  className="input"
                  placeholder="https://riteshenterprises.in/..."
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                />
                <p className="mt-1 text-xs text-slate-500">
                  Add a website or landing page link to show below the post — it also appears in the preview.
                </p>
              </div>

              <div>
                <label htmlFor="content-hashtags" className="mb-2 block text-sm font-medium text-slate-700">
                  Hashtags <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="content-hashtags"
                  type="text"
                  className="input"
                  placeholder="#MargERP #FMCG #Billing"
                  value={hashtags}
                  onChange={(e) => setHashtags(e.target.value)}
                />
                <p className="mt-1 text-xs text-slate-500">Separate with spaces or commas — a # is added automatically when missing.</p>
              </div>

              {/* Advanced: schedule + priority */}
              <details className="group rounded-lg border border-slate-200 bg-slate-50/40">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-slate-700">
                  <span className="inline-flex items-center gap-2">
                    <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                    Advanced options — Schedule and Priority (optional)
                    {scheduledFor && (
                      <span className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                        Scheduled
                      </span>
                    )}
                  </span>
                </summary>
                <div className="grid grid-cols-1 gap-4 border-t border-slate-200 p-4 md:grid-cols-2">
                  <div>
                    <label htmlFor="content-schedule" className="mb-2 block text-sm font-medium text-slate-700">
                      When should it be published?
                    </label>
                    <input
                      id="content-schedule"
                      type="datetime-local"
                      className="input"
                      value={scheduledFor}
                      onChange={(e) => setScheduledFor(e.target.value)}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      If you set a time, the post auto-publishes at that time only after the owner approves it. Leave it
                      blank to publish manually after approval.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="content-priority" className="mb-2 block text-sm font-medium text-slate-700">
                      Priority (0 = normal, 10 = highest):{' '}
                      <span className="font-semibold text-slate-900">{priority}</span>
                    </label>
                    <input
                      id="content-priority"
                      type="range"
                      min="0"
                      max="10"
                      step="1"
                      value={priority}
                      onChange={(e) => setPriority(Number(e.target.value))}
                      className="mt-2 w-full accent-brand-600"
                    />
                    <p className="mt-1 text-xs text-slate-500">Higher priority content appears at the top of the list.</p>
                  </div>
                </div>
              </details>

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <Link href="/content/items" className="btn-ghost">
                  Cancel
                </Link>
                <button
                  type="button"
                  onClick={() => handleSubmit('draft')}
                  disabled={loading !== null}
                  className="btn-secondary"
                >
                  {loading === 'draft' ? 'Saving...' : 'Save as Draft'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmit('approval')}
                  disabled={loading !== null}
                  className="btn-primary bg-gradient-to-r from-emerald-600 to-teal-600 shadow-none"
                >
                  {loading === 'approval' ? (
                    'Saving...'
                  ) : (
                    <>
                      <Send className="w-4 h-4" /> Save &amp; Send for Approval
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* ---------------- Live preview ---------------- */}
          <aside className="space-y-3 lg:sticky lg:top-6" data-live-preview>
            <div className="card p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-brand">
                  <Eye className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">Live Preview</h2>
                  <p className="text-[11px] text-slate-500">
                    This is how the post will look on Facebook and Instagram — it updates as you type.
                  </p>
                </div>
              </div>
            </div>

            {previewPlatforms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                Select at least one platform (Facebook or Instagram) to see the preview.
              </div>
            ) : (
              previewPlatforms.map((p) => (
                <PlatformPreviewCard key={p.value} item={draftPreview} platform={p.value} />
              ))
            )}

            <p className="px-1 text-[11px] leading-relaxed text-slate-500">
              This preview is built from your text, link, hashtags and media. An approval request is sent to the owner
              before publishing — nothing goes live without approval. Multiple images are shown as a gallery.
            </p>
          </aside>
        </div>
      </div>

      <MediaAttachModal
        open={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        onConfirm={addPicks}
      />
    </div>
  );
}
