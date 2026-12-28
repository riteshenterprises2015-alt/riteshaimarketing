'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Edit3,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { api } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';
import ContentMedia from '@/components/content/ContentMedia';

interface ApprovalItem {
  id: string;
  whatsappTo?: string;
  decision: string;
  expiresAt: string;
  createdAt: string;
  decidedAt?: string | null;
  modificationNotes?: string | null;
  previewCaption?: string | null;
  previewMediaUrl?: string | null;
  previewMediaType?: string | null;
  previewTargetUrl?: string | null;
  previewPlatforms?: string[] | null;
  contentItem: {
    id: string;
    title: string;
    status: string;
    format: string;
    businessSegment?: string;
    scheduledFor?: string | null;
  };
  contentVersion: {
    id: string;
    versionNumber: number;
    hook?: string | null;
    script?: string | null;
    caption?: string | null;
    hashtags?: string[] | null;
    youtubeTitle?: string | null;
    youtubeDescription?: string | null;
    facebookCaption?: string | null;
    instagramCaption?: string | null;
    linkedinPost?: string | null;
    cta?: string | null;
  } | null;
}

interface ApprovalCounts {
  pending: number;
  approved: number;
  rejected: number;
  modificationRequested?: number;
  expired?: number;
}

const DECISION_LABELS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Pending', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  APPROVED: { label: 'Approved', color: 'bg-green-100 text-green-700 border-green-200' },
  REJECTED: { label: 'Rejected', color: 'bg-red-100 text-red-700 border-red-200' },
  MODIFICATION_REQUESTED: { label: 'Modification Requested', color: 'bg-orange-100 text-orange-700 border-orange-200' },
  EXPIRED: { label: 'Expired', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export default function ApprovalsPanel() {
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [counts, setCounts] = useState<ApprovalCounts>({ pending: 0, approved: 0, rejected: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingAction, setPendingAction] = useState<{ approvalId: string; action: string } | null>(null);
  const [canDecide, setCanDecide] = useState(false);

  const load = useCallback(async (silent = false) => {
    try {
      const data = await api.get<{ approvals?: ApprovalItem[]; counts?: Partial<ApprovalCounts> }>(
        '/api/approvals/pending'
      );
      const list = data.approvals || [];
      setApprovals(list);
      setCounts({
        pending: Number(data.counts?.pending ?? list.length) || 0,
        approved: Number(data.counts?.approved ?? 0) || 0,
        rejected: Number(data.counts?.rejected ?? 0) || 0,
        modificationRequested: Number(data.counts?.modificationRequested ?? 0) || 0,
        expired: Number(data.counts?.expired ?? 0) || 0,
      });
      if (!silent) setError('');
    } catch (err: any) {
      const raw = String(err?.message || '');
      setError(/whatsapp/i.test(raw) ? 'Failed to load approvals.' : raw || 'Failed to load approvals');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setCanDecide(isAdminOrOwner());
    load();
  }, [load]);

  const decisionInfo = (decision: string) =>
    DECISION_LABELS[String(decision).toUpperCase()] || DECISION_LABELS.PENDING;

  const isExpired = (expiresAt: string) => new Date(expiresAt) < new Date();

  const formatIst = (iso?: string | null) =>
    iso
      ? new Intl.DateTimeFormat('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Asia/Kolkata',
        }).format(new Date(iso))
      : '';

  const handleAction = async (
    approvalId: string,
    contentItemId: string,
    action: string,
    scheduledFor?: string | null,
    notes?: string
  ) => {
    setError('');
    setNotice('');
    setPendingAction({ approvalId, action });
    try {
      await api.post('/api/approvals/decide', {
        content_item_id: contentItemId,
        approval_id: approvalId,
        decision: action,
        modification_notes: notes || undefined,
      });

      setApprovals((prev) =>
        prev.map((a) =>
          a.id === approvalId
            ? {
                ...a,
                decision: action.toUpperCase(),
                decidedAt: new Date().toISOString(),
                modificationNotes: action === 'modification_requested' ? notes || null : a.modificationNotes,
                contentItem: {
                  ...a.contentItem,
                  status:
                    action === 'approved'
                      ? 'APPROVED'
                      : action === 'rejected'
                        ? 'REJECTED'
                        : 'MODIFICATION_REQUESTED',
                },
              }
            : a
        )
      );
      const label = action === 'approved' ? 'Approved' : action === 'rejected' ? 'Rejected' : 'Modification requested';
      setNotice(
        action === 'approved'
          ? scheduledFor
            ? `${label} — this post will go live automatically at ${formatIst(scheduledFor)} IST. No second approval is needed.`
            : `${label} — no schedule is set. Set a schedule (it will auto-publish at that time) or publish it now from Schedule → Publish.`
          : `${label} — content status updated.`
      );
      // Re-fetch real counts from the server after the decision is recorded.
      await load(true).catch(() => undefined);
    } catch (err: any) {
      const raw = String(err?.message || '');
      setError(/whatsapp/i.test(raw) ? 'Could not record the decision. Please try again.' : raw || `Failed to ${action}`);
    } finally {
      setPendingAction(null);
    }
  };

  const pendingList = approvals.filter((a) => String(a.decision || 'PENDING').toUpperCase() === 'PENDING');
  const pendingCount = pendingList.filter((a) => !isExpired(a.expiresAt)).length;

  const countCards: Array<{
    key: 'pending' | 'approved' | 'rejected';
    label: string;
    hint: string;
    value: number;
    tone: string;
    valueTone: string;
    icon: any;
  }> = [
    {
      key: 'pending',
      label: 'Pending',
      hint: 'Waiting for owner review',
      value: counts.pending || pendingCount,
      tone: 'hover:border-amber-300 hover:bg-amber-50/60',
      valueTone: 'text-amber-700',
      icon: Clock,
    },
    {
      key: 'approved',
      label: 'Approved',
      hint: 'All-time approved requests',
      value: counts.approved,
      tone: 'hover:border-emerald-300 hover:bg-emerald-50/60',
      valueTone: 'text-emerald-700',
      icon: CheckCircle2,
    },
    {
      key: 'rejected',
      label: 'Rejected',
      hint: 'All-time rejected requests',
      value: counts.rejected,
      tone: 'hover:border-red-300 hover:bg-red-50/60',
      valueTone: 'text-red-700',
      icon: XCircle,
    },
  ];

  if (loading) {
    return (
      <div className="card p-10 text-center" data-approvals-panel>
        <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-brand-100 border-t-brand-600" />
        <p className="text-sm font-medium text-slate-500">Loading approvals...</p>
      </div>
    );
  }

  return (
    <section data-approvals-panel>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Approval summary — click Refresh to reload pending requests
        </p>
        <button
          type="button"
          onClick={() => {
            setLoading(false);
            load();
          }}
          className="btn-secondary btn-sm"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {countCards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.key}
              data-approval-count={c.key}
              className={`card p-4 transition ${c.tone}`}
              title={c.label}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{c.label}</p>
                <Icon className="h-4 w-4 shrink-0 text-slate-400" />
              </div>
              <p className={`mt-0.5 font-display text-2xl font-extrabold ${c.valueTone}`}>{c.value}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{c.hint}</p>
            </div>
          );
        })}
      </div>

      {(counts.modificationRequested || 0) > 0 || (counts.expired || 0) > 0 ? (
        <p className="mb-4 text-xs text-slate-500">
          {(counts.modificationRequested || 0) > 0 && <>Modification requested: {counts.modificationRequested}. </>}
          {(counts.expired || 0) > 0 && <>Expired: {counts.expired}.</>}
        </p>
      ) : null}

      {notice && (
        <div role="status" className="alert-success mb-4">
          <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="alert-error mb-4">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mb-6 flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-brand-950">
        <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
        <div>
          <p className="text-sm font-bold">How approvals work</p>
          <p className="mt-1 text-xs leading-relaxed text-brand-900/85">
            Send a composed post (message + link + image/video preview) for approval from a content item page, or set a
            schedule so the approval request is created automatically. Approve, reject, or request a change here. Only{' '}
            <strong>approved</strong> content with a valid, unexpired approval is published. Once you approve a
            scheduled post, it goes live <strong>automatically at its scheduled time</strong> — no second approval is
            needed. Unscheduled approved posts can be published from Schedule → Publish. Rejected, expired, edited or
            unapproved content is never auto-published. Pending requests expire after 48 hours.
          </p>
        </div>
      </div>

      {approvals.length === 0 ? (
        <div className="card p-8 text-center sm:p-10">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50">
            <ClipboardCheck className="h-8 w-8 text-amber-600" />
          </div>
          <h3 className="section-title mb-2">No pending approval requests</h3>
          <p className="mx-auto mb-5 max-w-lg text-sm text-slate-600">
            Open a content item and click &ldquo;Send for approval&rdquo; to create a request.
          </p>
          <Link href="/content/items" className="btn-primary btn-sm">
            Open content library
          </Link>
        </div>
      ) : (
        <div className="table-shell">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-100 bg-slate-50/80">
                <tr>
                  <th className="px-4 py-3 font-medium text-slate-500">Content</th>
                  <th className="px-4 py-3 font-medium text-slate-500">Caption / Hook</th>
                  <th className="px-4 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-4 py-3 font-medium text-slate-500">Expires</th>
                  <th className="px-4 py-3 font-medium text-slate-500 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {approvals.map((a) => {
                  const decisionUpper = String(a.decision || 'PENDING').toUpperCase();
                  const info = decisionInfo(decisionUpper);
                  const expired = decisionUpper === 'PENDING' && isExpired(a.expiresAt);
                  const busy = pendingAction?.approvalId === a.id;
                  const scheduledFor = a.contentItem.scheduledFor || null;
                  const rowCaption =
                    a.previewCaption ||
                    a.contentVersion?.caption ||
                    a.contentVersion?.hook ||
                    a.contentVersion?.script ||
                    '';
                  return (
                    <tr
                      key={a.id}
                      data-approval-row={a.id}
                      className={`hover:bg-slate-50 transition ${expired ? 'bg-red-50/60' : ''}`}
                    >
                      <td className="px-4 py-4">
                        <Link
                          href={`/content/items/${a.contentItem.id}`}
                          className="font-medium text-slate-900 hover:text-blue-600"
                        >
                          {a.contentItem.title}
                        </Link>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {String(a.contentItem.format || '').replace(/_/g, ' ')}
                          {a.contentVersion ? ` · v${a.contentVersion.versionNumber}` : ''}
                        </div>
                        {scheduledFor && (
                          <div className="text-[11px] text-blue-700 mt-0.5 font-medium">
                            Scheduled: {formatIst(scheduledFor)} IST
                            {decisionUpper === 'PENDING'
                              ? ' · auto-publishes after approval'
                              : decisionUpper === 'APPROVED'
                                ? ' · auto-publishes, no second approval'
                                : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4 text-slate-600 max-w-[320px]">
                        <div className="line-clamp-3 text-xs whitespace-pre-wrap">
                          {rowCaption || 'No caption'}
                        </div>
                        {a.previewTargetUrl && (
                          <a
                            href={a.previewTargetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-blue-600 hover:underline block truncate mt-1"
                          >
                            {a.previewTargetUrl}
                          </a>
                        )}
                        {Array.isArray(a.previewPlatforms) && a.previewPlatforms.length > 0 && (
                          <div className="text-[11px] text-slate-500 mt-1">
                            Platforms: {a.previewPlatforms.join(', ')}
                          </div>
                        )}
                        {a.previewMediaUrl && (
                          <div className="mt-2 max-w-[280px]">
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
                        {a.contentVersion?.hashtags && a.contentVersion.hashtags.length > 0 && (
                          <div className="text-[11px] text-slate-400 mt-1 truncate">
                            {a.contentVersion.hashtags.slice(0, 4).join(' ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <span
                          className={`inline-block px-2 py-1 rounded-full text-xs font-medium border ${
                            expired ? DECISION_LABELS.EXPIRED.color : info.color
                          }`}
                        >
                          {expired ? 'Expired' : info.label}
                        </span>
                        {decisionUpper === 'MODIFICATION_REQUESTED' && a.modificationNotes && (
                          <div className="text-xs text-orange-700 mt-1 max-w-[200px]">{a.modificationNotes}</div>
                        )}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {new Date(a.expiresAt).toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-right">
                        {decisionUpper === 'PENDING' && !expired && !canDecide ? (
                          <span className="text-xs font-medium text-amber-700">Waiting for owner/admin decision</span>
                        ) : decisionUpper === 'PENDING' && !expired ? (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              onClick={() => handleAction(a.id, a.contentItem.id, 'approved', scheduledFor)}
                              disabled={busy}
                              data-approval-approve
                              className="px-2.5 py-1.5 rounded bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 flex items-center gap-1 text-xs font-medium transition disabled:opacity-50"
                              title="Approve"
                            >
                              <CheckCircle className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              onClick={() => handleAction(a.id, a.contentItem.id, 'rejected', scheduledFor)}
                              disabled={busy}
                              data-approval-reject
                              className="px-2.5 py-1.5 rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 flex items-center gap-1 text-xs font-medium transition disabled:opacity-50"
                              title="Reject"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                            <button
                              onClick={() => {
                                const notes = window.prompt('What modification is needed?');
                                if (notes !== null && notes.trim()) {
                                  handleAction(
                                    a.id,
                                    a.contentItem.id,
                                    'modification_requested',
                                    scheduledFor,
                                    notes.trim()
                                  );
                                }
                              }}
                              disabled={busy}
                              data-approval-modify
                              className="px-2.5 py-1.5 rounded bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200 flex items-center gap-1 text-xs font-medium transition disabled:opacity-50"
                              title="Request modification"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Modify
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-slate-500">
                            {expired
                              ? 'Expired'
                              : `Decided${a.decidedAt ? ` ${new Date(a.decidedAt).toLocaleDateString('en-IN')}` : ''}`}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
