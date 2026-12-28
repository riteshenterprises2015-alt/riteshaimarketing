'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  XCircle,
  Edit3,
  Phone,
  RefreshCw,
  AlertCircle,
  Clock,
  Copy,
  Check,
} from 'lucide-react';
import { api } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';
import ContentMedia from '@/components/content/ContentMedia';
import { manualApprovalShare } from '@/lib/whatsapp-manual';

const OWNER_WHATSAPP = process.env.NEXT_PUBLIC_OWNER_WHATSAPP || '+919604919747';

interface ApprovalItem {
  id: string;
  whatsappTo: string;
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

const DECISION_LABELS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Pending', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  APPROVED: { label: 'Approved', color: 'bg-green-100 text-green-700 border-green-200' },
  REJECTED: { label: 'Rejected', color: 'bg-red-100 text-red-700 border-red-200' },
  MODIFICATION_REQUESTED: { label: 'Modification Requested', color: 'bg-orange-100 text-orange-700 border-orange-200' },
  EXPIRED: { label: 'Expired', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export default function ApprovalsPage() {
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingAction, setPendingAction] = useState<{ approvalId: string; action: string } | null>(null);
  const [canDecide, setCanDecide] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  const load = async () => {
    try {
      const data = await api.get<{ approvals: ApprovalItem[] }>('/api/whatsapp/approvals/pending');
      setApprovals(data.approvals || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load approvals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCanDecide(isAdminOrOwner());
    load();
    api
      .get<{ manual?: boolean; approvalMode?: string }>('/api/whatsapp/status')
      .then((s) => setManualMode(s.manual === true || s.approvalMode === 'manual'))
      .catch(() => undefined);
  }, []);

  const copyManualMessage = async (approvalId: string, text: string) => {
    setError('');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(approvalId);
      window.setTimeout(() => setCopiedId((cur) => (cur === approvalId ? '' : cur)), 2000);
    } catch {
      setError('Copy nahi ho paya. Content item page par "Message preview" se manually copy karein.');
    }
  };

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
                contentItem: { ...a.contentItem, status: action === 'approved' ? 'APPROVED' : action === 'rejected' ? 'REJECTED' : 'MODIFICATION_REQUESTED' },
              }
            : a
        )
      );
      const label = action === 'approved' ? 'Approved' : action === 'rejected' ? 'Rejected' : 'Modification requested';
      setNotice(
        action === 'approved'
          ? scheduledFor
            ? `${label} — this post will go live automatically at ${formatIst(scheduledFor)} IST. No second approval is needed.`
            : `${label} — no schedule is set. Set a schedule (it will auto-publish at that time) or publish it now from the Social page.`
          : `${label} — content status updated.`
      );
    } catch (err: any) {
      setError(err.message || `Failed to ${action}`);
    } finally {
      setPendingAction(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-4 mx-auto" />
          <p className="text-slate-600">Loading approvals...</p>
        </div>
      </div>
    );
  }

  const pendingCount = approvals.filter((a) => String(a.decision).toUpperCase() === 'PENDING' && !isExpired(a.expiresAt)).length;

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">WhatsApp Approvals</h1>
            <p className="text-slate-600 mt-1">
              {manualMode
                ? `Manual mode: approval message copy karke apne WhatsApp (${OWNER_WHATSAPP}) se bhejein, phir yahan Approve / Reject karein.`
                : `Review and approve content sent to the owner's WhatsApp (${OWNER_WHATSAPP}) before publishing.`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {pendingCount > 0 && (
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                {pendingCount} pending
              </span>
            )}
            <button
              onClick={() => { setLoading(true); load(); }}
              className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
          </div>
        </div>

        {notice && (
          <div className="mb-4 p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mb-6 p-4 rounded-lg border bg-blue-50 border-blue-200 text-blue-900 flex items-start gap-3">
          <Phone className="w-5 h-5 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold">
              {manualMode ? 'Manual WhatsApp approval mode' : 'How approvals work'}
            </p>
            <p className="text-xs mt-1 text-blue-800">
              {manualMode ? (
                <>
                  Is mode me app koi automatic WhatsApp API message nahi bhejta. Har pending request ke saath{' '}
                  <strong>Open WhatsApp</strong> aur <strong>Copy message</strong> buttons hain — message apne WhatsApp
                  Business App se owner number ({OWNER_WHATSAPP}) par bhejein, phir yahan <strong>Approve</strong> /{' '}
                  <strong>Reject</strong> / <strong>Modify</strong> dabayein. Sirf website par approved content publish
                  hota hai. Approve kiye hue scheduled posts apne scheduled time par{' '}
                  <strong>automatically publish</strong> hote hain; unscheduled approved posts Social page se manually
                  publish karein. Pending requests 48 ghante me expire ho jati hain. Automatic WhatsApp connection
                  (Twilio/Meta) abhi Coming Soon hai — Manual mode active rakhein taaki approval workflow chalta rahe.
                </>
              ) : (
                <>
                  Send a composed post (message + URL + image/video preview) to WhatsApp from a content item page, or
                  set a schedule so the approval request is sent automatically before the scheduled time. Approve,
                  reject, or request a modification here or on WhatsApp. Only <strong>approved</strong> content with a
                  valid, unexpired approval is published. Once you approve a scheduled post, it goes live{' '}
                  <strong>automatically at its scheduled time</strong> — no second approval is needed. Unscheduled
                  approved posts can be published from the Social page. Rejected, expired, edited or unapproved content
                  is never auto-published. Pending requests expire after 48 hours.
                </>
              )}
            </p>
          </div>
        </div>

        {approvals.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center">
            <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Phone className="w-8 h-8 text-amber-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">No approval requests yet</h3>
            <p className="text-slate-600 mb-5">
              {manualMode
                ? 'Open a content item and click “Create manual approval request” to get an approval code and message.'
                : 'Open a content item and click “Send for WhatsApp approval” to create a request.'}
            </p>
            <Link href="/content/items" className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-md hover:bg-slate-800">
              Open content library
            </Link>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-4 py-3 font-medium text-slate-500">Content</th>
                    <th className="px-4 py-3 font-medium text-slate-500">Caption / Hook</th>
                    <th className="px-4 py-3 font-medium text-slate-500">{manualMode ? 'Send to (manual)' : 'Sent to'}</th>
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
                    const manualShare =
                      manualMode && decisionUpper === 'PENDING' && !expired
                        ? manualApprovalShare({
                            approvalId: a.id,
                            title: a.contentItem.title,
                            caption: rowCaption || 'No caption',
                            targetUrl: a.previewTargetUrl,
                            platforms: Array.isArray(a.previewPlatforms) ? a.previewPlatforms.map(String) : [],
                            mediaUrl: a.previewMediaUrl,
                            expiresAt: a.expiresAt,
                            whatsappTo: a.whatsappTo,
                          })
                        : null;
                    return (
                      <tr key={a.id} className={`hover:bg-slate-50 transition ${expired ? 'bg-red-50/60' : ''}`}>
                        <td className="px-4 py-4">
                          <Link href={`/content/items/${a.contentItem.id}`} className="font-medium text-slate-900 hover:text-blue-600">
                            {a.contentItem.title}
                          </Link>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {String(a.contentItem.format || '').replace(/_/g, ' ')}
                            {a.contentVersion ? ` · v${a.contentVersion.versionNumber}` : ''}
                            {a.contentItem.businessSegment ? ` · ${a.contentItem.businessSegment}` : ''}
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
                          {manualShare && (
                            <div className="mt-1.5 text-[11px] text-slate-600">
                              Approval code:{' '}
                              <span className="font-mono font-semibold text-slate-900">{manualShare.approvalCode}</span>
                            </div>
                          )}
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
                        <td className="px-4 py-4 text-xs text-slate-600 font-mono">{a.whatsappTo}</td>
                        <td className="px-4 py-4">
                          <span className={`inline-block px-2 py-1 rounded-full text-xs font-medium border ${expired ? DECISION_LABELS.EXPIRED.color : info.color}`}>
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
                              {manualShare && (
                                <>
                                  <a
                                    href={manualShare.whatsappUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1.5 rounded bg-green-600 hover:bg-green-700 text-white inline-flex items-center gap-1 text-xs font-medium transition"
                                    title="Open WhatsApp with the approval message pre-filled"
                                  >
                                    <Phone className="w-3.5 h-3.5" /> Open WhatsApp
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => copyManualMessage(a.id, manualShare.message)}
                                    className="px-2.5 py-1.5 rounded bg-white text-blue-700 hover:bg-blue-50 border border-blue-200 inline-flex items-center gap-1 text-xs font-medium transition"
                                    title="Copy the full approval message"
                                  >
                                    {copiedId === a.id ? (
                                      <Check className="w-3.5 h-3.5 text-green-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                    {copiedId === a.id ? 'Copied' : 'Copy message'}
                                  </button>
                                </>
                              )}
                              <button
                                onClick={() => handleAction(a.id, a.contentItem.id, 'approved', scheduledFor)}
                                disabled={busy}
                                className="px-2.5 py-1.5 rounded bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 flex items-center gap-1 text-xs font-medium transition disabled:opacity-50"
                                title="Approve"
                              >
                                <CheckCircle className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                onClick={() => handleAction(a.id, a.contentItem.id, 'rejected', scheduledFor)}
                                disabled={busy}
                                className="px-2.5 py-1.5 rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 flex items-center gap-1 text-xs font-medium transition disabled:opacity-50"
                                title="Reject"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </button>
                              <button
                                onClick={() => {
                                  const notes = window.prompt('What modification is needed?');
                                  if (notes !== null && notes.trim()) {
                                    handleAction(a.id, a.contentItem.id, 'modification_requested', scheduledFor, notes.trim());
                                  }
                                }}
                                disabled={busy}
                                className="px-2.5 py-1.5 rounded bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200 flex items-center gap-1 text-xs font-medium transition disabled:opacity-50"
                                title="Request modification"
                              >
                                <Edit3 className="w-3.5 h-3.5" /> Modify
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-slate-500">
                              {expired ? 'Expired' : `Decided${a.decidedAt ? ` ${new Date(a.decidedAt).toLocaleDateString('en-IN')}` : ''}`}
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
      </div>
    </div>
  );
}
