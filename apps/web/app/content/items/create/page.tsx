'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Send,
  Image as ImageIcon,
  Film,
  X,
  Sparkles,
  Eye,
  ChevronDown,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { CONTENT_FORMAT_OPTIONS, PLATFORMS } from '@/lib/content-options';
import MediaSourcePicker, { PendingMediaPick } from '@/components/content/MediaSourcePicker';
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

const MAX_UPLOAD_MB = 4;

// One-click starters for common posts. Clicking a template only sets the
// content type / platforms and fills the message field when it is still empty.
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
    hint: 'Discount ya scheme announce karein',
    format: 'image_post',
    platforms: ['facebook', 'instagram'],
    message:
      '🎉 [Offer ka naam]\n\n[2 lines me offer batayein — kya milega, kiske liye, kab tak valid hai]\n\n📞 Aaj hi call karein: [phone number]\n🌐 Website: [website]',
    hashtags: '#MargERP #Offer',
  },
  {
    key: 'feature',
    label: 'Product Feature Post',
    hint: 'Ek feature aur uska fayda',
    format: 'text_post',
    platforms: ['facebook', 'instagram'],
    message:
      'Aaj ka feature: [feature ka naam]\n\n[1-2 lines me benefit batayein — customer ka time/paisa kaise bachta hai]\n\nFree demo ke liye call karein: [phone number]',
    hashtags: '#MargERP #Business',
  },
  {
    key: 'reel',
    label: 'Reel / Short Video',
    hint: 'Chhote video ka script',
    format: 'reel',
    platforms: ['facebook', 'instagram'],
    message:
      'Hook: [Pehli line jo viewer ko rukne par majboor kare]\n\nVideo me dikhayein:\n1. [Point 1]\n2. [Point 2]\n3. [Point 3]\n\nCTA: [Call / WhatsApp number]',
    hashtags: '#Reels #MargERP',
  },
  {
    key: 'greeting',
    label: 'Festival / Greeting Post',
    hint: 'Tyohaar ya special day ki wish',
    format: 'image_post',
    platforms: ['facebook', 'instagram'],
    message:
      '🎊 [Festival / Occasion] ki hardik shubhkamnayein!\n\n[Apne business ki 1 line aur customer ke liye dhanyavaad]\n\n📞 [phone number]',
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

function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm|m4v|ogv)(\?|#|$)/i.test(url) || /(?:video|reel|stream)/i.test(url);
}

function PendingUploadThumb({ file, label }: { file: File; label: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  if (!src) return <Film className="w-6 h-6 text-slate-400" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={label} className="w-full h-full object-cover" />;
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
  const [mediaUrl, setMediaUrl] = useState('');
  const [pendingMedia, setPendingMedia] = useState<PendingMediaPick | null>(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [priority, setPriority] = useState(3);
  const [loading, setLoading] = useState<'draft' | 'approval' | null>(null);
  const [error, setError] = useState('');
  const [createdItemId, setCreatedItemId] = useState('');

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

  // Local object URL so a just-picked computer upload also shows up in the
  // live preview before the draft is saved.
  useEffect(() => {
    if (pendingMedia?.kind === 'upload' && pendingMedia.file) {
      const url = URL.createObjectURL(pendingMedia.file);
      setUploadPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setUploadPreviewUrl('');
  }, [pendingMedia]);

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

  // Live Facebook / Instagram preview built from the current form values.
  const draftPreview: PreviewItem = useMemo(() => {
    const tags = parseHashtags(hashtags);
    const previewMedia: PreviewMedia[] = [];
    if (pendingMedia) {
      const url = pendingMedia.fileUrl || uploadPreviewUrl;
      if (url) {
        const type =
          pendingMedia.kind === 'upload' && pendingMedia.file
            ? pendingMedia.file.type.startsWith('video/')
              ? 'VIDEO'
              : 'IMAGE'
            : isVideoUrl(url) || (pendingMedia.kind === 'library' && /video|reel/i.test(pendingMedia.label))
              ? 'VIDEO'
              : 'IMAGE';
        previewMedia.push({
          id: `draft-media-${pendingMedia.kind}`,
          mediaType: type,
          status: 'READY',
          fileUrl: url,
          originalName: pendingMedia.label,
        });
      }
    } else if (mediaUrl.trim() && /^https?:\/\//i.test(mediaUrl.trim())) {
      const url = mediaUrl.trim();
      previewMedia.push({
        id: 'draft-media-url',
        mediaType: isVideoUrl(url) ? 'VIDEO' : 'IMAGE',
        status: 'READY',
        fileUrl: url,
      });
    }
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
  }, [title, format, selectedPlatforms, targetUrl, priority, message, hashtags, pendingMedia, uploadPreviewUrl, mediaUrl, accounts]);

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
      setError('Pehle post ka text likhein — owner wahi exact message approve karega.');
      return;
    }
    const urlErr = validateHttpUrl(targetUrl, 'Link');
    if (urlErr) {
      setError(urlErr);
      return;
    }
    const mediaUrlErr = validateHttpUrl(mediaUrl, 'Media URL');
    if (mediaUrlErr) {
      setError(mediaUrlErr);
      return;
    }
    if (pendingMedia && mediaUrl.trim()) {
      setError('Media Library / Computer se media choose karein YA media URL paste karein — dono ek saath nahi.');
      return;
    }
    if (scheduledFor) {
      const when = new Date(scheduledFor);
      if (Number.isNaN(when.getTime())) {
        setError('Publish ka time sahi nahi hai.');
        return;
      }
      if (when.getTime() <= Date.now()) {
        setError('Publish ka time aane wale samay me hona chahiye.');
        return;
      }
    }

    setLoading(action);
    let itemId = createdItemId;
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
        if (mediaUrl.trim() && !pendingMedia) payload.media_url = mediaUrl.trim();

        const res = await api.post<{ item: { id: string } }>('/api/content/items', payload);
        itemId = res.item.id;
        setCreatedItemId(itemId);
      }

      if (pendingMedia) {
        if (pendingMedia.kind === 'upload' && pendingMedia.file) {
          const fd = new FormData();
          fd.append('content_item_id', itemId);
          fd.append('file', pendingMedia.file);
          await apiUpload('/api/media/upload', fd);
        } else if (pendingMedia.mediaId) {
          await api.post(`/api/media/${pendingMedia.mediaId}/attach`, { content_item_id: itemId });
        }
        setPendingMedia(null);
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
              ? 'Manual WhatsApp approval request created. No automatic message was sent — open the item, copy/send the message from your own WhatsApp, then Approve it on the website.'
              : mock
                ? 'Approval request created in MOCK WhatsApp mode (simulated, not delivered to a real phone). Approve it on the Approvals page.'
                : 'WhatsApp approval request sent to the owner. Post only after approval.'
            : sched.message || 'Saved. Send the content for WhatsApp approval before it can be published.'
        );
        router.push(`/content/items/${itemId}?approval=${requested ? 'requested' : 'pending'}&mock=${mock ? '1' : '0'}&manual=${manual ? '1' : '0'}&notice=${notice}`);
        return;
      }

      router.push(`/content/items/${itemId}`);
    } catch (err: any) {
      setError(
        createdItemId
          ? `Save ho gaya, par agla step fail hua: ${err.message || 'unknown error'}. Content item khol kar dobara try karein.`
          : err.message || 'Content save nahi ho paya'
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
            <h1 className="page-title mt-1 mb-1">Naya Content Likho</h1>
            <p className="mb-5 text-sm leading-relaxed text-slate-600">
              Bas <strong>title + post ka text</strong> likhein, chahiye to <strong>photo/video</strong> lagayein — right
              side me <strong>live Facebook / Instagram preview</strong> saath-saath dikhega. Owner approve karega tabhi
              post publish hoga.
            </p>

            {/* Quick start templates */}
            <div className="mb-6 rounded-2xl border border-brand-200 bg-brand-50/60 p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Sparkles className="w-4 h-4 text-brand-600" /> Quick Start — kya banana hai?
              </p>
              <p className="mt-0.5 mb-3 text-xs text-slate-600">
                Ek option chunein — format aur platforms set ho jayenge, aur khaali message me ready sample bhar jayega.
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
                  Draft save ho gaya.{' '}
                  <Link href={`/content/items/${createdItemId}`} className="font-medium underline">
                    Content khol kar
                  </Link>{' '}
                  media upload karein ya approval ke liye bhejein.
                </span>
              </div>
            )}

            <div className="space-y-5">
              <div>
                <label htmlFor="content-title" className="mb-2 block text-sm font-medium text-slate-700">
                  1. Title * <span className="font-normal text-slate-500">(library me pehchan ke liye)</span>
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
                <p className="mt-1 text-xs text-slate-500">Ye sirf aapko content pehchanne ke liye hai — customer ko nahi dikhta.</p>
              </div>

              <div>
                <label htmlFor="content-message" className="mb-2 block text-sm font-medium text-slate-700">
                  2. Post ka text / caption *
                </label>
                <textarea
                  id="content-message"
                  rows={5}
                  className="input"
                  placeholder="Yahan exact post ka text likhein — jo customer ko dikhega wahi owner approval ke liye jayega..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
                <p className="mt-1 text-xs text-slate-500">
                  Jo yahan likha hai, owner wahi exact message approve karega. Right side preview me turant dikh raha hai.
                </p>
              </div>

              {/* Media */}
              <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                <div>
                  <p className="text-sm font-medium text-slate-700">3. Photo / Video (optional)</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Media Library se choose karein ya computer se upload karein — live preview me turant dikhega.
                  </p>
                </div>
                <MediaSourcePicker
                  onPicked={(msg, pick) => {
                    if (pick) setPendingMedia(pick);
                    setError('');
                  }}
                  activePick={pendingMedia}
                />
                {pendingMedia && (
                  <div className="flex items-center gap-3 rounded-lg border border-brand-200 bg-brand-50/60 p-3">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-brand-200 bg-white">
                      {pendingMedia.fileUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolveMediaUrl(pendingMedia.fileUrl)}
                          alt={pendingMedia.label}
                          className="h-full w-full object-cover"
                        />
                      ) : pendingMedia.kind === 'upload' &&
                        pendingMedia.file &&
                        /^image\//.test(pendingMedia.file.type) ? (
                        <PendingUploadThumb file={pendingMedia.file} label={pendingMedia.label} />
                      ) : (
                        <Film className="h-6 w-6 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-brand-900">{pendingMedia.label}</p>
                      <p className="text-[11px] text-brand-800">
                        Selected ({pendingMedia.kind === 'library' ? 'Media Library' : 'Computer upload'}) — draft save
                        karte hi attach hogi.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingMedia(null)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-brand-200 bg-white px-2 py-1 text-xs font-medium text-brand-800 hover:bg-brand-50"
                    >
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                )}
                <div>
                  <label htmlFor="content-media-url" className="mb-1 flex items-center gap-1 text-xs font-medium text-slate-600">
                    <ImageIcon className="h-3.5 w-3.5" /> Ya image / video ka direct link paste karein
                  </label>
                  <input
                    id="content-media-url"
                    type="url"
                    disabled={!!pendingMedia}
                    className="input text-sm disabled:bg-slate-100"
                    placeholder="https://.../image.jpg ya https://.../video.mp4"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    {pendingMedia
                      ? 'External URL use karne ke liye pehle upar selected media Remove karein.'
                      : `Direct media URL large videos (above ${MAX_UPLOAD_MB} MB) ke liye use karein.`}
                  </p>
                </div>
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
                    <option value="">Koi topic nahi (alag content)</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-500">Ek topic ke andar multiple content ho sakte hain.</p>
                </div>
                <div>
                  <span className="mb-2 block text-sm font-medium text-slate-700">
                    Kahan publish karna hai? *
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
                <span className="mb-2 block text-sm font-medium text-slate-700">Content ka type *</span>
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
                <p className="mt-1 text-xs text-slate-500">Post ke neeche website link lagana ho to daalein — preview me bhi jud jayega.</p>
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
                <p className="mt-1 text-xs text-slate-500">Space ya comma se alag karein — # apne aap jud jata hai.</p>
              </div>

              {/* Advanced: schedule + priority */}
              <details className="group rounded-lg border border-slate-200 bg-slate-50/40">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-slate-700">
                  <span className="inline-flex items-center gap-2">
                    <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                    Advanced options — Schedule aur Priority (optional)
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
                      Kab publish karna hai?
                    </label>
                    <input
                      id="content-schedule"
                      type="datetime-local"
                      className="input"
                      value={scheduledFor}
                      onChange={(e) => setScheduledFor(e.target.value)}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Time set karenge to owner approve karega tabhi due time par post auto-publish hoga. Khaali chhodenge
                      to approval ke baad aaj hi publish kar sakte hain.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="content-priority" className="mb-2 block text-sm font-medium text-slate-700">
                      Priority (0 = normal, 10 = sabse pehle):{' '}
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
                    <p className="mt-1 text-xs text-slate-500">Zyada priority wala content list me upar dikhta hai.</p>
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
                  {loading === 'draft' ? 'Saving...' : 'Draft me Save karein'}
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
                      <Send className="w-4 h-4" /> Save &amp; Approval ke liye bhejein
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
                    Facebook aur Instagram par post aisa dikhega — likhte waqt turant update hota hai.
                  </p>
                </div>
              </div>
            </div>

            {previewPlatforms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                Preview dekhne ke liye kam se kam ek platform (Facebook ya Instagram) select karein.
              </div>
            ) : (
              previewPlatforms.map((p) => (
                <PlatformPreviewCard key={p.value} item={draftPreview} platform={p.value} />
              ))
            )}

            <p className="px-1 text-[11px] leading-relaxed text-slate-500">
              Ye preview aapke likhe text, link, hashtags aur media se banta hai. Publish karne se pehle owner ko WhatsApp
              approval request bhejni hogi — bina approval ke kuch publish nahi hota.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
