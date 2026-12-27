'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, AlertCircle, CheckCircle2, Send, Image as ImageIcon, Film, X } from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { CONTENT_FORMATS, PLATFORMS, SEGMENTS } from '@/lib/content-options';
import MediaSourcePicker, { PendingMediaPick } from '@/components/content/MediaSourcePicker';

interface TopicOption {
  id: string;
  title: string;
  businessSegment?: string;
  isActive: boolean;
}

const SOCIAL_PLATFORMS = PLATFORMS.filter((p) =>
  ['instagram', 'facebook', 'youtube', 'linkedin'].includes(p.value)
);

const MAX_UPLOAD_MB = 4;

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
  const [title, setTitle] = useState('');
  const [topicId, setTopicId] = useState('');
  const [format, setFormat] = useState('image_post');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['facebook', 'instagram']);
  const [businessSegment, setBusinessSegment] = useState('fmcg');
  const [message, setMessage] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [pendingMedia, setPendingMedia] = useState<PendingMediaPick | null>(null);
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
          const seg = list.find((t) => t.id === initialTopicId)?.businessSegment;
          if (seg) setBusinessSegment(seg);
        }
      })
      .catch(() => {
        if (mounted) setTopics([]);
      });
    return () => { mounted = false; };
  }, [initialTopicId]);

  const togglePlatform = (platform: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  };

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
      setError('Write the post message first — the owner approves the exact message shown on WhatsApp.');
      return;
    }
    const urlErr = validateHttpUrl(targetUrl, 'Target URL');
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
      setError('Media Library / Computer / AI se media choose karein YA media URL paste karein — dono ek saath nahi.');
      return;
    }
    if (scheduledFor) {
      const when = new Date(scheduledFor);
      if (Number.isNaN(when.getTime())) {
        setError('Scheduled time is invalid.');
        return;
      }
      if (when.getTime() <= Date.now()) {
        setError('Scheduled time must be in the future.');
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
          business_segment: businessSegment || undefined,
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
          ? `Saved, but a later step failed: ${err.message || 'unknown error'}. Open the content item to retry.`
          : err.message || 'Failed to create content item'
      );
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <Link href="/content/items" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6">
          <ArrowLeft className="w-4 h-4" /> Back to Content Items
        </Link>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8">
          <h1 className="text-xl font-bold text-slate-900 mb-1">Compose Post</h1>
          <p className="text-sm text-slate-500 mb-6">
            Write the message, add a target URL and an image/video, then send it to the owner&apos;s WhatsApp for
            approval. Nothing is posted to Facebook / Instagram / YouTube / LinkedIn until the owner approves the
            exact message, URL and media.
          </p>

          {error && (
            <div className="mb-5 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
            </div>
          )}
          {createdItemId && (
            <div className="mb-5 p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                Draft saved.{' '}
                <Link href={`/content/items/${createdItemId}`} className="font-medium underline">
                  Open the content item
                </Link>{' '}
                to upload media or send for approval.
              </span>
            </div>
          )}

          <div className="space-y-5">
            <div>
              <label htmlFor="content-title" className="block text-sm font-medium text-slate-700 mb-2">
                Internal Title / Heading *
              </label>
              <input
                id="content-title"
                type="text"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                placeholder="e.g. MargERP FMCG billing — Near-expiry alert post"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <p className="text-xs text-slate-500 mt-1">Shown in the content library and WhatsApp approval request.</p>
            </div>

            <div>
              <label htmlFor="content-message" className="block text-sm font-medium text-slate-700 mb-2">
                Post Message / Caption
              </label>
              <textarea
                id="content-message"
                rows={5}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                placeholder="Write the exact text that will be posted and shown to the owner on WhatsApp for approval..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
              <p className="text-xs text-slate-500 mt-1">
                Required before sending for approval. What you write here is exactly what the owner approves.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="content-target-url" className="block text-sm font-medium text-slate-700 mb-2">
                  Target URL / Link (optional)
                </label>
                <input
                  id="content-target-url"
                  type="url"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  placeholder="https://riteshenterprises.in/..."
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                />
                <p className="text-xs text-slate-500 mt-1">Appended to the post text when approved.</p>
              </div>
              <div>
                <label htmlFor="content-hashtags" className="block text-sm font-medium text-slate-700 mb-2">
                  Hashtags (optional)
                </label>
                <input
                  id="content-hashtags"
                  type="text"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  placeholder="#MargERP #FMCG #Billing"
                  value={hashtags}
                  onChange={(e) => setHashtags(e.target.value)}
                />
                <p className="text-xs text-slate-500 mt-1">Space or comma separated; # is added automatically.</p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 bg-slate-50/50 space-y-4">
              <div>
                <p className="text-sm font-medium text-slate-700">Image / Video (optional)</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Media Library se choose karein, computer se upload karein, ya AI se generate karein. Choose ki hui
                  media draft save karte hi content item se attach ho jayegi (aur Media Library me bhi rahegi).
                </p>
              </div>
              <MediaSourcePicker
                onPicked={(message, pick) => {
                  if (pick) setPendingMedia(pick);
                  setError('');
                }}
                activePick={pendingMedia}
              />
              {pendingMedia && (
                <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                  <div className="w-16 h-16 rounded-md border border-blue-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                    {pendingMedia.fileUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={resolveMediaUrl(pendingMedia.fileUrl)}
                        alt={pendingMedia.label}
                        className="w-full h-full object-cover"
                      />
                    ) : pendingMedia.kind === 'upload' &&
                      pendingMedia.file &&
                      /^image\//.test(pendingMedia.file.type) ? (
                      <PendingUploadThumb file={pendingMedia.file} label={pendingMedia.label} />
                    ) : (
                      <Film className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-blue-900 truncate">{pendingMedia.label}</p>
                    <p className="text-[11px] text-blue-800">
                      Selected (
                      {pendingMedia.kind === 'library'
                        ? 'Media Library'
                        : pendingMedia.kind === 'ai'
                          ? 'AI generated'
                          : 'Computer upload'}
                      ) — draft save karte hi attach hogi.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingMedia(null)}
                    className="px-2 py-1 rounded-md border border-blue-200 bg-white text-blue-800 hover:bg-blue-50 text-xs font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>
              )}
              <div>
                <label htmlFor="content-media-url" className="block text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5" /> Ya external image / video URL paste karein (YouTube / Vimeo links supported)
                </label>
                <input
                  id="content-media-url"
                  type="url"
                  disabled={!!pendingMedia}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm disabled:bg-slate-100"
                  placeholder="https://.../video.mp4 or https://youtube.com/shorts/..."
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                />
                <p className="text-xs text-slate-500 mt-1">
                  {pendingMedia
                    ? 'External URL use karne ke liye pehle upar selected media Remove karein.'
                    : `Direct URL large videos (above ${MAX_UPLOAD_MB} MB) ke liye use karein. YouTube Shorts / watch / youtu.be aur Vimeo links bhi chalte hain.`}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="content-topic" className="block text-sm font-medium text-slate-700 mb-2">
                  Topic (optional)
                </label>
                <select
                  id="content-topic"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  value={topicId}
                  onChange={(e) => {
                    setTopicId(e.target.value);
                    const t = topics.find((x) => x.id === e.target.value);
                    if (t?.businessSegment) setBusinessSegment(t.businessSegment);
                  }}
                >
                  <option value="">Standalone content (no topic)</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="content-segment" className="block text-sm font-medium text-slate-700 mb-2">
                  Business Segment
                </label>
                <select
                  id="content-segment"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  value={businessSegment}
                  onChange={(e) => setBusinessSegment(e.target.value)}
                >
                  {SEGMENTS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-700 mb-2">Format *</span>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {CONTENT_FORMATS.map((fmt) => (
                  <button
                    key={fmt.value}
                    type="button"
                    onClick={() => setFormat(fmt.value)}
                    className={`px-3 py-2 rounded-lg border text-sm font-medium transition text-left ${
                      format === fmt.value
                        ? 'bg-blue-100 border-blue-300 text-blue-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-700 mb-2">Target Platforms *</span>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {SOCIAL_PLATFORMS.map((p) => {
                  const active = selectedPlatforms.includes(p.value);
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => togglePlatform(p.value)}
                      aria-pressed={active}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition ${
                        active
                          ? 'bg-blue-100 border-blue-300 text-blue-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300'
                      }`}
                    >
                      <span className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] ${active ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300'}`}>
                        {active ? '✓' : ''}
                      </span>
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Publish targets. The same approval snapshot covers these platforms — changing them later requires a fresh approval.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="content-schedule" className="block text-sm font-medium text-slate-700 mb-2">
                  Schedule For (optional)
                </label>
                <input
                  id="content-schedule"
                  type="datetime-local"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                />
                <p className="text-xs text-slate-500 mt-1">
                  If set, the WhatsApp approval request is sent automatically before the scheduled time, and the post
                  is published at due time only after the owner approves.
                </p>
              </div>
              <div>
                <label htmlFor="content-priority" className="block text-sm font-medium text-slate-700 mb-2">
                  Priority: <span className="font-semibold text-slate-900">{priority}</span>
                </label>
                <input
                  id="content-priority"
                  type="range"
                  min="0"
                  max="10"
                  step="1"
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                  className="w-full accent-blue-600 mt-2"
                />
                <p className="text-xs text-slate-500 mt-1">Higher priority content appears first.</p>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Link href="/content/items" className="px-5 py-2 border border-slate-300 rounded-md text-sm font-medium text-slate-700 hover:bg-slate-50">
                Cancel
              </Link>
              <button
                type="button"
                onClick={() => handleSubmit('draft')}
                disabled={loading !== null}
                className="px-5 py-2 border border-slate-300 rounded-md text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
              >
                {loading === 'draft' ? 'Saving...' : 'Save as Draft'}
              </button>
              <button
                type="button"
                onClick={() => handleSubmit('approval')}
                disabled={loading !== null}
                className="px-6 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-md disabled:opacity-50 transition inline-flex items-center gap-2"
              >
                {loading === 'approval' ? (
                  'Sending...'
                ) : (
                  <>
                    <Send className="w-4 h-4" /> Save &amp; Send for WhatsApp Approval
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
