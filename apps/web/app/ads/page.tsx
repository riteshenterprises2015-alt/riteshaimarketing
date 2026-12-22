'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Target,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  IndianRupee,
  Megaphone,
} from 'lucide-react';
import { api } from '@/lib/api';
import { isOwner } from '@/lib/auth';

interface Campaign {
  id: string;
  campaignName: string;
  status: string;
  campaignType?: string | null;
  objective?: string | null;
  budgetAmountCents?: number | null;
  budgetCurrency?: string;
  requiresOwnerApproval?: boolean;
  approvedAt?: string | null;
  createdAt: string;
  creator?: { fullName?: string } | null;
  approver?: { fullName?: string } | null;
}

interface PlatformState {
  configured: boolean;
  note: string;
  campaigns: Campaign[];
}

const STATUS_COLOR: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  APPROVED: 'bg-green-100 text-green-800 border-green-200',
  ACTIVE: 'bg-blue-100 text-blue-800 border-blue-200',
  PAUSED: 'bg-amber-100 text-amber-800 border-amber-200',
  REJECTED: 'bg-red-100 text-red-800 border-red-200',
  COMPLETED: 'bg-green-100 text-green-800 border-green-200',
};

function formatBudget(cents?: number | null, currency?: string) {
  if (!cents) return '—';
  return `₹${(cents / 100).toLocaleString('en-IN')}`;
}

export default function AdsPage() {
  const [google, setGoogle] = useState<PlatformState | null>(null);
  const [meta, setMeta] = useState<PlatformState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [owner, setOwner] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [gCamp, mCamp, gAcc, mAcc] = await Promise.all([
        api.get<{ campaigns: Campaign[] }>('/api/ads/google/campaigns').catch(() => ({ campaigns: [] })),
        api.get<{ campaigns: Campaign[] }>('/api/ads/meta/campaigns').catch(() => ({ campaigns: [] })),
        api.get<any>('/api/ads/google/account').catch((e: any) => ({ configured: false, error: e.message })),
        api.get<any>('/api/ads/meta/account').catch((e: any) => ({ configured: false, error: e.message })),
      ]);
      setGoogle({
        configured: !!gAcc?.configured,
        note: gAcc?.configured ? 'Google Ads account reached through the backend.' : gAcc?.error || 'Google Ads API is not configured on the server.',
        campaigns: gCamp?.campaigns || [],
      });
      setMeta({
        configured: !!mAcc?.configured,
        note: mAcc?.configured ? 'Meta Ads account reached through the backend.' : mAcc?.error || 'Meta Ads API is not configured on the server.',
        campaigns: mCamp?.campaigns || [],
      });
    } catch (err: any) {
      setError(err.message || 'Failed to load ad campaigns');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOwner(isOwner());
    load();
  }, [load]);

  const approve = async (platform: 'google' | 'meta', id: string) => {
    setError('');
    setNotice('');
    setBusyId(id);
    try {
      const res = await api.post<any>(`/api/ads/${platform}/campaigns/${id}/approve`);
      setNotice(res.message || 'Campaign approved. No spend occurred.');
      await load();
    } catch (err: any) {
      setError(err.message || 'Approval failed');
    } finally {
      setBusyId(null);
    }
  };

  const renderCampaigns = (platform: 'google' | 'meta', state: PlatformState | null) => {
    if (!state) return null;
    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mb-6">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-slate-500" /> {platform === 'google' ? 'Google Ads' : 'Meta Ads'} Campaigns
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {state.configured ? state.note : `Not configured: ${state.note}`}
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
            state.configured
              ? 'bg-green-50 text-green-700 border-green-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}>
            {state.configured ? 'API configured' : 'API not configured'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-3 font-medium text-slate-500">Campaign</th>
                <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                <th className="px-5 py-3 font-medium text-slate-500">Budget (draft)</th>
                <th className="px-5 py-3 font-medium text-slate-500">Approval</th>
                <th className="px-5 py-3 font-medium text-slate-500">Created</th>
                <th className="px-5 py-3 font-medium text-slate-500 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {state.campaigns.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500 text-sm">
                    No {platform === 'google' ? 'Google' : 'Meta'} Ads campaigns have been created yet. Drafts created by your team appear here and require owner approval before any spend.
                  </td>
                </tr>
              )}
              {state.campaigns.map((c) => (
                <tr key={c.id} className="align-top hover:bg-slate-50">
                  <td className="px-5 py-4">
                    <p className="font-medium text-slate-900">{c.campaignName}</p>
                    <p className="text-xs text-slate-500">{c.campaignType || c.objective || '—'}</p>
                  </td>
                  <td className="px-5 py-4">
                    <span className={`px-2 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${STATUS_COLOR[c.status] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-slate-700 text-xs whitespace-nowrap">
                    {formatBudget(c.budgetAmountCents, c.budgetCurrency)}
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-600">
                    {c.approvedAt ? (
                      <span className="text-green-700">
                        Approved{c.approver?.fullName ? ` by ${c.approver.fullName}` : ''}
                      </span>
                    ) : c.status === 'APPROVED' ? (
                      'Approved'
                    ) : (
                      'Owner approval pending'
                    )}
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-500">
                    {new Date(c.createdAt).toLocaleDateString('en-IN')}
                    {c.creator?.fullName ? ` · ${c.creator.fullName}` : ''}
                  </td>
                  <td className="px-5 py-4 text-right">
                    {owner && !c.approvedAt && c.status === 'DRAFT' && (
                      <button
                        onClick={() => approve(platform, c.id)}
                        disabled={busyId === c.id}
                        className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-md disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {busyId === c.id ? 'Approving...' : 'Approve draft'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Target className="w-6 h-6 text-slate-700" /> Ads Control
            </h1>
            <p className="text-slate-600 mt-1">
              Review Google Ads &amp; Meta Ads drafts. No budget is spent and no campaign is enabled without explicit owner approval.
            </p>
          </div>
          <button
            onClick={load}
            className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>

        <div className="mb-5 p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-sm flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">No-spend guarantee</p>
            <p className="text-xs mt-0.5">
              Campaign drafts are stored in the database only. Approving a draft records the owner&apos;s sign-off in the audit log and still does not launch spend. Actual ad launching requires configured Google Ads / Meta Ads APIs and credentials.
            </p>
          </div>
        </div>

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

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
            Loading campaigns...
          </div>
        ) : (
          <>
            {renderCampaigns('google', google)}
            {renderCampaigns('meta', meta)}
          </>
        )}

        <div className="bg-white rounded-xl border border-slate-200 p-5 text-sm text-slate-600">
          <p className="font-semibold text-slate-900 flex items-center gap-2 mb-1">
            <IndianRupee className="w-4 h-4" /> Where do leads from ads go?
          </p>
          <p>
            Inbound leads from Meta Lead Ads, Facebook/Instagram comments and WhatsApp are captured in{' '}
            <Link href="/leads" className="text-blue-600 hover:underline font-medium">Leads</Link>. AI-suggested responses are never sent automatically — the owner approves them first.
          </p>
        </div>
      </div>
    </div>
  );
}
