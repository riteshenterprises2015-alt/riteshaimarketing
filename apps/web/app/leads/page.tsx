'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Phone,
  Users,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { api } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';
import Pagination from '@/components/ui/Pagination';

const PAGE_SIZE = 20;

const STATUS_COLOR: Record<string, string> = {
  NEW: 'bg-slate-100 text-slate-800 border-slate-200',
  CONTACTED: 'bg-blue-100 text-blue-800 border-blue-200',
  QUALIFIED: 'bg-amber-100 text-amber-800 border-amber-200',
  DEMO_BOOKED: 'bg-purple-100 text-purple-800 border-purple-200',
  CLOSED_WON: 'bg-green-100 text-green-800 border-green-200',
  CLOSED_LOST: 'bg-red-100 text-red-800 border-red-200',
};

const STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'CLOSED_WON', 'CLOSED_LOST'];

const SOURCE_LABEL: Record<string, string> = {
  FACEBOOK_COMMENT: 'Facebook Comment',
  INSTAGRAM_COMMENT: 'Instagram Comment',
  INSTAGRAM_DM: 'Instagram DM',
  META_LEAD_AD: 'Meta Lead Ad',
  WHATSAPP_DIRECT: 'WhatsApp Direct',
  WEBSITE: 'Website',
  REFERRAL: 'Referral',
  OTHER: 'Other',
};

interface Lead {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  source: string;
  status: string;
  interest?: string | null;
  budget?: string | null;
  timeline?: string | null;
  notes?: string | null;
  lastContactedAt?: string | null;
  createdAt: string;
  assignedToUser?: { id: string; fullName: string; email?: string } | null;
  activities?: LeadActivity[];
}

interface LeadActivity {
  id: string;
  type: string;
  direction?: string | null;
  message?: string | null;
  autoResponded?: boolean;
  requiresApproval?: boolean;
  approvedAt?: string | null;
  approver?: { fullName?: string } | null;
  createdAt: string;
}

export default function LeadsPage() {
  const [stats, setStats] = useState<any>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inbound, setInbound] = useState('');
  const [canApprove, setCanApprove] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), page: String(page) });
      if (statusFilter) qs.set('status', statusFilter);
      const [statsRes, leadsRes] = await Promise.all([
        api.get<any>('/api/leads/stats'),
        api.get<any>(`/api/leads?${qs.toString()}`),
      ]);
      if (requestId !== requestIdRef.current) return;
      const nextLeads = leadsRes?.leads || [];
      setStats(statsRes || null);
      setLeads(nextLeads);
      setTotal(typeof leadsRes?.total === 'number' ? leadsRes.total : nextLeads.length);
      setTotalPages(typeof leadsRes?.totalPages === 'number' ? leadsRes.totalPages : 0);
      if (typeof leadsRes?.totalPages === 'number' && leadsRes.totalPages > 0 && page > leadsRes.totalPages) {
        setPage(leadsRes.totalPages);
      }
    } catch (err: any) {
      if (requestId !== requestIdRef.current) return;
      setError(err.message || 'Failed to load leads');
      setLeads([]);
      setTotal(0);
      setTotalPages(0);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [statusFilter, page]);

  useEffect(() => {
    setCanApprove(isAdminOrOwner());
    load();
  }, [load]);

  async function loadLeadActivities(leadId: string) {
    setActivityLoading(true);
    try {
      const res = await api.get<any>(`/api/leads/${leadId}/activities`);
      setSelectedLead((prev) => (prev?.id === leadId ? { ...prev, activities: res.activities || [] } : prev));
    } catch (err: any) {
      setError(err.message || 'Failed to load lead activities');
    } finally {
      setActivityLoading(false);
    }
  }

  async function suggestResponse(leadId: string, inboundMessage: string) {
    setError('');
    setNotice('');
    if (!inboundMessage.trim()) {
      setError('Type the lead’s inbound message first.');
      return;
    }
    setBusyId('suggest');
    try {
      const res = await api.post<any>(`/api/leads/${leadId}/suggest-response`, {
        inboundMessage: inboundMessage.trim(),
        channel: 'whatsapp',
      });
      setNotice(res.message || 'Response suggested. Owner approval required before sending.');
      setInbound('');
      await loadLeadActivities(leadId);
    } catch (err: any) {
      setError(err.message || 'Failed to suggest response');
    } finally {
      setBusyId(null);
    }
  }

  async function approveSend(activityId: string, leadId: string) {
    setError('');
    setNotice('');
    setBusyId(activityId);
    try {
      const res = await api.post<any>(`/api/leads/${leadId}/activities/${activityId}/approve-send`);
      setNotice(
        res.mock
          ? 'Approved. WhatsApp message simulated in MOCK mode (not delivered to a real phone).'
          : res.whatsappSent
          ? 'Approved and sent via WhatsApp.'
          : `Approved, but WhatsApp send failed: ${res.error || 'unknown error'}`
      );
      await loadLeadActivities(leadId);
    } catch (err: any) {
      setError(err.message || 'Failed to approve and send');
    } finally {
      setBusyId(null);
    }
  }

  async function updateLeadStatus(leadId: string, status: string) {
    setError('');
    setNotice('');
    try {
      await api.patch(`/api/leads/${leadId}`, { status });
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status } : l)));
      setSelectedLead((prev) => (prev?.id === leadId ? { ...prev, status } : prev));
      setNotice(`Lead status updated to ${status.replace(/_/g, ' ')}.`);
      const statsRes = await api.get<any>('/api/leads/stats').catch(() => null);
      if (statsRes) setStats(statsRes);
      await loadLeadActivities(leadId);
    } catch (err: any) {
      setError(err.message || 'Failed to update lead status');
    }
  }

  const totalLeads = stats?.total || 0;
  const conversions = stats?.conversions || 0;
  const conversionRate = totalLeads > 0 ? ((conversions / totalLeads) * 100).toFixed(1) : '0.0';
  const byStatus: any[] = stats?.byStatus || [];
  const countFor = (s: string) => byStatus.find((x) => x.status === s)?._count?.id || 0;

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Lead Management</h1>
            <p className="text-slate-600 mt-1">
              Leads captured from Facebook/Instagram, Meta Lead Ads, website and WhatsApp.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
              stats?.scope === 'all'
                ? 'bg-blue-50 text-blue-800 border-blue-200'
                : 'bg-slate-100 text-slate-700 border-slate-200'
            }`}>
              {stats?.scope === 'all' ? 'Scope: all business leads' : 'Scope: leads assigned to you'}
            </span>
            <button
              onClick={load}
              disabled={loading}
              className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {notice && (
          <div role="status" className="mb-4 p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {/* Stat Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
          {[
            { label: 'Total Leads', value: totalLeads },
            { label: 'New', value: countFor('NEW') },
            { label: 'Contacted', value: countFor('CONTACTED') },
            { label: 'Qualified', value: countFor('QUALIFIED') },
            { label: 'Closed Won', value: countFor('CLOSED_WON') },
            { label: 'Conversion Rate', value: `${conversionRate}%` },
          ].map((c) => (
            <div key={c.label} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{c.label}</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{c.value}</p>
            </div>
          ))}
        </div>

        {/* Filter */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide mr-1">Status</span>
          <button
            onClick={() => {
              setStatusFilter('');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border ${!statusFilter ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}
          >
            All
          </button>
          {STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => {
                setStatusFilter(s);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border ${statusFilter === s ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}
            >
              {s.replace(/_/g, ' ')}
            </button>
          ))}
        </div>

        {/* Lead List */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6">
          <div className="flex justify-between items-end mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Leads</h2>
              <p className="text-xs text-slate-500">Click a lead to view activity and AI-suggested responses.</p>
            </div>
            <span className="text-xs text-slate-500 inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5" /> {total} found
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 font-medium text-slate-500">Lead</th>
                  <th className="px-4 py-3 font-medium text-slate-500">Source</th>
                  <th className="px-4 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-4 py-3 font-medium text-slate-500">Interest</th>
                  <th className="px-4 py-3 font-medium text-slate-500">Assigned</th>
                  <th className="px-4 py-3 font-medium text-slate-500">Last Contacted</th>
                  <th className="px-4 py-3 font-medium text-slate-500 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-slate-500">Loading leads...</td>
                  </tr>
                )}
                {!loading && leads.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                      No leads found{statusFilter ? ' with this status' : ''}.
                    </td>
                  </tr>
                )}
                {!loading && leads.map((lead) => (
                  <tr
                    key={lead.id}
                    className={`hover:bg-slate-50 transition cursor-pointer ${selectedLead?.id === lead.id ? 'bg-blue-50/60' : ''}`}
                    onClick={() => {
                      setSelectedLead(lead);
                      setInbound('');
                      setNotice('');
                      setError('');
                      loadLeadActivities(lead.id);
                    }}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                          <Users className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-slate-900 font-medium">{lead.name}</p>
                          <p className="text-xs text-slate-500">{lead.phone}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{SOURCE_LABEL[lead.source] || lead.source}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${STATUS_COLOR[lead.status] || 'bg-slate-100 text-slate-800 border-slate-200'}`}>
                        {lead.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs max-w-[200px]">{lead.interest || '—'}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{lead.assignedToUser?.fullName || 'Unassigned'}</td>
                    <td className="px-4 py-3 text-slate-600 text-xs">
                      {lead.lastContactedAt ? new Date(lead.lastContactedAt).toLocaleDateString('en-IN') : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ChevronRight className="w-4 h-4 text-slate-400 inline" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            total={total}
            limit={PAGE_SIZE}
            itemLabel="leads"
            onPageChange={setPage}
            disabled={loading}
          />
        </div>

        {/* Lead Detail / Activity Panel */}
        {selectedLead && (
          <div className="mt-6 bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <div className="flex justify-between items-start mb-5 gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Phone className="w-4 h-4" /> {selectedLead.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedLead.phone} · {selectedLead.email || 'No email'} · {SOURCE_LABEL[selectedLead.source] || selectedLead.source}
                </p>
              </div>
              <button onClick={() => setSelectedLead(null)} className="text-slate-400 hover:text-slate-600 px-2" aria-label="Close">✕</button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
              <div>
                <label htmlFor="lead-status" className="block text-xs font-semibold text-slate-500 uppercase mb-2">Status</label>
                <select
                  id="lead-status"
                  value={selectedLead.status}
                  onChange={(e) => updateLeadStatus(selectedLead.id, e.target.value)}
                  className="w-full py-2 px-3 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Interest</p>
                <p className="text-sm text-slate-700">{selectedLead.interest || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Assigned to</p>
                <p className="text-sm text-slate-700">{selectedLead.assignedToUser?.fullName || 'Unassigned'}</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <MessageCircle className="w-4 h-4" /> Suggested responses &amp; activity
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  AI suggestions are never sent automatically. {canApprove ? 'As owner/admin you can approve and send them via WhatsApp.' : 'Only an owner or admin can approve and send a suggested response.'}
                </p>
              </div>

              {/* New suggestion */}
              {canApprove && (
                <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/60">
                  <label htmlFor="lead-inbound" className="block text-xs font-semibold text-slate-600 mb-2">
                    Lead&apos;s inbound message
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="lead-inbound"
                      type="text"
                      value={inbound}
                      onChange={(e) => setInbound(e.target.value)}
                      placeholder="e.g. MargERP ki price kya hai? Demo chahiye."
                      className="flex-1 py-2 px-3 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                    <button
                      onClick={() => suggestResponse(selectedLead.id, inbound)}
                      disabled={busyId === 'suggest'}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg disabled:opacity-50 inline-flex items-center justify-center gap-2"
                    >
                      {busyId === 'suggest' ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
                      Suggest response
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Creates a suggestion for approval and notifies the owner on WhatsApp. Nothing is sent to the lead yet.
                  </p>
                </div>
              )}

              {activityLoading ? (
                <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading activities...
                </div>
              ) : (selectedLead.activities || []).length === 0 ? (
                <p className="text-slate-500 text-sm">No activities yet.</p>
              ) : (
                <div className="space-y-3">
                  {(selectedLead.activities || []).map((activity) => {
                    const isSuggestion = !!activity.requiresApproval && !activity.autoResponded;
                    const isSent = !!activity.autoResponded;
                    return (
                      <div
                        key={activity.id}
                        className={`p-4 rounded-lg border ${
                          isSent
                            ? 'bg-green-50 border-green-200'
                            : isSuggestion
                            ? 'bg-amber-50 border-amber-200'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex justify-between items-start gap-3 mb-1">
                          <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                            {activity.type.replace(/_/g, ' ')}
                            {isSuggestion && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-medium">Needs approval</span>}
                            {isSent && <span className="px-1.5 py-0.5 rounded bg-green-100 text-green-800 text-[10px] font-medium">Approved &amp; sent</span>}
                          </span>
                          <span className="text-[11px] text-slate-500">{new Date(activity.createdAt).toLocaleString('en-IN')}</span>
                        </div>
                        <p className="text-sm text-slate-700 whitespace-pre-wrap mb-2">{activity.message || 'No message'}</p>
                        {isSuggestion && canApprove && (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => approveSend(activity.id, selectedLead.id)}
                              disabled={busyId === activity.id}
                              className="px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-1.5"
                            >
                              {busyId === activity.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                              Approve &amp; Send via WhatsApp
                            </button>
                            <span className="text-[11px] text-amber-800">Sends to {selectedLead.phone}</span>
                          </div>
                        )}
                        {isSuggestion && !canApprove && (
                          <span className="text-[11px] text-amber-800">Waiting for owner/admin approval</span>
                        )}
                        {isSent && activity.approver?.fullName && (
                          <span className="text-[11px] text-green-800">Approved by {activity.approver.fullName}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
