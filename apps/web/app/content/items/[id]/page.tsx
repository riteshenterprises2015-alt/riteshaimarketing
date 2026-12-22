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
} from 'lucide-react';
import { api } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';
import { formatLabel, segmentLabel, statusInfo } from '@/lib/content-options';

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
  scheduledFor?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  topic?: { id: string; title: string } | null;
  creator?: { id: string; fullName: string; email?: string } | null;
  versions: ContentVersion[];
  approvals: Array<{
    id: string;
    decision: string;
    whatsappTo: string;
    expiresAt: string;
    decidedAt?: string | null;
    modificationNotes?: string | null;
    createdAt?: string;
  }>;
  media: Array<{
    id: string;
    mediaType: string;
    status: string;
    fileUrl: string;
    provider: string;
    filePath?: string;
    mimeType?: string;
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

export default function ContentDetailPage() {
  const params = useParams();
  const itemId = String((params as any)?.id || '');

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

  const decide = async (decision: 'approved' | 'rejected' | 'modification_requested', notes?: string) => {
    if (!item) return;
    setError('');
    setNotice('');
    setBusy(decision);
    try {
      await api.post('/api/approvals/decide', {
        content_item_id: item.id,
        decision,
        modification_notes: notes || undefined,
      });
      setNotice(
        decision === 'approved'
          ? 'Content approved. You can now publish it from the Social page using your own connected account.'
          : decision === 'rejected'
          ? 'Content rejected.'
          : 'Modification requested. Edit the content and send it for approval again.'
      );
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to record decision');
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
      setNotice(`Version ${res.version.versionNumber} added. Content is now pending approval.`);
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
                              onClick={() => decide('approved')}
                              disabled={busy !== null}
                              className="px-3 py-1.5 rounded bg-green-50 text-green-700 hover:bg-green-100 border border-green-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              onClick={() => decide('rejected')}
                              disabled={busy !== null}
                              className="px-3 py-1.5 rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                            <button
                              onClick={() => {
                                const notes = window.prompt('What modification is needed?');
                                if (notes !== null && notes.trim()) decide('modification_requested', notes.trim());
                              }}
                              disabled={busy !== null}
                              className="px-3 py-1.5 rounded bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200 flex items-center gap-1 text-xs font-medium disabled:opacity-50"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Request modification
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'media' && (
              <div>
                {item.media.length === 0 ? (
                  <div className="text-center py-8">
                    <ImageIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm text-slate-500">No media attached to this content item yet.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {item.media.map((m) => (
                      <div key={m.id} className="border border-slate-200 rounded-lg p-4">
                        <div className="flex items-center gap-2 mb-2">
                          {m.mediaType === 'VIDEO' ? <Film className="w-4 h-4 text-slate-500" /> : <ImageIcon className="w-4 h-4 text-slate-500" />}
                          <span className="text-sm font-medium text-slate-900">{m.mediaType}</span>
                          <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{m.provider}</span>
                        </div>
                        <p className="text-xs text-slate-500 break-all">{m.filePath || m.fileUrl}</p>
                        <div className="mt-3 flex items-center justify-between">
                          <span className="text-xs text-slate-600">{m.status}</span>
                          {m.fileUrl && (
                            <a href={m.fileUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-blue-600 hover:underline">
                              Open file
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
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
