'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  FileText,
  RefreshCw,
  AlertCircle,
  Send,
  Sparkles,
  Plus,
  CalendarClock,
  Eye,
  Pencil,
  History,
  Image as ImageIcon,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatLabel, statusInfo } from '@/lib/content-options';
import { useQueryParams } from '@/lib/useQueryParams';
import {
  formatDateTime,
  latestVersionOf,
  type PreviewApproval,
  type PreviewItem,
  type PreviewMedia,
  type PreviewVersion,
} from '@/lib/content-preview';
import ContentMedia from '@/components/content/ContentMedia';
import PlatformPreviewGrid from '@/components/content/PlatformPreview';

function EditorSkeleton() {
  return (
    <div className="p-4 animate-pulse" aria-busy="true">
      <span className="sr-only">Loading editor...</span>
      <div className="h-5 w-40 bg-slate-200 rounded" />
      <div className="h-10 w-full bg-slate-100 rounded mt-4" />
      <div className="h-28 w-full bg-slate-100 rounded mt-3" />
      <div className="h-9 w-32 bg-slate-200 rounded mt-4" />
    </div>
  );
}

// Edit form and media manager are tab-only; lazy-load them so the default
// Live Previews tab does not ship the editor bundle up front.
const ContentEditForm = dynamic(() => import('@/components/content/ContentEditForm'), {
  ssr: false,
  loading: () => <EditorSkeleton />,
});
const ContentMediaManager = dynamic(
  () => import('@/components/content/ContentEditForm').then((m) => m.ContentMediaManager),
  { ssr: false, loading: () => <EditorSkeleton /> }
);

interface ContentVersion extends PreviewVersion {
  createdAt: string;
  createdByUser?: { id: string; fullName: string } | null;
}

interface ApprovalRow extends PreviewApproval {
  whatsappTo: string;
  expiresAt: string;
}

interface ContentItem extends Omit<PreviewItem, 'versions' | 'approvals' | 'media'> {
  createdAt: string;
  updatedAt: string;
  creator?: { id: string; fullName: string; email?: string } | null;
  versions: ContentVersion[];
  approvals: ApprovalRow[];
  media: Array<PreviewMedia & { fileUrl: string; provider: string }>;
}

const APPROVAL_LABELS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Pending', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Approved', color: 'bg-green-100 text-green-800 border-green-200' },
  REJECTED: { label: 'Rejected', color: 'bg-red-100 text-red-800 border-red-200' },
  MODIFICATION_REQUESTED: { label: 'Modification Requested', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  EXPIRED: { label: 'Expired', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

type TabKey = 'previews' | 'details' | 'versions' | 'media' | 'edit';
const VALID_TABS: TabKey[] = ['previews', 'details', 'versions', 'media', 'edit'];

function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">{label}</p>
      <p className="text-sm text-slate-700 whitespace-pre-wrap">{value}</p>
    </div>
  );
}

function toLocalDatetimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ContentDetailPage() {
  const params = useParams();
  const router = useRouter();
  const itemId = String((params as any)?.id || '');
  const query = useQueryParams();

  const [item, setItem] = useState<ContentItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<TabKey>('previews');
  const [busy, setBusy] = useState<string | null>(null);

  const [showVersionForm, setShowVersionForm] = useState(false);
  const [vHook, setVHook] = useState('');
  const [vCaption, setVCaption] = useState('');
  const [vScript, setVScript] = useState('');
  const [vCta, setVCta] = useState('');
  const [vHashtags, setVHashtags] = useState('');

  // Post settings (message target URL, schedule) quick controls.
  const [targetUrlInput, setTargetUrlInput] = useState('');
  const [scheduleInput, setScheduleInput] = useState('');

  const load = useCallback(async (): Promise<ContentItem | null> => {
    try {
      const data = await api.get<{ item: ContentItem }>(`/api/content/items/${itemId}`);
      setItem(data.item);
      setError('');
      return data.item;
    } catch (err: any) {
      setError(err.message || 'Failed to load content item');
      setItem(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  // Keep editable quick-control inputs in sync with loaded data.
  useEffect(() => {
    if (!item) return;
    setTargetUrlInput(item.targetUrl || '');
    setScheduleInput(item.scheduledFor ? toLocalDatetimeInput(item.scheduledFor) : '');
  }, [item?.id, item?.targetUrl, item?.scheduledFor]);

  // Show a one-time notice handed over by the Compose page and honour ?tab=.
  // Legacy links to the removed Approvals tab now open Live Previews.
  useEffect(() => {
    if (!query) return;
    const qNotice = query.get('notice');
    if (qNotice) setNotice(qNotice);
    const rawTab = query.get('tab');
    const qTab = rawTab as TabKey | null;
    if (qTab && VALID_TABS.includes(qTab)) {
      setTab(qTab);
    } else if (rawTab === 'approvals' || query.get('approval')) {
      setTab('previews');
    }
  }, [query, itemId]);

  /**
   * Inline correction from a platform preview card. Saves via the full edit
   * endpoint (and for already-live content creates a new DRAFT revision).
   * Errors are re-thrown so the inline editor can show them next to the field.
   */
  const quickEdit = async (patch: Record<string, any>) => {
    if (!item) return;
    setError('');
    setNotice('');
    const res = await api.patch<any>(`/api/content/items/${item.id}/edit`, patch);
    setNotice(res.message || 'Correction saved.');
    await load();
  };

  /**
   * Delete this content item. Drafts that were never published are removed
   * permanently; anything with publish history is archived instead so the
   * live post, its metrics and history stay intact.
   */
  const deleteContent = async () => {
    if (!item) return;
    const ok = window.confirm(
      `Delete "${item.title}"?\n\nA draft that was never published is deleted permanently. A post that has already been published is not deleted — it is archived instead, and the live post, its metrics and history stay safe.`
    );
    if (!ok) return;
    setError('');
    setNotice('');
    setBusy('delete');
    try {
      const res = await api.delete<{ deleted?: boolean; archived?: boolean; message?: string }>(
        `/api/content/items/${item.id}`
      );
      if (res?.archived) {
        setNotice(
          'This content has already been published, so it was archived instead of deleted. The live post and its history are safe.'
        );
        await load();
        return;
      }
      router.push(`/content/items?notice=${encodeURIComponent('Content deleted.')}`);
    } catch (err: any) {
      setError(err.message || 'Could not delete the content.');
      setBusy(null);
    }
  };

  const saveTargetUrl = async () => {
    if (!item) return;
    setError('');
    setNotice('');
    const trimmed = targetUrlInput.trim();
    if (trimmed && !/^https?:\/\//i.test(trimmed)) {
      setError('Target URL must start with http:// or https://');
      return;
    }
    setBusy('url');
    try {
      const res = await api.patch<any>(`/api/content/items/${item.id}`, {
        target_url: trimmed || null,
      });
      setNotice(
        res.createdRevision
          ? 'Target URL saved as a new DRAFT version — the earlier live post stays unchanged.'
          : 'Target URL saved.'
      );
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to save target URL');
    } finally {
      setBusy(null);
    }
  };

  const saveSchedule = async () => {
    if (!item) return;
    setError('');
    setNotice('');
    let iso: string | null = null;
    if (scheduleInput) {
      const when = new Date(scheduleInput);
      if (Number.isNaN(when.getTime())) {
        setError('Scheduled time is invalid.');
        return;
      }
      if (when.getTime() <= Date.now()) {
        setError('Scheduled time must be in the future.');
        return;
      }
      iso = when.toISOString();
    }
    setBusy('schedule');
    try {
      const res = await api.post<any>(`/api/content/items/${item.id}/schedule`, {
        scheduled_for: iso,
      });
      setNotice(res.message || 'Schedule saved.');
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to save schedule');
    } finally {
      setBusy(null);
    }
  };

  const submitVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setError('');
    setNotice('');
    if (!vHook.trim() && !vCaption.trim() && !vScript.trim()) {
      setError('Add at least a hook, caption or script for the new version.');
      return;
    }
    setBusy('version');
    try {
      const res = await api.post<{ version: { versionNumber: number } }>(`/api/content/items/${item.id}/versions`, {
        hook: vHook.trim() || undefined,
        caption: vCaption.trim() || undefined,
        script: vScript.trim() || undefined,
        cta: vCta.trim() || undefined,
        hashtags: vHashtags.split(/\s+/).map((h) => h.trim()).filter(Boolean),
      });
      setNotice(
        `Version ${res.version.versionNumber} added. It will be published when you schedule or publish this content.`
      );
      setVHook('');
      setVCaption('');
      setVScript('');
      setVCta('');
      setVHashtags('');
      setShowVersionForm(false);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to add version');
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-4 mx-auto" />
          <p className="text-slate-600">Loading content item...</p>
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen bg-slate-50 py-16">
        <div className="max-w-xl mx-auto px-4 text-center">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h1 className="text-lg font-semibold text-slate-900">Content item not available</h1>
          <p className="text-sm text-slate-600 mt-1">{error || 'The content item could not be loaded.'}</p>
          <Link href="/content/items" className="inline-block mt-5 px-4 py-2 bg-slate-900 text-white text-sm rounded-md">
            Back to Content Items
          </Link>
        </div>
      </div>
    );
  }

  const st = statusInfo(item.status);
  const latestVersion = latestVersionOf(item);
  const isLiveItem = item.status === 'PUBLISHED';

  const tabs: Array<{ key: TabKey; label: string; count?: number; icon: any }> = [
    { key: 'previews', label: 'Live Previews', icon: Eye },
    { key: 'edit', label: 'Edit', icon: Pencil },
    { key: 'details', label: 'Overview', icon: FileText },
    { key: 'versions', label: 'Versions', count: item.versions.length, icon: History },
    { key: 'media', label: 'Media', count: item.media.length, icon: ImageIcon },
  ];

  return (
    <div className="app-page">
      <div className="container-app">
        <Link href="/content/items" className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-brand-700">
          <ArrowLeft className="w-4 h-4" /> Back to Content Items
        </Link>

        {notice && (
          <div className="alert-success mb-4" role="status">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="alert-error mb-4" role="alert">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        <div className="card overflow-hidden">
          {/* Header */}
          <div className="border-b border-slate-100 p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <span className="eyebrow">Content item</span>
                <h1 className="mt-1 break-words font-display text-xl font-bold text-slate-900 sm:text-2xl">{item.title}</h1>
                <p className="mt-0.5 text-sm text-slate-600">
                  {item.topic?.title ? `Topic: ${item.topic.title}` : 'Standalone content'}
                  {latestVersion ? ` · Latest version v${latestVersion.versionNumber}` : ' · No version yet'}
                </p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-medium border ${st.color} whitespace-nowrap`}>
                {st.label}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm mb-5">
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Format</p>
                <p className="text-slate-900 mt-0.5">{formatLabel(item.format)}</p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Platforms</p>
                <p className="text-slate-900 mt-0.5 break-words">{orderedPlatformsLabel(item)}</p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Priority</p>
                <p className="text-slate-900 mt-0.5">{item.priority ?? 0}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm mb-5">
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Target URL</p>
                {item.targetUrl ? (
                  <a href={item.targetUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline mt-0.5 break-all inline-block">
                    {item.targetUrl}
                  </a>
                ) : (
                  <p className="text-slate-400 mt-0.5">No URL attached</p>
                )}
              </div>
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Scheduled For</p>
                <p className="text-slate-900 mt-0.5 flex items-center gap-2 flex-wrap">
                  {item.scheduledFor ? formatDateTime(item.scheduledFor) : 'Not scheduled'}
                  {item.scheduledFor && (
                    <Link href="/schedule" className="text-xs font-medium text-blue-600 hover:underline">
                      View schedule
                    </Link>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTab('edit')}
                data-open-edit-tab
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-md flex items-center gap-2"
              >
                <Pencil className="w-4 h-4" /> Edit content
              </button>
              <Link
                href="/schedule?tab=publish"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-md inline-flex items-center gap-2"
              >
                <Send className="w-4 h-4" /> Publish now
              </Link>
              <button
                type="button"
                onClick={() => { setShowVersionForm((v) => !v); setTab('versions'); }}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-md flex items-center gap-2"
              >
                <Plus className="w-4 h-4" /> Add manual version
              </button>
              <button
                type="button"
                onClick={deleteContent}
                disabled={busy !== null}
                data-delete-content
                title={
                  item.status === 'PUBLISHED'
                    ? 'Published content is not deleted — it is archived, keeping the live post and history safe'
                    : 'Delete this content'
                }
                className="ml-auto px-4 py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-sm font-medium rounded-md disabled:opacity-50 flex items-center gap-2"
              >
                {busy === 'delete' ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                {busy === 'delete' ? 'Deleting...' : 'Delete'}
              </button>
            </div>
            {item.versions.length === 0 && (
              <p className="text-xs text-amber-700 mt-2">
                This item has no content version yet. Use &ldquo;Edit content&rdquo; or &ldquo;Add manual version&rdquo;, then schedule or publish it.
              </p>
            )}
          </div>

          {/* Tabs */}
          <div className="border-b border-slate-200 px-4 sm:px-6">
            <div className="flex gap-1 overflow-x-auto" role="tablist">
              {tabs.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.key}
                    data-tab={t.key}
                    onClick={() => setTab(t.key)}
                    className={`px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition inline-flex items-center gap-1.5 ${
                      tab === t.key
                        ? 'border-blue-600 text-blue-700'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {t.label}{typeof t.count === 'number' ? ` (${t.count})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-6">
            {/* ---------------- Live Previews (default) ---------------- */}
            {tab === 'previews' && (
              <div className="space-y-5" data-tab-panel="previews">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600 space-y-1.5">
                  <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Eye className="w-4 h-4 text-blue-600" /> How this post will look live on every platform
                  </p>
                  <p>
                    Each card mirrors what will actually be posted: caption (with the target URL appended), image/video and
                    platform-specific overrides. Once published, the green <strong>View live post</strong> link opens the real
                    post on that platform.
                  </p>
                  <p>
                    Spot something wrong? Click <strong>Correct here</strong> on any platform card to fix the text right there.
                    Saving a correction updates the preview immediately — scheduled posts publish automatically at their
                    scheduled time.
                  </p>
                </div>

                {isLiveItem && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">This post is already live.</p>
                      <p>
                        Any correction to text, media, URL, platforms or schedule is saved as a new DRAFT version — the live post
                        stays unchanged. Schedule the new version or publish it when ready.
                      </p>
                    </div>
                  </div>
                )}

                {item.media.length === 0 && latestVersion && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600 flex items-start gap-2">
                    <ImageIcon className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" />
                    <span>
                      No image or video is attached yet. Add one in the <button type="button" onClick={() => setTab('edit')} className="font-semibold text-blue-600 hover:underline">Edit</button> tab
                      so the previews match the real post (Instagram requires media).
                    </span>
                  </div>
                )}

                <PlatformPreviewGrid
                  item={item}
                  onQuickEdit={quickEdit}
                  onEditAll={() => setTab('edit')}
                />
              </div>
            )}

            {/* ---------------- Full Edit ---------------- */}
            {tab === 'edit' && (
              <div data-tab-panel="edit">
                <ContentEditForm
                  item={item}
                  onChanged={async (message) => {
                    setError('');
                    setNotice(message);
                    return await load();
                  }}
                  onCancel={() => setTab('previews')}
                  onViewPreviews={() => setTab('previews')}
                />
              </div>
            )}

            {/* ---------------- Overview ---------------- */}
            {tab === 'details' && (
              <div className="space-y-6" data-tab-panel="details">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
                    <Clock className="w-4 h-4" /> Timeline
                  </h2>
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <span className="w-2 h-2 rounded-full bg-slate-400 mt-1.5 shrink-0" />
                      <div>
                        <p className="text-sm text-slate-900">Created</p>
                        <p className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleString('en-IN')}</p>
                      </div>
                    </div>
                    {item.publishedAt && (
                      <div className="flex items-start gap-3">
                        <span className="w-2 h-2 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                        <div>
                          <p className="text-sm text-slate-900">Published</p>
                          <p className="text-xs text-slate-500">{new Date(item.publishedAt).toLocaleString('en-IN')}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Post settings: target URL + schedule */}
                <div className="border border-slate-200 rounded-lg p-4 space-y-4 bg-slate-50/40">
                  <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <CalendarClock className="w-4 h-4" /> URL &amp; Schedule
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="edit-target-url" className="block text-xs font-medium text-slate-600 mb-1">
                        Target URL (added to the post text)
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="edit-target-url"
                          type="url"
                          value={targetUrlInput}
                          onChange={(e) => setTargetUrlInput(e.target.value)}
                          placeholder="https://riteshenterprises.in/..."
                          className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                        />
                        <button
                          type="button"
                          onClick={saveTargetUrl}
                          disabled={busy !== null || targetUrlInput.trim() === (item.targetUrl || '')}
                          className="px-3 py-2 bg-slate-900 text-white text-xs font-medium rounded-md disabled:opacity-50 whitespace-nowrap"
                        >
                          {busy === 'url' ? 'Saving...' : 'Save URL'}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="edit-schedule" className="block text-xs font-medium text-slate-600 mb-1">
                        Scheduled publish time
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="edit-schedule"
                          type="datetime-local"
                          value={scheduleInput}
                          onChange={(e) => setScheduleInput(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                        />
                        <button
                          type="button"
                          onClick={saveSchedule}
                          disabled={busy !== null}
                          className="px-3 py-2 bg-slate-900 text-white text-xs font-medium rounded-md disabled:opacity-50 whitespace-nowrap"
                        >
                          {busy === 'schedule' ? 'Saving...' : 'Save schedule'}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Scheduled posts publish automatically at the scheduled time to your connected account — no
                        approval is needed.
                      </p>
                    </div>
                  </div>
                </div>

                {latestVersion ? (
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
                      <FileText className="w-4 h-4" /> Latest version (v{latestVersion.versionNumber})
                    </h2>
                    <div className="border border-slate-200 rounded-lg p-4 space-y-4 bg-slate-50/50">
                      <Field label="Hook" value={latestVersion.hook} />
                      <Field label="Caption / Message" value={latestVersion.caption} />
                      <Field label="Script" value={latestVersion.script} />
                      <Field label="Image prompt" value={latestVersion.imagePrompt} />
                      <Field label="Facebook caption" value={latestVersion.facebookCaption} />
                      <Field label="Instagram caption" value={latestVersion.instagramCaption} />
                      <Field label="CTA" value={latestVersion.cta} />
                      {latestVersion.hashtags && latestVersion.hashtags.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Hashtags</p>
                          <div className="flex flex-wrap gap-1">
                            {latestVersion.hashtags.map((tag) => (
                              <span key={tag} className="px-2 py-0.5 rounded text-xs bg-blue-50 text-blue-700 border border-blue-100">{tag}</span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No content version yet.</p>
                )}
              </div>
            )}

            {/* ---------------- Versions ---------------- */}
            {tab === 'versions' && (
              <div className="space-y-4" data-tab-panel="versions">
                {showVersionForm && (
                  <form onSubmit={submitVersion} className="border border-blue-200 bg-blue-50/40 rounded-lg p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">Add manual version</h3>
                    <div>
                      <label htmlFor="v-hook" className="block text-xs font-medium text-slate-600 mb-1">Hook</label>
                      <input id="v-hook" value={vHook} onChange={(e) => setVHook(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                        placeholder="Attention-grabbing first line" />
                    </div>
                    <div>
                      <label htmlFor="v-caption" className="block text-xs font-medium text-slate-600 mb-1">Caption / Message</label>
                      <textarea id="v-caption" rows={3} value={vCaption} onChange={(e) => setVCaption(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                        placeholder="Main post text shown to customers" />
                    </div>
                    <div>
                      <label htmlFor="v-script" className="block text-xs font-medium text-slate-600 mb-1">Script (for reels / videos)</label>
                      <textarea id="v-script" rows={3} value={vScript} onChange={(e) => setVScript(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                        placeholder="Scene-by-scene script or voiceover" />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="v-cta" className="block text-xs font-medium text-slate-600 mb-1">CTA</label>
                        <input id="v-cta" value={vCta} onChange={(e) => setVCta(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                          placeholder="Call now for a free demo" />
                      </div>
                      <div>
                        <label htmlFor="v-tags" className="block text-xs font-medium text-slate-600 mb-1">Hashtags (space separated)</label>
                        <input id="v-tags" value={vHashtags} onChange={(e) => setVHashtags(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                          placeholder="#MargERP #FMCG" />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setShowVersionForm(false)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-md bg-white text-slate-700">
                        Cancel
                      </button>
                      <button type="submit" disabled={busy === 'version'} className="px-4 py-1.5 text-sm bg-slate-900 text-white rounded-md disabled:opacity-50">
                        {busy === 'version' ? 'Saving...' : 'Save version'}
                      </button>
                    </div>
                  </form>
                )}

                {item.versions.length === 0 && !showVersionForm && (
                  <div className="text-center py-8">
                    <p className="text-sm text-slate-500 mb-3">No versions yet.</p>
                    <button type="button" onClick={() => setShowVersionForm(true)} className="px-4 py-2 bg-slate-900 text-white text-sm rounded-md inline-flex items-center gap-2">
                      <Plus className="w-4 h-4" /> Add manual version
                    </button>
                  </div>
                )}

                {[...item.versions].reverse().map((v) => (
                  <div key={v.id} className="border border-slate-200 rounded-lg p-4 space-y-4">
                    <div className="flex justify-between items-start">
                      <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded">
                        Version {v.versionNumber}
                      </span>
                      <span className="text-xs text-slate-500">{new Date(v.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                    <Field label="Hook" value={v.hook} />
                    <Field label="Caption / Message" value={v.caption} />
                    <Field label="Script" value={v.script} />
                    <Field label="Image prompt" value={v.imagePrompt} />
                    <Field label="Facebook caption" value={v.facebookCaption} />
                    <Field label="Instagram caption" value={v.instagramCaption} />
                    <Field label="CTA" value={v.cta} />
                    {v.hashtags && v.hashtags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {v.hashtags.map((tag) => (
                          <span key={tag} className="px-2 py-0.5 rounded text-xs bg-blue-50 text-blue-700 border border-blue-100">{tag}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* ---------------- Media ---------------- */}
            {tab === 'media' && (
              <div className="space-y-6" data-tab-panel="media">
                <ContentMediaManager
                  item={item}
                  onChanged={async (message) => {
                    setError('');
                    setNotice(message);
                    await load();
                  }}
                  onError={(message) => setError(message)}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Friendly platform names for the header summary. */
function orderedPlatformsLabel(item: PreviewItem): string {
  const list = (item.targetPlatforms || []).map((p) => String(p));
  if (list.length === 0) return '—';
  const labels: Record<string, string> = {
    facebook: 'Facebook',
    instagram: 'Instagram',
  };
  const live = list
    .map((p) => p.toLowerCase())
    .filter((p) => p === 'facebook' || p === 'instagram');
  if (live.length === 0) return '—';
  return live.map((p) => labels[p]).join(', ');
}
