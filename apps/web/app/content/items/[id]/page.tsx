'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  XCircle,
  Edit3,
  FileText,
  RefreshCw,
  AlertCircle,
  Send,
  Sparkles,
  Plus,
  Image as ImageIcon,
  Film,
  Phone,
  Upload,
  Link2,
  CalendarClock,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';
import { formatLabel, segmentLabel, statusInfo } from '@/lib/content-options';
import { useQueryParams } from '@/lib/useQueryParams';

const OWNER_WHATSAPP = process.env.NEXT_PUBLIC_OWNER_WHATSAPP || '+919604919747';

interface ContentVersion {
  id: string;
  versionNumber: number;
  hook?: string | null;
  script?: string | null;
  imagePrompt?: string | null;
  caption?: string | null;
  hashtags?: string[] | null;
  youtubeTitle?: string | null;
  youtubeDescription?: string | null;
  facebookCaption?: string | null;
  instagramCaption?: string | null;
  linkedinPost?: string | null;
  cta?: string | null;
  createdAt: string;
  createdByUser?: { id: string; fullName: string } | null;
}

interface ContentItem {
  id: string;
  title: string;
  format: string;
  targetPlatforms: string[];
  businessSegment?: string | null;
  status: string;
  priority: number;
  targetUrl?: string | null;
  scheduledFor?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  topic?: { id: string; title: string } | null;
  creator?: { id: string; fullName: string; email?: string } | null;
  versions: ContentVersion[];
  approvals: Array<{
    id: string;
    contentVersionId?: string;
    decision: string;
    whatsappTo: string;
    expiresAt: string;
    decidedAt?: string | null;
    modificationNotes?: string | null;
    createdAt?: string;
    previewCaption?: string | null;
    previewMediaUrl?: string | null;
    previewMediaType?: string | null;
    previewTargetUrl?: string | null;
    previewPlatforms?: string[] | null;
  }>;
  media: Array<{
    id: string;
    mediaType: string;
    status: string;
    fileUrl: string;
    provider: string;
    filePath?: string;
    mimeType?: string;
    isUploaded?: boolean;
    originalName?: string | null;
  }>;
}

const APPROVAL_LABELS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Pending', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Approved', color: 'bg-green-100 text-green-800 border-green-200' },
  REJECTED: { label: 'Rejected', color: 'bg-red-100 text-red-800 border-red-200' },
  MODIFICATION_REQUESTED: { label: 'Modification Requested', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  EXPIRED: { label: 'Expired', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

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
  const itemId = String((params as any)?.id || '');
  const query = useQueryParams();

  const [item, setItem] = useState<ContentItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'details' | 'versions' | 'approvals' | 'media'>('details');
  const [busy, setBusy] = useState<string | null>(null);
  const [canDecide, setCanDecide] = useState(false);

  const [showVersionForm, setShowVersionForm] = useState(false);
  const [vHook, setVHook] = useState('');
  const [vCaption, setVCaption] = useState('');
  const [vScript, setVScript] = useState('');
  const [vCta, setVCta] = useState('');
  const [vHashtags, setVHashtags] = useState('');

  // Post settings (message target URL, schedule) and media uploads.
  const [targetUrlInput, setTargetUrlInput] = useState('');
  const [scheduleInput, setScheduleInput] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaInputKey, setMediaInputKey] = useState(0);
  const [externalMediaUrl, setExternalMediaUrl] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ item: ContentItem }>(`/api/content/items/${itemId}`);
      setItem(data.item);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Failed to load content item');
      setItem(null);
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    setCanDecide(isAdminOrOwner());
    setLoading(true);
    load();
  }, [load]);

  // Keep editable inputs in sync with loaded data.
  useEffect(() => {
    if (!item) return;
    setTargetUrlInput(item.targetUrl || '');
    setScheduleInput(item.scheduledFor ? toLocalDatetimeInput(item.scheduledFor) : '');
  }, [item?.id, item?.targetUrl, item?.scheduledFor]);

  // Show a one-time notice handed over by the Compose page and open the
  // Approvals tab when arriving right after an approval request was sent.
  useEffect(() => {
    if (!query) return;
    const qNotice = query.get('notice');
    if (qNotice) setNotice(qNotice);
    if (query.get('approval') === 'requested' || query.get('tab') === 'approvals') {
      setTab('approvals');
    }
  }, [query]);

  const sendForApproval = async () => {
    if (!item) return;
    setError('');
    setNotice('');
    setBusy('send');
    try {
      const res = await api.post<any>('/api/whatsapp/send-for-approval', {
        content_item_id: item.id,
        whatsapp_to: OWNER_WHATSAPP,
      });
      const base = res.message || 'Approval request created.';
      setNotice(
        res.sent
          ? `${base} Approval ID ${res.approvalId}. Review it on the Approvals page.`
          : base
      );
      await load();
      setTab('approvals');
    } catch (err: any) {
      setError(err.message || 'Failed to send approval request');
    } finally {
      setBusy(null);
    }
  };

  const decide = async (
    approvalId: string,
    decision: 'approved' | 'rejected' | 'modification_requested',
    notes?: string
  ) => {
    if (!item) return;
    setError('');
    setNotice('');
    setBusy(decision);
    try {
      await api.post('/api/approvals/decide', {
        content_item_id: item.id,
        approval_id: approvalId,
        decision,
        modification_notes: notes || undefined,
      });
      setNotice(
        decision === 'approved'
          ? item.scheduledFor
            ? 'Content approved. It will be auto-published at the scheduled time through connected accounts, or you can publish it manually from the Social page.'
            : 'Content approved. You can now publish it from the Social page using your own connected account.'
          : decision === 'rejected'
          ? 'Content rejected. It will not be published.'
          : 'Modification requested. Edit the content and send it for approval again.'
      );
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to record decision');
    } finally {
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
      await api.patch(`/api/content/items/${item.id}`, { target_url: trimmed || null });
      setNotice(
        trimmed
          ? 'Target URL saved. Any earlier approval was cleared — send the updated content for WhatsApp approval.'
          : 'Target URL removed. Any earlier approval was cleared — send the updated content for WhatsApp approval.'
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

  const uploadMediaFile = async () => {
    if (!item || !mediaFile) {
      setError('Choose an image or video file first.');
      return;
    }
    if (mediaFile.size > 4 * 1024 * 1024) {
      setError('File is too large. Maximum upload size is 4 MB (Vercel limit). For larger videos attach a direct video URL instead.');
      return;
    }
    setError('');
    setNotice('');
    setBusy('media-upload');
    try {
      const fd = new FormData();
      fd.append('content_item_id', item.id);
      fd.append('file', mediaFile);
      const res = await apiUpload<any>('/api/media/upload', fd);
      setNotice(res.message || 'Media uploaded and attached.');
      setMediaFile(null);
      setMediaInputKey((k) => k + 1);
      await load();
    } catch (err: any) {
      setError(err.message || 'Media upload failed');
    } finally {
      setBusy(null);
    }
  };

  const attachMediaUrl = async () => {
    if (!item) return;
    setError('');
    setNotice('');
    const trimmed = externalMediaUrl.trim();
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
      setError('Enter a valid http(s) image or video URL.');
      return;
    }
    setBusy('media-url');
    try {
      await api.patch(`/api/content/items/${item.id}`, {
        media_url: trimmed,
        media_type: /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(trimmed) ? 'video' : 'image',
      });
      setNotice('External media URL attached. Any earlier approval was cleared — send for WhatsApp approval again.');
      setExternalMediaUrl('');
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to attach media URL');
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
        `Version ${res.version.versionNumber} added. Earlier approval was cleared — send this version for WhatsApp approval.`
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
  const latestVersion = item.versions.length ? item.versions[item.versions.length - 1] : null;
  const pendingApproval = item.approvals.find((a) => String(a.decision).toUpperCase() === 'PENDING' && new Date(a.expiresAt) > new Date());
  const hasPending = !!pendingApproval;

  const tabs: Array<{ key: typeof tab; label: string; count?: number }> = [
    { key: 'details', label: 'Overview' },
    { key: 'versions', label: 'Versions', count: item.versions.length },
    { key: 'approvals', label: 'Approvals', count: item.approvals.length },
    { key: 'media', label: 'Media', count: item.media.length },
  ];

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <Link href="/content/items" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5">
          <ArrowLeft className="w-4 h-4" /> Back to Content Items
        </Link>

        {notice && (
          <div className="mb-4 p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          {/* Header */}
          <div className="p-6 border-b border-slate-200">
            <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">{item.title}</h1>
                <p className="text-sm text-slate-600 mt-0.5">
                  {item.topic?.title ? `Topic: ${item.topic.title}` : 'Standalone content'}
                </p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-medium border ${st.color}`}>{st.label}</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm mb-5">
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Format</p>
                <p className="text-slate-900 mt-0.5">{formatLabel(item.format)}</p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Segment</p>
                <p className="text-slate-900 mt-0.5">{segmentLabel(item.businessSegment)}</p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Platforms</p>
                <p className="text-slate-900 mt-0.5">{(item.targetPlatforms || []).join(', ') || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500 text-[11px] uppercase font-semibold">Priority</p>
                <p className="text-slate-900 mt-0.5">{item.priority}</p>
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
                <p className="text-slate-900 mt-0.5">
                  {item.scheduledFor ? new Date(item.scheduledFor).toLocaleString('en-IN') : 'Not scheduled'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={sendForApproval}
                disabled={busy !== null || item.versions.length === 0 || hasPending}
                title={
                  item.versions.length === 0
                    ? 'Add a version first (AI generator or manual version)'
                    : hasPending
                    ? 'A pending approval already exists'
                    : ''
                }
                className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-md disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {busy === 'send' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Send for WhatsApp approval
              </button>
              <Link
                href={`/content/generate?contentItemId=${item.id}`}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-md flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-blue-600" /> Generate / update with AI
              </Link>
              <button
                onClick={() => { setShowVersionForm((v) => !v); setTab('versions'); }}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-md flex items-center gap-2"
              >
                <Plus className="w-4 h-4" /> Add manual version
              </button>
            </div>
            {item.versions.length === 0 && (
              <p className="text-xs text-amber-700 mt-2">
                This item has no content version yet. Use &ldquo;Generate / update with AI&rdquo; or &ldquo;Add manual version&rdquo;, then send it for approval.
              </p>
            )}
            {hasPending && (
              <p className="text-xs text-amber-700 mt-2">
                A WhatsApp approval request is pending (sent to {OWNER_WHATSAPP}). Decide it in the Approvals tab or on the Approvals page.
              </p>
            )}
          </div>

          {/* Tabs */}
          <div className="border-b border-slate-200 px-4 sm:px-6">
            <div className="flex gap-1 overflow-x-auto">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition ${
                    tab === t.key
                      ? 'border-blue-600 text-blue-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.label}{typeof t.count === 'number' ? ` (${t.count})` : ''}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6">
            {tab === 'details' && (
              <div className="space-y-6">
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
                    {item.approvals.length > 0 && (
                      <div className="flex items-start gap-3">
                        <span className="w-2 h-2 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                        <div>
                          <p className="text-sm text-slate-900">Latest approval request — {String(item.approvals[0].decision).replace(/_/g, ' ')}</p>
                          <p className="text-xs text-slate-500">
                            WhatsApp: {item.approvals[0].whatsappTo} · Expires {new Date(item.approvals[0].expiresAt).toLocaleString('en-IN')}
                          </p>
                        </div>
                      </div>
                    )}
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

                {/* Post settings: target URL + schedule (any change clears approval) */}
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
                        Saving a schedule clears any old approval and automatically sends a WhatsApp approval request.
                        Due approved posts are published only after the owner approves.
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
                      <Field label="YouTube title" value={latestVersion.youtubeTitle} />
                      <Field label="YouTube description" value={latestVersion.youtubeDescription} />
                      <Field label="Facebook caption" value={latestVersion.facebookCaption} />
                      <Field label="Instagram caption" value={latestVersion.instagramCaption} />
                      <Field label="LinkedIn post" value={latestVersion.linkedinPost} />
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

            {tab === 'versions' && (
              <div className="space-y-4">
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
                        placeholder="Main post text or WhatsApp message" />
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
                    <button onClick={() => setShowVersionForm(true)} className="px-4 py-2 bg-slate-900 text-white text-sm rounded-md inline-flex items-center gap-2">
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
                    <Field label="YouTube title" value={v.youtubeTitle} />
                    <Field label="YouTube description" value={v.youtubeDescription} />
                    <Field label="Facebook caption" value={v.facebookCaption} />
                    <Field label="Instagram caption" value={v.instagramCaption} />
                    <Field label="LinkedIn post" value={v.linkedinPost} />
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

            {tab === 'approvals' && (
              <div className="space-y-4">
                {item.approvals.length === 0 && (
                  <div className="text-center py-8">
                    <Phone className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm text-slate-500 mb-3">No approval requests yet for this content item.</p>
                    <button
                      onClick={sendForApproval}
                      disabled={busy !== null || item.versions.length === 0}
                      className="px-4 py-2 bg-green-600 text-white text-sm rounded-md disabled:opacity-50 inline-flex items-center gap-2"
                    >
                      <Send className="w-4 h-4" /> Send for WhatsApp approval
                    </button>
                  </div>
                )}
                {item.approvals.map((a) => {
                  const dec = String(a.decision || 'PENDING').toUpperCase();
                  const info = APPROVAL_LABELS[dec] || APPROVAL_LABELS.PENDING;
                  const expired = dec === 'PENDING' && new Date(a.expiresAt) < new Date();
                  const hasSnapshot =
                    a.previewCaption !== undefined &&
                    a.previewCaption !== null;
                  const snapPlatforms = Array.isArray(a.previewPlatforms) ? a.previewPlatforms : [];
                  return (
                    <div key={a.id} className={`border rounded-lg p-4 ${expired ? 'border-slate-200 bg-slate-50' : 'border-slate-200'}`}>
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div>
                          <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium border ${expired ? APPROVAL_LABELS.EXPIRED.color : info.color}`}>
                            {expired ? 'Expired' : info.label}
                          </span>
                          <p className="text-xs text-slate-500 mt-2">
                            Sent to <span className="font-mono">{a.whatsappTo}</span> · Expires {new Date(a.expiresAt).toLocaleString('en-IN')}
                          </p>
                          {a.decidedAt && (
                            <p className="text-xs text-slate-500">Decided {new Date(a.decidedAt).toLocaleString('en-IN')}</p>
                          )}
                          {a.modificationNotes && (
                            <p className="text-xs text-orange-700 mt-1">Notes: {a.modificationNotes}</p>
                          )}
                        </div>
                        {dec === 'PENDING' && !expired && !canDecide && (
                          <span className="text-xs font-medium text-amber-700">Waiting for owner/admin decision</span>
                        )}
                        {dec === 'PENDING' && !expired && canDecide && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => decide(a.id, 'approved')}
                              disabled={busy !== null}
                              className="px-3 py-1.5 rounded bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              onClick={() => decide(a.id, 'rejected')}
                              disabled={busy !== null}
                              className="px-3 py-1.5 rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                            <button
                              onClick={() => {
                                const notes = window.prompt('What modification is needed?');
                                if (notes !== null && notes.trim()) decide(a.id, 'modification_requested', notes.trim());
                              }}
                              disabled={busy !== null}
                              className="px-3 py-1.5 rounded bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Request modification
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Snapshot of exactly what the owner was asked to approve */}
                      <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="md:col-span-2 space-y-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Snapshot shown to owner
                          </p>
                          {hasSnapshot ? (
                            <>
                              <p className="text-sm text-slate-700 whitespace-pre-wrap">
                                {a.previewCaption || '(empty caption)'}
                              </p>
                              {a.previewTargetUrl && (
                                <p className="text-xs break-all">
                                  <span className="font-semibold text-slate-500">URL:</span>{' '}
                                  <a href={a.previewTargetUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                                    {a.previewTargetUrl}
                                  </a>
                                </p>
                              )}
                              {snapPlatforms.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {snapPlatforms.map((p) => (
                                    <span key={p} className="px-2 py-0.5 rounded text-[11px] bg-blue-50 text-blue-700 border border-blue-100">
                                      {p}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </>
                          ) : (
                            <p className="text-xs text-slate-500">
                              No preview snapshot stored for this older request. Send a fresh WhatsApp approval request so the owner sees the exact message, URL and media.
                            </p>
                          )}
                        </div>
                        {a.previewMediaUrl && (
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                              {a.previewMediaType === 'video' ? 'Video' : 'Image'}
                            </p>
                            {a.previewMediaType === 'video' ? (
                              <video
                                src={resolveMediaUrl(a.previewMediaUrl)}
                                controls
                                className="w-full rounded-md border border-slate-200 max-h-40 bg-black"
                              />
                            ) : (
                              <a href={resolveMediaUrl(a.previewMediaUrl)} target="_blank" rel="noopener noreferrer">
                                <img
                                  src={resolveMediaUrl(a.previewMediaUrl)}
                                  alt="Approval media preview"
                                  className="w-full rounded-md border border-slate-200 max-h-40 object-cover"
                                />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'media' && (
              <div className="space-y-6">
                <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/40 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Upload className="w-4 h-4" /> Attach image / video
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="upload-media-file" className="block text-xs font-medium text-slate-600 mb-1">
                        Upload from device (max 4 MB)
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
                          {mediaFile.name} ({Math.round(mediaFile.size / 1024)} KB)
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={uploadMediaFile}
                        disabled={!mediaFile || busy !== null}
                        className="mt-2 px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-md disabled:opacity-50"
                      >
                        {busy === 'media-upload' ? 'Uploading...' : 'Upload & attach'}
                      </button>
                    </div>
                    <div>
                      <label htmlFor="attach-media-url" className="block text-xs font-medium text-slate-600 mb-1">
                        Or attach a direct image / video URL
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="attach-media-url"
                          type="url"
                          value={externalMediaUrl}
                          onChange={(e) => setExternalMediaUrl(e.target.value)}
                          placeholder="https://.../video.mp4"
                          className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-sm"
                        />
                        <button
                          type="button"
                          onClick={attachMediaUrl}
                          disabled={!externalMediaUrl.trim() || busy !== null}
                          className="px-3 py-2 bg-slate-900 text-white text-xs font-medium rounded-md disabled:opacity-50 whitespace-nowrap inline-flex items-center gap-1"
                        >
                          <Link2 className="w-3.5 h-3.5" /> {busy === 'media-url' ? 'Saving...' : 'Attach URL'}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        For large videos use a direct CDN / Drive link. Any media change clears earlier approval and requires a fresh WhatsApp approval.
                      </p>
                    </div>
                  </div>
                </div>

                {item.media.length === 0 ? (
                  <div className="text-center py-8">
                    <ImageIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm text-slate-500">No media attached to this content item yet.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {item.media.map((m) => {
                      const mediaUrl = resolveMediaUrl(
                        m.fileUrl || (m.isUploaded ? `/api/media/public/${m.id}` : '')
                      );
                      return (
                        <div key={m.id} className="border border-slate-200 rounded-lg p-4">
                          <div className="flex items-center gap-2 mb-2">
                            {m.mediaType === 'VIDEO' ? <Film className="w-4 h-4 text-slate-500" /> : <ImageIcon className="w-4 h-4 text-slate-500" />}
                            <span className="text-sm font-medium text-slate-900">{m.mediaType}</span>
                            <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{m.provider}</span>
                          </div>
                          {mediaUrl && m.status === 'READY' && m.mediaType === 'VIDEO' && (
                            <video
                              src={mediaUrl}
                              controls
                              className="w-full rounded-md border border-slate-200 mb-2 max-h-56 bg-black"
                            />
                          )}
                          {mediaUrl && m.status === 'READY' && m.mediaType !== 'VIDEO' && (
                            <a href={mediaUrl} target="_blank" rel="noopener noreferrer">
                              <img
                                src={mediaUrl}
                                alt={m.originalName || 'Content media'}
                                className="w-full rounded-md border border-slate-200 mb-2 max-h-56 object-cover"
                              />
                            </a>
                          )}
                          <p className="text-xs text-slate-500 break-all">
                            {m.originalName ||
                              m.filePath ||
                              m.fileUrl ||
                              (m.provider === 'fal' ? `AI ${String(m.mediaType).toLowerCase()} generation` : m.id)}
                          </p>
                          <div className="mt-3 flex items-center justify-between">
                            <span className="text-xs text-slate-600">{m.status}</span>
                            {mediaUrl && (
                              <a href={mediaUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-blue-600 hover:underline">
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
