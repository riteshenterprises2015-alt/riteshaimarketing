'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams, useRouter } from 'next/navigation';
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
  Phone,
  CalendarClock,
  Eye,
  Pencil,
  History,
  Image as ImageIcon,
  Copy,
  Check,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';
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
import { manualApprovalShare } from '@/lib/whatsapp-manual';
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

const OWNER_WHATSAPP = process.env.NEXT_PUBLIC_OWNER_WHATSAPP || '+919604919747';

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

type TabKey = 'previews' | 'details' | 'versions' | 'approvals' | 'media' | 'edit';
const VALID_TABS: TabKey[] = ['previews', 'details', 'versions', 'approvals', 'media', 'edit'];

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
  const [canDecide, setCanDecide] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [copiedManual, setCopiedManual] = useState<'message' | 'code' | ''>('');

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
    setCanDecide(isAdminOrOwner());
    setLoading(true);
    load();
  }, [load]);

  // Manual WhatsApp approval mode: no automatic API message is sent; the owner
  // copies/opens the request and decides on the website.
  useEffect(() => {
    let active = true;
    api
      .get<{ manual?: boolean; approvalMode?: string }>('/api/whatsapp/status')
      .then((s) => {
        if (active) setManualMode(s.manual === true || s.approvalMode === 'manual');
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Keep editable quick-control inputs in sync with loaded data.
  useEffect(() => {
    if (!item) return;
    setTargetUrlInput(item.targetUrl || '');
    setScheduleInput(item.scheduledFor ? toLocalDatetimeInput(item.scheduledFor) : '');
  }, [item?.id, item?.targetUrl, item?.scheduledFor]);

  // Show a one-time notice handed over by the Compose page, honour ?tab= and
  // open the Approvals tab when arriving right after a request was sent.
  useEffect(() => {
    if (!query) return;
    const qNotice = query.get('notice');
    if (qNotice) setNotice(qNotice);
    const qTab = query.get('tab') as TabKey | null;
    if (query.get('approval') === 'requested' || qTab === 'approvals') {
      setTab('approvals');
    } else if (qTab && VALID_TABS.includes(qTab)) {
      setTab(qTab);
    }
  }, [query, itemId]);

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
      if (res.manual) {
        setManualMode(true);
        setNotice(res.message || 'Manual WhatsApp approval request ready. Send the message from your own WhatsApp, then Approve or Reject it on the website.');
      } else {
        const base = res.message || 'Approval request created.';
        setNotice(
          res.sent
            ? `${base} Approval ID ${res.approvalId}. Review it on the Approvals page.`
            : base
        );
      }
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

  /**
   * Inline correction from a platform preview card. Saves via the full edit
   * endpoint (which clears earlier approval and, for already-live content,
   * creates a new DRAFT revision). Errors are re-thrown so the inline editor
   * can show them next to the field.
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
      `"${item.title}" delete karein?\n\nDraft kabhi publish nahi hua to wo permanently delete ho jayega. Agar ye post publish ho chuka hai to delete nahi hoga — archive ho jayega aur live post, uske metrics aur history safe rahenge.`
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
          res.message ||
            'Ye content publish ho chuka hai, isliye delete nahi kiya — archive kar diya gaya. Live post aur history safe hain.'
        );
        await load();
        return;
      }
      router.push(`/content/items?notice=${encodeURIComponent(res?.message || 'Content delete ho gaya.')}`);
    } catch (err: any) {
      setError(err.message || 'Content delete nahi ho paya');
      setBusy(null);
    }
  };

  const copyText = async (text: string, which: 'message' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedManual(which);
      window.setTimeout(() => {
        setCopiedManual((cur) => (cur === which ? '' : cur));
      }, 2000);
    } catch {
      setError('Copy nahi ho paya. Message preview se text select karke manually copy karein.');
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
          ? 'Target URL saved as a new DRAFT version — the earlier live post stays unchanged. Send the updated content for fresh WhatsApp approval.'
          : trimmed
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
  const latestVersion = latestVersionOf(item);
  const pendingApproval = item.approvals.find(
    (a) =>
      String(a.decision).toUpperCase() === 'PENDING' &&
      new Date(a.expiresAt) > new Date() &&
      (!latestVersion || a.contentVersionId === latestVersion.id)
  );
  const hasPending = !!pendingApproval;
  const isLiveItem = item.status === 'PUBLISHED';
  const pendingPlatforms =
    Array.isArray(pendingApproval?.previewPlatforms) && pendingApproval!.previewPlatforms!.length > 0
      ? pendingApproval!.previewPlatforms!.map(String)
      : (item.targetPlatforms || []).map(String);
  const manualShare =
    manualMode && pendingApproval
      ? manualApprovalShare({
          approvalId: pendingApproval.id,
          title: item.title,
          caption:
            pendingApproval.previewCaption ??
            latestVersion?.caption ??
            latestVersion?.hook ??
            latestVersion?.script ??
            item.title,
          targetUrl: pendingApproval.previewTargetUrl ?? item.targetUrl,
          platforms: pendingPlatforms,
          mediaUrl: pendingApproval.previewMediaUrl,
          expiresAt: pendingApproval.expiresAt,
          whatsappTo: pendingApproval.whatsappTo,
        })
      : null;
  const approvalButtonLabel = manualMode
    ? hasPending
      ? 'Show manual approval details'
      : 'Create manual approval request'
    : hasPending
      ? 'Resend WhatsApp approval'
      : 'Send for WhatsApp approval';

  const tabs: Array<{ key: TabKey; label: string; count?: number; icon: any }> = [
    { key: 'previews', label: 'Live Previews', icon: Eye },
    { key: 'edit', label: 'Edit', icon: Pencil },
    { key: 'details', label: 'Overview', icon: FileText },
    { key: 'versions', label: 'Versions', count: item.versions.length, icon: History },
    { key: 'approvals', label: 'Approvals', count: item.approvals.length, icon: Phone },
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
              <button
                type="button"
                onClick={sendForApproval}
                disabled={busy !== null || item.versions.length === 0}
                title={
                  item.versions.length === 0
                    ? 'Add a version first (manual version ya Edit content)'
                    : manualMode
                      ? hasPending
                        ? 'Manual approval mode: koi automatic WhatsApp message nahi bheja jayega — neeche Open WhatsApp / Copy message use karein'
                        : 'Manual approval request banayein (app WhatsApp message nahi bhejega; aap khud bhejenge)'
                      : hasPending
                        ? 'Pending approval ka WhatsApp message dobara bhejein (same approval code)'
                        : ''
                }
                className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-md disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {busy === 'send' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {approvalButtonLabel}
              </button>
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
                    ? 'Publish ho chuka content delete nahi hota — ye archive hoga (live post aur history safe)'
                    : 'Content delete karein'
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
                This item has no content version yet. Use &ldquo;Edit content&rdquo; or &ldquo;Add manual version&rdquo;, then send it for approval.
              </p>
            )}
            {hasPending && !manualMode && (
              <p className="text-xs text-amber-700 mt-2">
                A WhatsApp approval request is pending (sent to {pendingApproval?.whatsappTo || OWNER_WHATSAPP}, expires {formatDateTime(pendingApproval?.expiresAt)}). Agar WhatsApp par message nahi mila ho to &ldquo;Resend WhatsApp approval&rdquo; dabayein — same approval code dobara bheja jayega.
              </p>
            )}
            {manualMode && (
              <div
                id="manual-whatsapp-panel"
                className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950"
              >
                <div className="flex items-start gap-2">
                  <Phone className="w-4 h-4 mt-0.5 shrink-0 text-blue-700" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">Manual WhatsApp approval mode</p>
                    {manualShare && pendingApproval ? (
                      <>
                        <p className="text-xs text-blue-900 mt-0.5">
                          Approval code{' '}
                          <span className="font-mono font-semibold">{manualShare.approvalCode}</span> (expires{' '}
                          {formatDateTime(pendingApproval.expiresAt)}). App ne koi automatic WhatsApp message nahi bheja —
                          apne WhatsApp Business App se message bhejein, phir yahin Approve ya Reject karein. Approve hone ke
                          baad scheduled content due time par auto-publish hoga.
                        </p>
                        <ol className="text-xs text-blue-900 mt-2 list-decimal pl-4 space-y-0.5">
                          <li>
                            &ldquo;Open WhatsApp&rdquo; dabayein (message pre-filled khulega) ya &ldquo;Copy message&rdquo;
                            karke apne WhatsApp me paste karein.
                          </li>
                          <li>
                            Owner number{' '}
                            <span className="font-medium">
                              {pendingApproval.whatsappTo || OWNER_WHATSAPP}
                            </span>{' '}
                            par message send karein.
                          </li>
                          <li>
                            Website par <span className="font-medium">Approve</span> /{' '}
                            <span className="font-medium">Reject</span> /{' '}
                            <span className="font-medium">Request modification</span> choose karein.
                          </li>
                        </ol>
                        <div className="flex flex-wrap items-center gap-2 mt-3">
                          <a
                            id="manual-open-whatsapp"
                            href={manualShare.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-md bg-green-600 hover:bg-green-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <Phone className="w-3.5 h-3.5" /> Open WhatsApp
                          </a>
                          <button
                            id="manual-copy-message"
                            type="button"
                            onClick={() => copyText(manualShare.message, 'message')}
                            className="px-3 py-1.5 rounded-md border border-blue-300 bg-white hover:bg-blue-50 text-blue-800 text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            {copiedManual === 'message' ? (
                              <Check className="w-3.5 h-3.5 text-green-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedManual === 'message' ? 'Message copied' : 'Copy message'}
                          </button>
                          <button
                            id="manual-copy-code"
                            type="button"
                            onClick={() => copyText(manualShare.approvalCode, 'code')}
                            className="px-3 py-1.5 rounded-md border border-blue-300 bg-white hover:bg-blue-50 text-blue-800 text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            {copiedManual === 'code' ? (
                              <Check className="w-3.5 h-3.5 text-green-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedManual === 'code'
                              ? 'Code copied'
                              : `Copy code (${manualShare.approvalCode})`}
                          </button>
                          {canDecide && (
                            <>
                              <button
                                id="manual-approve-btn"
                                type="button"
                                onClick={() => decide(pendingApproval.id, 'approved')}
                                disabled={busy !== null}
                                className="px-3 py-1.5 rounded-md bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                id="manual-reject-btn"
                                type="button"
                                onClick={() => decide(pendingApproval.id, 'rejected')}
                                disabled={busy !== null}
                                className="px-3 py-1.5 rounded-md bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </button>
                              <button
                                id="manual-modify-btn"
                                type="button"
                                onClick={() => {
                                  const notes = window.prompt('What modification is needed?');
                                  if (notes !== null && notes.trim()) {
                                    decide(pendingApproval.id, 'modification_requested', notes.trim());
                                  }
                                }}
                                disabled={busy !== null}
                                className="px-3 py-1.5 rounded-md bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                              >
                                <Edit3 className="w-3.5 h-3.5" /> Request modification
                              </button>
                            </>
                          )}
                        </div>
                        <details className="mt-2">
                          <summary className="text-xs cursor-pointer font-medium text-blue-800">
                            Message preview
                          </summary>
                          <pre className="mt-1 whitespace-pre-wrap break-words rounded bg-white/80 border border-blue-200 p-2 text-xs text-slate-800 max-h-48 overflow-auto">
                            {manualShare.message}
                          </pre>
                        </details>
                      </>
                    ) : (
                      <p className="text-xs text-blue-900 mt-0.5">
                        Manual mode active hai: app automatic WhatsApp message nahi bhejega. Upar &ldquo;Create manual
                        approval request&rdquo; dabayein, phir code/message copy karke apne WhatsApp se bhejein aur website
                        par Approve / Reject karein.
                      </p>
                    )}
                  </div>
                </div>
              </div>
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
                    Saving a correction updates the preview and clears any earlier approval, so the corrected post is approved
                    on WhatsApp again before it goes live.
                  </p>
                </div>

                {isLiveItem && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">This post is already live.</p>
                      <p>
                        Any correction to text, media, URL, platforms or schedule is saved as a new DRAFT version — the live post
                        stays unchanged and the new version needs fresh WhatsApp approval before publishing.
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
                        {manualMode
                          ? 'Saving a schedule clears any old approval. Manual WhatsApp approval mode active hai — content item kholkar approval request banayein; approve hone ke baad post scheduled time par auto-publish hogi.'
                          : 'Saving a schedule clears any old approval and sends a WhatsApp approval request. Due approved posts are published only after the owner approves.'}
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

            {/* ---------------- Approvals ---------------- */}
            {tab === 'approvals' && (
              <div className="space-y-4" data-tab-panel="approvals">
                {item.approvals.length === 0 && (
                  <div className="text-center py-8">
                    <Phone className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm text-slate-500 mb-3">No approval requests yet for this content item.</p>
                    <button
                      type="button"
                      onClick={sendForApproval}
                      disabled={busy !== null || item.versions.length === 0}
                      className="px-4 py-2 bg-green-600 text-white text-sm rounded-md disabled:opacity-50 inline-flex items-center gap-2"
                    >
                      <Send className="w-4 h-4" />{' '}
                      {manualMode ? 'Create manual approval request' : 'Send for WhatsApp approval'}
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
                            {manualMode ? 'For manual WhatsApp send to' : 'Sent to'}{' '}
                            <span className="font-mono">{a.whatsappTo}</span> · Expires {new Date(a.expiresAt).toLocaleString('en-IN')}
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
                              type="button"
                              onClick={() => decide(a.id, 'approved')}
                              disabled={busy !== null}
                              className="px-3 py-1.5 rounded bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => decide(a.id, 'rejected')}
                              disabled={busy !== null}
                              className="px-3 py-1.5 rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                            <button
                              type="button"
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
                              <p className="text-sm text-slate-700 whitespace-pre-wrap break-words">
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
                              No preview snapshot stored for this older request. Create a fresh approval request so the owner sees the exact message, URL and media.
                            </p>
                          )}
                        </div>
                        {a.previewMediaUrl && (
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                              {a.previewMediaType === 'video' ? 'Video' : 'Image'}
                            </p>
                            <ContentMedia
                              media={{
                                id: `approval-${a.id}`,
                                mediaType: a.previewMediaType === 'video' ? 'VIDEO' : 'IMAGE',
                                provider: 'external',
                                fileUrl: a.previewMediaUrl,
                                status: 'READY',
                              }}
                              variant="mock"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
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
