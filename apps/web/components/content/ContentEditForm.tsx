'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Film,
  Image as ImageIcon,
  Link2,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, apiUpload } from '@/lib/api';
import {
  CONTENT_FORMATS,
  PLATFORMS,
  SEGMENTS,
} from '@/lib/content-options';
import {
  latestVersionOf,
  normalizePlatformList,
  toLocalDatetimeInput,
  type PreviewItem,
  type PreviewMedia,
} from '@/lib/content-preview';
import ContentMedia, { isVideoMedia, resolveMediaSrc } from './ContentMedia';

type ChangeHandler = (message: string) => Promise<PreviewItem | null | void> | PreviewItem | null | void;

/* -------------------------------------------------------------------------- */
/* Media manager: upload, attach external image/video URL, remove, preview.   */
/* Shared by the Edit tab and the Media tab.                                  */
/* -------------------------------------------------------------------------- */

export function ContentMediaManager({
  item,
  onChanged,
  onError,
}: {
  item: PreviewItem;
  onChanged: ChangeHandler;
  onError?: (message: string) => void;
}) {
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaInputKey, setMediaInputKey] = useState(0);
  const [externalUrl, setExternalUrl] = useState('');
  const [externalType, setExternalType] = useState<'auto' | 'image' | 'video'>('auto');
  const [busy, setBusy] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');

  const fail = (message: string) => {
    setLocalError(message);
    onError?.(message);
  };

  const uploadMediaFile = async () => {
    if (!mediaFile) {
      fail('Choose an image or video file first.');
      return;
    }
    if (mediaFile.size > 4 * 1024 * 1024) {
      fail(
        'File is too large. Maximum upload size is 4 MB (Vercel limit). For larger videos attach a direct video URL instead.'
      );
      return;
    }
    setLocalError('');
    setBusy('upload');
    try {
      const fd = new FormData();
      fd.append('content_item_id', item.id);
      fd.append('file', mediaFile);
      const res = await apiUpload<any>('/api/media/upload', fd);
      setMediaFile(null);
      setMediaInputKey((k) => k + 1);
      await onChanged(res.message || 'Media uploaded and attached.');
    } catch (err: any) {
      fail(err.message || 'Media upload failed');
    } finally {
      setBusy(null);
    }
  };

  const attachMediaUrl = async () => {
    const trimmed = externalUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
      fail('Enter a valid http(s) image or video URL.');
      return;
    }
    let mediaType: 'image' | 'video';
    if (externalType === 'auto') {
      const knownVideoPage =
        /(?:youtube\.com\/(?:shorts|watch|embed|live)|youtu\.be\/|vimeo\.com\/)/i.test(trimmed);
      mediaType =
        /\.(mp4|mov|webm|m4v|ogv)(\?|#|$)/i.test(trimmed) ||
        /(?:video|reel|stream)/i.test(trimmed) ||
        knownVideoPage
          ? 'video'
          : 'image';
    } else {
      mediaType = externalType;
    }
    setLocalError('');
    setBusy('url');
    try {
      await api.patch(`/api/content/items/${item.id}`, {
        media_url: trimmed,
        media_type: mediaType,
      });
      setExternalUrl('');
      setExternalType('auto');
      await onChanged(
        `External ${mediaType} URL attached. Earlier approval was cleared — send for a fresh WhatsApp approval before publishing.`
      );
    } catch (err: any) {
      fail(err.message || 'Failed to attach media URL');
    } finally {
      setBusy(null);
    }
  };

  const removeMedia = async (media: PreviewMedia) => {
    if (
      !window.confirm(
        'Remove this image/video from the content? Earlier approval will be cleared.'
      )
    ) {
      return;
    }
    setLocalError('');
    setBusy(`remove:${media.id}`);
    try {
      const res = await api.delete<any>(`/api/content/items/${item.id}/media/${media.id}`);
      await onChanged(res.message || 'Media removed. Earlier approval was cleared.');
    } catch (err: any) {
      fail(err.message || 'Failed to remove media');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5" data-media-manager>
      <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/40 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Upload className="w-4 h-4" /> Attach image / video
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="upload-media-file" className="block text-xs font-medium text-slate-600 mb-1">
              Upload from device (image or video, max 4 MB)
            </label>
            <input
              key={mediaInputKey}
              id="upload-media-file"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
              onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            />
            {mediaFile && (
              <p className="text-xs text-slate-600 mt-1">
                {mediaFile.name} ({Math.round(mediaFile.size / 1024)} KB · {mediaFile.type || 'unknown type'})
              </p>
            )}
            <button
              type="button"
              id="upload-media-btn"
              onClick={uploadMediaFile}
              disabled={!mediaFile || busy !== null}
              className="mt-2 px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-md disabled:opacity-50"
            >
              {busy === 'upload' ? 'Uploading...' : 'Upload & attach'}
            </button>
          </div>
          <div>
            <label htmlFor="attach-media-url" className="block text-xs font-medium text-slate-600 mb-1">
              Or attach an image / video URL (YouTube / Vimeo links supported)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="attach-media-url"
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault();
                }}
                placeholder="https://.../image.jpg, https://.../video.mp4 or https://youtube.com/shorts/..."
                className="flex-1 min-w-[180px] px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
              />
              <select
                id="attach-media-type"
                aria-label="Media type"
                value={externalType}
                onChange={(e) => setExternalType(e.target.value as 'auto' | 'image' | 'video')}
                className="px-2 py-2 border border-slate-300 rounded-md bg-white text-xs"
              >
                <option value="auto">Auto-detect</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
              </select>
              <button
                type="button"
                id="attach-media-url-btn"
                onClick={attachMediaUrl}
                disabled={!externalUrl.trim() || busy !== null}
                className="px-3 py-2 bg-slate-900 text-white text-xs font-medium rounded-md disabled:opacity-50 whitespace-nowrap inline-flex items-center gap-1"
              >
                <Link2 className="w-3.5 h-3.5" /> {busy === 'url' ? 'Saving...' : 'Attach URL'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Videos without a file extension (CDN links) should be attached as type <strong>Video</strong>. YouTube
              Shorts / watch / youtu.be and Vimeo links are auto-detected as Video and play inline in the preview.
              Preview shows the full image/video, never cropped.
            </p>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Any media change clears earlier approval. On already-live content it also creates a new DRAFT version — the live post stays unchanged.
        </p>
      </div>

      {localError && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{localError}</span>
        </div>
      )}

      {item.media.length === 0 ? (
        <div className="text-center py-8 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
          <ImageIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500">No image or video attached to this content item yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-media-list>
          {item.media.map((m) => {
            const src = resolveMediaSrc(m);
            const video = isVideoMedia(m);
            return (
              <div key={m.id} className="border border-slate-200 rounded-lg p-3 bg-white space-y-2" data-media-card={m.id}>
                <div className="flex items-center gap-2 flex-wrap">
                  {video ? (
                    <Film className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-slate-500" />
                  )}
                  <span className="text-sm font-medium text-slate-900">{video ? 'VIDEO' : 'IMAGE'}</span>
                  {m.provider && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {m.provider}
                    </span>
                  )}
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${
                      String(m.status || 'READY').toUpperCase() === 'READY'
                        ? 'bg-green-50 text-green-700 border-green-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {m.status || 'READY'}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeMedia(m)}
                    disabled={busy !== null}
                    data-remove-media={m.id}
                    className="ml-auto px-2 py-1 rounded-md border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {busy === `remove:${m.id}` ? 'Removing...' : 'Remove'}
                  </button>
                </div>
                {String(m.status || 'READY').toUpperCase() === 'READY' && src ? (
                  <ContentMedia media={m} variant="full" />
                ) : (
                  <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">
                    Media status: {m.status || 'UNKNOWN'}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-slate-500 break-all">
                    {m.originalName || m.fileUrl || (m.provider === 'fal' ? 'AI generated media' : m.id)}
                  </p>
                  {src && (
                    <a
                      href={src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
                    >
                      Open file
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Full content edit form: post settings, base text, per-platform overrides.  */
/* -------------------------------------------------------------------------- */

interface EditFormState {
  title: string;
  format: string;
  segment: string;
  platforms: string[];
  priority: string;
  targetUrl: string;
  scheduleInput: string;
  caption: string;
  hook: string;
  script: string;
  cta: string;
  hashtags: string;
  imagePrompt: string;
  youtubeTitle: string;
  youtubeDescription: string;
  facebookCaption: string;
  instagramCaption: string;
  linkedinPost: string;
}

function buildInitialForm(item: PreviewItem): EditFormState {
  const version = latestVersionOf(item);
  return {
    title: item.title || '',
    format: item.format || 'image_post',
    segment: item.businessSegment || '',
    platforms: normalizePlatformList(item.targetPlatforms).length
      ? normalizePlatformList(item.targetPlatforms)
      : ['facebook'],
    priority: String(item.priority ?? 0),
    targetUrl: item.targetUrl || '',
    scheduleInput: toLocalDatetimeInput(item.scheduledFor),
    caption: version?.caption || '',
    hook: version?.hook || '',
    script: version?.script || '',
    cta: version?.cta || '',
    hashtags: (Array.isArray(version?.hashtags) ? version?.hashtags || [] : []).join(' '),
    imagePrompt: version?.imagePrompt || '',
    youtubeTitle: version?.youtubeTitle || '',
    youtubeDescription: version?.youtubeDescription || '',
    facebookCaption: version?.facebookCaption || '',
    instagramCaption: version?.instagramCaption || '',
    linkedinPost: version?.linkedinPost || '',
  };
}

function FieldLabel({
  htmlFor,
  children,
  hint,
}: {
  htmlFor: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-medium text-slate-600 mb-1">
      {children}
      {hint && <span className="ml-1 font-normal text-slate-400">{hint}</span>}
    </label>
  );
}

const inputClass =
  'w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400';

export default function ContentEditForm({
  item,
  onChanged,
  onCancel,
  onViewPreviews,
}: {
  item: PreviewItem;
  onChanged: ChangeHandler;
  onCancel?: () => void;
  onViewPreviews?: () => void;
}) {
  const latest = latestVersionOf(item);
  const [form, setForm] = useState<EditFormState>(() => buildInitialForm(item));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [mediaError, setMediaError] = useState('');

  // Re-sync only when a different content item is opened. While editing this
  // item, keep the user's unsaved text even if media changes create a new
  // revision (the form unmounts on tab switch and re-initialises from server).
  useEffect(() => {
    setForm(buildInitialForm(item));
  }, [item.id]);

  const liveLike = item.status === 'PUBLISHED' || item.status === 'ARCHIVED';

  const set = <K extends keyof EditFormState>(key: K, value: EditFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const togglePlatform = (value: string) => {
    setForm((prev) => {
      const has = prev.platforms.includes(value);
      if (has && prev.platforms.length === 1) return prev; // keep at least one platform
      return {
        ...prev,
        platforms: has
          ? prev.platforms.filter((p) => p !== value)
          : [...prev.platforms, value],
      };
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const title = form.title.trim();
    if (!title) {
      setError('Title is required.');
      return;
    }
    if (form.platforms.length === 0) {
      setError('Select at least one target platform.');
      return;
    }
    const priority = Number(form.priority);
    if (!Number.isInteger(priority) || priority < 0 || priority > 10) {
      setError('Priority must be a whole number between 0 and 10.');
      return;
    }
    const targetUrl = form.targetUrl.trim();
    if (targetUrl && !/^https?:\/\//i.test(targetUrl)) {
      setError('Target URL must start with http:// or https:// (or leave it blank).');
      return;
    }

    const initialScheduleInput = toLocalDatetimeInput(item.scheduledFor);
    const scheduleChanged = form.scheduleInput !== initialScheduleInput;
    // Only send the schedule when the user actually changed it. Untouched
    // schedules (including stale past ones on live posts) are left to the server.
    let scheduledForPayload: string | null | undefined = undefined;
    if (scheduleChanged) {
      if (!form.scheduleInput) {
        scheduledForPayload = null;
      } else {
        const when = new Date(form.scheduleInput);
        if (Number.isNaN(when.getTime())) {
          setError('Scheduled date/time is invalid.');
          return;
        }
        if (when.getTime() <= Date.now()) {
          setError('Scheduled time must be in the future (or clear it to save as unscheduled draft).');
          return;
        }
        scheduledForPayload = when.toISOString();
      }
    }

    const tags = form.hashtags
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tags.length > 40) {
      setError('Maximum 40 hashtags are allowed.');
      return;
    }

    const payload: Record<string, any> = {
      title,
      format: form.format,
      target_platforms: form.platforms,
      priority,
      target_url: targetUrl || null,
      ...(scheduledForPayload !== undefined ? { scheduled_for: scheduledForPayload } : {}),
      caption: form.caption.trim() ? form.caption : null,
      hook: form.hook.trim() || null,
      script: form.script.trim() ? form.script : null,
      cta: form.cta.trim() || null,
      hashtags: tags,
      image_prompt: form.imagePrompt.trim() || null,
      youtube_title: form.youtubeTitle.trim() || null,
      youtube_description: form.youtubeDescription.trim() ? form.youtubeDescription : null,
      facebook_caption: form.facebookCaption.trim() ? form.facebookCaption : null,
      instagram_caption: form.instagramCaption.trim() ? form.instagramCaption : null,
      linkedin_post: form.linkedinPost.trim() ? form.linkedinPost : null,
    };
    if (form.segment) payload.business_segment = form.segment;

    setSaving(true);
    try {
      const res = await api.patch<any>(`/api/content/items/${item.id}/edit`, payload);
      const refreshed = await onChanged(res.message || 'Changes saved.');
      // Re-sync from the saved server state (normalised text, cleared stale
      // schedule on a new live revision, etc.).
      if (refreshed) setForm(buildInitialForm(refreshed));
    } catch (err: any) {
      setError(err.message || 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-6" data-content-edit-form>
      <div
        className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
          liveLike
            ? 'bg-amber-50 border-amber-200 text-amber-900'
            : item.status === 'DRAFT'
            ? 'bg-slate-50 border-slate-200 text-slate-600'
            : 'bg-blue-50 border-blue-200 text-blue-900'
        }`}
      >
        {liveLike ? (
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
        ) : (
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
        )}
        <div className="space-y-1">
          {liveLike ? (
            <>
              <p className="font-semibold">This content is already live.</p>
              <p>
                Saving text, per-platform caption, URL, platform, schedule or media changes creates a new DRAFT version (v
                {(latest?.versionNumber || 1) + 1}) — the already-published post stays unchanged. Send the new version for fresh WhatsApp approval, then schedule or publish it.
              </p>
            </>
          ) : item.status === 'DRAFT' ? (
            <p>
              Changes save to the latest version{latest ? ` (v${latest.versionNumber})` : ''}. Send for WhatsApp approval when it is ready to go live.
            </p>
          ) : (
            <>
              <p className="font-semibold">Editing clears the existing approval.</p>
              <p>
                Any change to text, platforms, URL, schedule or media resets this content to DRAFT. Send it for a fresh WhatsApp approval before publishing.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Post details */}
      <section className="border border-slate-200 rounded-lg p-4 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">Post details</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <FieldLabel htmlFor="edit-title">Title</FieldLabel>
            <input
              id="edit-title"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              className={inputClass}
              placeholder="Internal title for this post"
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-format">Format</FieldLabel>
            <select
              id="edit-format"
              value={form.format}
              onChange={(e) => set('format', e.target.value)}
              className={inputClass}
            >
              {CONTENT_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="edit-segment">Business segment</FieldLabel>
            <select
              id="edit-segment"
              value={form.segment}
              onChange={(e) => set('segment', e.target.value)}
              className={inputClass}
            >
              <option value="">— Not set —</option>
              {SEGMENTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="edit-priority">Priority (0–10)</FieldLabel>
            <input
              id="edit-priority"
              type="number"
              min={0}
              max={10}
              step={1}
              value={form.priority}
              onChange={(e) => set('priority', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-form-target-url">Target URL (added to post text)</FieldLabel>
            <input
              id="edit-form-target-url"
              type="url"
              value={form.targetUrl}
              onChange={(e) => set('targetUrl', e.target.value)}
              placeholder="https://riteshenterprises.in/..."
              className={inputClass}
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-form-schedule">Scheduled publish time</FieldLabel>
            <input
              id="edit-form-schedule"
              type="datetime-local"
              value={form.scheduleInput}
              onChange={(e) => set('scheduleInput', e.target.value)}
              className={inputClass}
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Leave blank for an unscheduled draft. Approved posts publish at this time through the scheduled cron.
            </p>
          </div>
          <div className="md:col-span-2">
            <p className="block text-xs font-medium text-slate-600 mb-1.5">Target platforms</p>
            <div className="flex flex-wrap gap-2" data-platform-picker>
              {PLATFORMS.map((p) => {
                const active = form.platforms.includes(p.value);
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => togglePlatform(p.value)}
                    data-platform-toggle={p.value}
                    aria-pressed={active}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Platform previews and live publishing targets follow this selection.
            </p>
          </div>
        </div>
      </section>

      {/* Base text */}
      <section className="border border-slate-200 rounded-lg p-4 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Caption / message (base for all platforms)</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            This is the main post text. Platform-specific boxes below override it where filled.
          </p>
        </div>
        <div>
          <FieldLabel htmlFor="edit-caption">Caption / Message</FieldLabel>
          <textarea
            id="edit-caption"
            rows={4}
            value={form.caption}
            onChange={(e) => set('caption', e.target.value)}
            className={inputClass}
            placeholder="Main post text or WhatsApp message"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="edit-hook">Hook</FieldLabel>
            <input
              id="edit-hook"
              value={form.hook}
              onChange={(e) => set('hook', e.target.value)}
              className={inputClass}
              placeholder="Attention-grabbing first line"
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-cta">CTA</FieldLabel>
            <input
              id="edit-cta"
              value={form.cta}
              onChange={(e) => set('cta', e.target.value)}
              className={inputClass}
              placeholder="Call now for a free demo"
            />
          </div>
          <div className="md:col-span-2">
            <FieldLabel htmlFor="edit-script">Script (reels / videos)</FieldLabel>
            <textarea
              id="edit-script"
              rows={3}
              value={form.script}
              onChange={(e) => set('script', e.target.value)}
              className={inputClass}
              placeholder="Scene-by-scene script or voiceover"
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-hashtags">Hashtags (space or comma separated)</FieldLabel>
            <input
              id="edit-hashtags"
              value={form.hashtags}
              onChange={(e) => set('hashtags', e.target.value)}
              className={inputClass}
              placeholder="#MargERP #FMCG"
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-image-prompt">Image prompt</FieldLabel>
            <input
              id="edit-image-prompt"
              value={form.imagePrompt}
              onChange={(e) => set('imagePrompt', e.target.value)}
              className={inputClass}
              placeholder="Prompt used for AI image generation"
            />
          </div>
        </div>
      </section>

      {/* Per-platform overrides */}
      <section className="border border-slate-200 rounded-lg p-4 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Platform-specific captions (optional overrides)</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Leave a box blank to use the base caption. The target URL is appended automatically on platforms where it is posted.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="edit-facebook-caption">Facebook caption</FieldLabel>
            <textarea
              id="edit-facebook-caption"
              rows={3}
              value={form.facebookCaption}
              onChange={(e) => set('facebookCaption', e.target.value)}
              className={inputClass}
              placeholder="Leave blank to use the base caption"
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-instagram-caption">Instagram caption</FieldLabel>
            <textarea
              id="edit-instagram-caption"
              rows={3}
              value={form.instagramCaption}
              onChange={(e) => set('instagramCaption', e.target.value)}
              className={inputClass}
              placeholder="Leave blank to use the base caption"
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-linkedin-post">LinkedIn post</FieldLabel>
            <textarea
              id="edit-linkedin-post"
              rows={3}
              value={form.linkedinPost}
              onChange={(e) => set('linkedinPost', e.target.value)}
              className={inputClass}
              placeholder="Leave blank to use the base caption"
            />
          </div>
          <div className="space-y-3">
            <div>
              <FieldLabel htmlFor="edit-youtube-title">YouTube title</FieldLabel>
              <input
                id="edit-youtube-title"
                value={form.youtubeTitle}
                onChange={(e) => set('youtubeTitle', e.target.value)}
                className={inputClass}
                placeholder="Leave blank to use the caption"
              />
            </div>
            <div>
              <FieldLabel htmlFor="edit-youtube-description">YouTube description</FieldLabel>
              <textarea
                id="edit-youtube-description"
                rows={2}
                value={form.youtubeDescription}
                onChange={(e) => set('youtubeDescription', e.target.value)}
                className={inputClass}
                placeholder="Leave blank to use the caption"
              />
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div
          className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          id="save-content-edit"
          disabled={saving}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-md disabled:opacity-50 inline-flex items-center gap-2"
        >
          {saving ? (
            <ChevronDown className="w-4 h-4 animate-bounce" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          {saving ? 'Saving...' : 'Save changes'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-md disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <X className="w-4 h-4" /> Cancel
          </button>
        )}
        {onViewPreviews && (
          <button
            type="button"
            onClick={onViewPreviews}
            className="px-4 py-2 border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-sm font-medium rounded-md"
          >
            View platform previews
          </button>
        )}
        <p className="text-[11px] text-slate-500 w-full sm:w-auto sm:ml-auto">
          Saving checks for real changes — unchanged fields are left as-is.
        </p>
      </div>

      {/* Media */}
      <section className="border-t border-slate-200 pt-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Image / video</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Upload, replace or remove media. Media changes are saved immediately and clear earlier approval.
          </p>
        </div>
        {mediaError && (
          <p className="text-xs text-red-700">{mediaError}</p>
        )}
        <ContentMediaManager
          item={item}
          onError={setMediaError}
          onChanged={async (message) => {
            setMediaError('');
            const refreshed = await onChanged(message);
            // Media-only changes must not wipe unsaved text edits; only the
            // schedule field follows the server (a live revision may clear it).
            if (refreshed) {
              setForm((prev) => ({
                ...prev,
                scheduleInput: toLocalDatetimeInput(refreshed.scheduledFor),
              }));
            }
          }}
        />
      </section>
    </form>
  );
}
