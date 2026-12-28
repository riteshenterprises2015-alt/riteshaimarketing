'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Eye,
  Film,
  Image as ImageIcon,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, apiUpload } from '@/lib/api';
import MediaAttachModal, { type DraftMediaPick } from './MediaAttachModal';
import { PlatformPreviewCard } from './PlatformPreview';
import {
  CONTENT_FORMAT_OPTIONS,
  PLATFORMS,
  formatLabel,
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
/* Media manager: Media Library / Computer upload / external                  */
/* URL attach, remove, preview. Shared by the Edit tab and the Media tab.     */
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
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');
  const [notice, setNotice] = useState('');

  const fail = (message: string) => {
    setLocalError(message);
    onError?.(message);
  };

  const attachPicks = async (picks: DraftMediaPick[]) => {
    setLocalError('');
    setNotice('');
    const attached: string[] = [];
    const failed: string[] = [];
    for (const pick of picks) {
      try {
        if (pick.kind === 'library' && pick.mediaId) {
          await api.post(`/api/media/${pick.mediaId}/attach`, { content_item_id: item.id });
          attached.push(pick.label);
        } else if (pick.kind === 'upload' && pick.file) {
          const fd = new FormData();
          fd.append('content_item_id', item.id);
          fd.append('file', pick.file);
          await apiUpload('/api/media/upload', fd);
          attached.push(pick.label);
        } else if (pick.kind === 'url' && pick.fileUrl) {
          await api.patch(`/api/content/items/${item.id}`, {
            media_url: pick.fileUrl,
            media_type: pick.mediaType.toLowerCase(),
          });
          attached.push(pick.label);
        }
      } catch (err: any) {
        failed.push(`${pick.label}: ${err?.message || 'failed'}`);
      }
    }
    if (attached.length > 0) {
      const message =
        attached.length === 1
          ? 'Media attached. Earlier approval was cleared — send for fresh approval before publishing.'
          : `${attached.length} media items attached. Earlier approval was cleared — send for fresh approval before publishing.`;
      await onChanged(message);
      setNotice(message);
    }
    if (failed.length > 0) {
      const message = `Could not attach: ${failed.join('; ')}`;
      fail(message);
      throw new Error(message);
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
    setNotice('');
    setBusy(`remove:${media.id}`);
    try {
      await api.delete<any>(`/api/content/items/${item.id}/media/${media.id}`);
      await onChanged('Media removed. Earlier approval was cleared — send for fresh approval before publishing.');
    } catch (err: any) {
      fail(err.message || 'Failed to remove media');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4" data-media-manager>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {item.media.length > 0
            ? `${item.media.length} media item${item.media.length === 1 ? '' : 's'} attached. Add more or remove below.`
            : 'No media attached yet. Attach images from your library, upload from your computer, or paste a direct link.'}
        </p>
        <button
          type="button"
          id="open-media-attach-modal"
          onClick={() => setModalOpen(true)}
          disabled={busy !== null}
          className="btn-secondary btn-sm"
        >
          <Upload className="w-3.5 h-3.5" /> Attach media
        </button>
      </div>

      <p className="text-[11px] text-slate-500">
        Any media change clears earlier approval. On already-live content it also creates a new DRAFT version — the
        live post stays unchanged. Multiple images are shown as a gallery in the preview.
      </p>

      {notice && (
        <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> <span>{notice}</span>
        </div>
      )}

      {localError && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{localError}</span>
        </div>
      )}

      {item.media.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 py-8 text-center">
          <ImageIcon className="mx-auto mb-2 w-8 h-8 text-slate-300" />
          <p className="text-sm text-slate-500">No image or video attached to this content item yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2" data-media-list>
          {item.media.map((m) => {
            const src = resolveMediaSrc(m);
            const video = isVideoMedia(m);
            return (
              <div key={m.id} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3" data-media-card={m.id}>
                <div className="flex flex-wrap items-center gap-2">
                  {video ? (
                    <Film className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-slate-500" />
                  )}
                  <span className="text-sm font-medium text-slate-900">{video ? 'VIDEO' : 'IMAGE'}</span>
                  {m.provider && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                      {m.provider}
                    </span>
                  )}
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                      String(m.status || 'READY').toUpperCase() === 'READY'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-amber-200 bg-amber-50 text-amber-700'
                    }`}
                  >
                    {m.status || 'READY'}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeMedia(m)}
                    disabled={busy !== null}
                    data-remove-media={m.id}
                    className="ml-auto inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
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
                  <p className="break-all text-xs text-slate-500">
                    {m.originalName || m.fileUrl || m.id}
                  </p>
                  {src && (
                    <a
                      href={src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="whitespace-nowrap text-xs font-medium text-brand-600 hover:underline"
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

      <MediaAttachModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onConfirm={attachPicks}
        alreadyAttachedIds={item.media.map((m) => m.id)}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Full content edit form: simple fields + live FB/IG preview.                */
/* Legacy-only fields (hook, script, cta, image prompt, YouTube/LinkedIn) are */
/* intentionally NOT sent unless changed here, so old saved values stay safe. */
/* -------------------------------------------------------------------------- */

interface EditFormState {
  title: string;
  format: string;
  platforms: string[];
  priority: string;
  targetUrl: string;
  scheduleInput: string;
  caption: string;
  hashtags: string;
  facebookCaption: string;
  instagramCaption: string;
}

function buildInitialForm(item: PreviewItem): EditFormState {
  const version = latestVersionOf(item);
  return {
    title: item.title || '',
    format: item.format || 'image_post',
    // Only Facebook / Instagram are editable live targets. Legacy platform
    // values (YouTube / LinkedIn / Ads) stay in the saved payload untouched.
    platforms: normalizePlatformList(item.targetPlatforms).filter(
      (p) => p === 'facebook' || p === 'instagram'
    ),
    priority: String(item.priority ?? 0),
    targetUrl: item.targetUrl || '',
    scheduleInput: toLocalDatetimeInput(item.scheduledFor),
    caption: version?.caption || '',
    hashtags: (Array.isArray(version?.hashtags) ? version?.hashtags || [] : []).join(' '),
    facebookCaption: version?.facebookCaption || '',
    instagramCaption: version?.instagramCaption || '',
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
    <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-slate-600">
      {children}
      {hint && <span className="ml-1 font-normal text-slate-400">{hint}</span>}
    </label>
  );
}

function splitTags(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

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

  // Live preview built from the current (unsaved) form values.
  const previewItem: PreviewItem = useMemo(() => {
    const tags = splitTags(form.hashtags);
    const parsedSchedule = form.scheduleInput ? new Date(form.scheduleInput) : null;
    const scheduledFor =
      parsedSchedule && !Number.isNaN(parsedSchedule.getTime())
        ? parsedSchedule.toISOString()
        : null;
    const hasPreviewVersion = !!latest || form.caption.trim().length > 0;
    return {
      ...item,
      title: form.title.trim() || item.title,
      format: form.format,
      targetPlatforms: form.platforms,
      targetUrl: form.targetUrl.trim() || null,
      scheduledFor,
      priority: Number(form.priority) || 0,
      versions: hasPreviewVersion
        ? [
            {
              id: latest?.id || 'draft-edit',
              versionNumber: latest?.versionNumber || 1,
              caption: form.caption,
              facebookCaption: form.facebookCaption.trim() ? form.facebookCaption : null,
              instagramCaption: form.instagramCaption.trim() ? form.instagramCaption : null,
              hashtags: tags,
            },
          ]
        : [],
    };
  }, [form, item, latest]);

  const previewPlatforms = PLATFORMS.filter((p) => form.platforms.includes(p.value)).map(
    (p) => p.value
  );
  const preservedLegacyPlatforms = normalizePlatformList(item.targetPlatforms).filter(
    (p) => p !== 'facebook' && p !== 'instagram'
  );
  const combinedPlatforms = Array.from(
    new Set([...form.platforms, ...preservedLegacyPlatforms])
  );
  const formatIsLegacy = !CONTENT_FORMAT_OPTIONS.some((f) => f.value === form.format);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const title = form.title.trim();
    if (!title) {
      setError('Title is required.');
      return;
    }
    if (combinedPlatforms.length === 0) {
      setError('Select at least one target platform (Facebook ya Instagram).');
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

    const tags = splitTags(form.hashtags);
    if (tags.length > 40) {
      setError('Maximum 40 hashtags are allowed.');
      return;
    }

    // Only the simple fields the form actually edits are sent. Legacy fields
    // (hook, script, cta, image_prompt, youtube_*, linkedin_post, business_segment)
    // are left out so their saved values are preserved untouched.
    const payload: Record<string, any> = {
      title,
      format: form.format,
      target_platforms: combinedPlatforms,
      priority,
      target_url: targetUrl || null,
      ...(scheduledForPayload !== undefined ? { scheduled_for: scheduledForPayload } : {}),
      caption: form.caption.trim() ? form.caption : null,
      hashtags: tags,
      facebook_caption: form.facebookCaption.trim() ? form.facebookCaption : null,
      instagram_caption: form.instagramCaption.trim() ? form.instagramCaption : null,
    };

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
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        {/* ---------------- Left: form ---------------- */}
        <div className="min-w-0 space-y-5">
          <div
            className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
              liveLike
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : item.status === 'DRAFT'
                  ? 'border-slate-200 bg-slate-50 text-slate-600'
                  : 'border-blue-200 bg-blue-50 text-blue-900'
            }`}
          >
            {liveLike ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div className="space-y-1">
              {liveLike ? (
                <>
                  <p className="font-semibold">This content is already live.</p>
                  <p>
                    Saving text, per-platform caption, URL, platform, schedule or media changes creates a new DRAFT
                    version (v{(latest?.versionNumber || 1) + 1}) — the already-published post stays unchanged. Send the
                    new version for fresh approval, then schedule or publish it.
                  </p>
                </>
              ) : item.status === 'DRAFT' ? (
                <p>
                  Changes save to the latest version{latest ? ` (v${latest.versionNumber})` : ''}. Send for approval
                  when it is ready to go live.
                </p>
              ) : (
                <>
                  <p className="font-semibold">Editing clears the existing approval.</p>
                  <p>
                    Any change to text, platforms, URL, schedule or media resets this content to DRAFT. Send it for a
                    fresh approval before publishing.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Post details */}
          <section className="space-y-4 rounded-lg border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Post details</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <FieldLabel htmlFor="edit-title">Title</FieldLabel>
                <input
                  id="edit-title"
                  value={form.title}
                  onChange={(e) => set('title', e.target.value)}
                  className="input"
                  placeholder="Internal title for this post"
                />
              </div>
              <div>
                <FieldLabel htmlFor="edit-format">Format</FieldLabel>
                <select
                  id="edit-format"
                  value={form.format}
                  onChange={(e) => set('format', e.target.value)}
                  className="input"
                >
                  {formatIsLegacy && (
                    <option value={form.format}>{formatLabel(form.format)} (legacy — keep as is)</option>
                  )}
                  {CONTENT_FORMAT_OPTIONS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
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
                  className="input"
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
                  className="input"
                />
              </div>
              <div>
                <FieldLabel htmlFor="edit-form-schedule">Scheduled publish time</FieldLabel>
                <input
                  id="edit-form-schedule"
                  type="datetime-local"
                  value={form.scheduleInput}
                  onChange={(e) => set('scheduleInput', e.target.value)}
                  className="input"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Leave blank for an unscheduled draft. Approved posts publish at this time through the scheduled cron.
                </p>
              </div>
              <div className="md:col-span-2">
                <p className="mb-1.5 block text-xs font-medium text-slate-600">Target platforms</p>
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
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? 'border-brand-600 bg-brand-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Facebook and Instagram are live right now. The preview and publishing targets on the right follow
                  this selection.
                  {preservedLegacyPlatforms.length > 0 && (
                    <>
                      {' '}
                      Previously saved legacy platforms ({preservedLegacyPlatforms.join(', ')}) stay untouched.
                    </>
                  )}
                </p>
              </div>
            </div>
          </section>

          {/* Base text */}
          <section className="space-y-4 rounded-lg border border-slate-200 p-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Caption / message</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                This is the main post text. You can write separate captions for Facebook / Instagram below — a blank
                box uses this text.
              </p>
            </div>
            <div>
              <FieldLabel htmlFor="edit-caption">Caption / Message</FieldLabel>
              <textarea
                id="edit-caption"
                rows={5}
                value={form.caption}
                onChange={(e) => set('caption', e.target.value)}
                className="input"
                placeholder="Main post text shown to customers"
              />
            </div>
            <div>
              <FieldLabel htmlFor="edit-hashtags">Hashtags (space or comma separated)</FieldLabel>
              <input
                id="edit-hashtags"
                value={form.hashtags}
                onChange={(e) => set('hashtags', e.target.value)}
                className="input"
                placeholder="#MargERP #FMCG"
              />
            </div>
          </section>

          {/* Per-platform overrides */}
          <section className="space-y-4 rounded-lg border border-slate-200 p-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Platform-specific captions (optional overrides)</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Leave a box blank to use the base caption. The target URL is appended automatically on platforms where
                it is posted.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <FieldLabel htmlFor="edit-facebook-caption">Facebook caption</FieldLabel>
                <textarea
                  id="edit-facebook-caption"
                  rows={3}
                  value={form.facebookCaption}
                  onChange={(e) => set('facebookCaption', e.target.value)}
                  className="input"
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
                  className="input"
                  placeholder="Leave blank to use the base caption"
                />
              </div>
            </div>
          </section>

          {error && (
            <div
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              role="alert"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" id="save-content-edit" disabled={saving} className="btn-primary">
              {saving ? (
                <ChevronDown className="w-4 h-4 animate-bounce" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saving ? 'Saving...' : 'Save changes'}
            </button>
            {onCancel && (
              <button type="button" onClick={onCancel} disabled={saving} className="btn-secondary">
                <X className="w-4 h-4" /> Cancel
              </button>
            )}
            {onViewPreviews && (
              <button type="button" onClick={onViewPreviews} className="btn-ghost">
                <Eye className="w-4 h-4" /> View saved previews
              </button>
            )}
            <p className="w-full text-[11px] text-slate-500 sm:ml-auto sm:w-auto">
              Saving checks for real changes — unchanged fields are left as-is.
            </p>
          </div>

          {/* Media */}
          <section className="space-y-3 border-t border-slate-200 pt-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Image / video</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Upload, replace or remove media. Media changes are saved immediately and clear earlier approval.
              </p>
            </div>
            {mediaError && <p className="text-xs text-red-700">{mediaError}</p>}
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
        </div>

        {/* ---------------- Right: live preview ---------------- */}
        <aside className="space-y-3 xl:sticky xl:top-6" data-edit-live-preview>
          <div className="card p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-brand">
                <Eye className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">Live Preview</h2>
                <p className="text-[11px] text-slate-500">
                  The Facebook and Instagram previews update instantly as you edit.
                </p>
              </div>
            </div>
          </div>
          {previewPlatforms.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                Select at least one platform to see the preview.
            </div>
          ) : (
            previewPlatforms.map((p) => (
              <PlatformPreviewCard key={p} item={previewItem} platform={p} />
            ))
          )}
          <p className="px-1 text-[11px] leading-relaxed text-slate-500">
            The preview reflects your current edits. Saving moves this content to the latest version and clears any
            earlier approval — a fresh approval is required before publishing.
          </p>
        </aside>
      </div>
    </form>
  );
}
