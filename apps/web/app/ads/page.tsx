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
  Link2,
  ExternalLink,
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

interface GoogleAdsConnection {
  configured: boolean;
  connected: boolean;
  source: 'database' | 'environment' | 'none';
  oauthClientConfigured: boolean;
  developerTokenSaved: boolean;
  refreshTokenSaved: boolean;
  clientId: string | null;
  loginCustomerId: string | null;
  customerId: string | null;
  redirectUri: string;
  updatedAt: string | null;
  error: string | null;
  message?: string;
}

const GOOGLE_OAUTH_ERRORS: Record<string, string> = {
  oauth_access_denied: 'Google authorization was cancelled or denied. Click Connect Google Ads and approve access to continue.',
  no_code: 'Google did not return an authorization code. Please try Connect Google Ads again.',
  missing_state: 'The Google sign-in response was missing its security state. Please try again.',
  invalid_state: 'The Google sign-in link expired or was invalid. Please click Connect Google Ads again.',
  invalid_user: 'Your user account is not active, so Google Ads could not be connected.',
  exchange_failed: 'Google Ads connection failed while exchanging the authorization code.',
};

function googleOAuthErrorMessage(code: string, detail?: string | null): string {
  if (code === 'oauth_redirect_uri_mismatch') {
    return (
      'Google Ads connection failed because the redirect URI is not whitelisted in Google Cloud Console. ' +
      'Open Social → Setup & Keys → Google OAuth Setup to copy the exact Google Ads redirect URI, add it under ' +
      'APIs & Services → Credentials → your "Web application" OAuth client → Authorized redirect URIs, save, then click Connect Google Ads again.' +
      (detail ? ` (Google says: ${detail})` : '')
    );
  }
  const base =
    GOOGLE_OAUTH_ERRORS[code] ||
    `Google Ads connection failed (${code.replace(/^oauth_/, '').replace(/_/g, ' ')}).`;
  return detail ? `${base} Details: ${detail}` : base;
}

export default function AdsPage() {
  const [google, setGoogle] = useState<PlatformState | null>(null);
  const [meta, setMeta] = useState<PlatformState | null>(null);
  const [googleConnection, setGoogleConnection] = useState<GoogleAdsConnection | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [owner, setOwner] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [gCamp, mCamp, gAcc, mAcc, gConn] = await Promise.all([
        api.get<{ campaigns: Campaign[] }>('/api/ads/google/campaigns').catch(() => ({ campaigns: [] })),
        api.get<{ campaigns: Campaign[] }>('/api/ads/meta/campaigns').catch(() => ({ campaigns: [] })),
        api.get<any>('/api/ads/google/account').catch((e: any) => ({ configured: false, error: e.message })),
        api.get<any>('/api/ads/meta/account').catch((e: any) => ({ configured: false, error: e.message })),
        api.get<GoogleAdsConnection>('/api/ads/google/connection').catch(() => null),
      ]);
      setGoogleConnection(gConn);
      setGoogle({
        configured: !!gAcc?.configured,
        note: gAcc?.configured
          ? 'Google Ads account is connected and responding.'
          : gAcc?.error || 'Google Ads is not connected yet. Configure it in Social → Setup & Keys.',
        campaigns: gCamp?.campaigns || [],
      });
      setMeta({
        configured: !!mAcc?.configured,
        note: mAcc?.configured
          ? 'Meta Ads account is connected and responding.'
          : mAcc?.error || 'Meta Ads is not connected yet. Configure it in Social → Setup & Keys.',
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
    // Handle the Google Ads OAuth callback redirect flags (?google=connected / ?google_error=...).
    try {
      const params = new URLSearchParams(window.location.search);
      const connected = params.get('google');
      const errCode = params.get('google_error');
      const detail = params.get('detail');
      if (connected === 'connected') {
        setNotice(
          'Google Ads connected. Read-only account checks are active; campaign changes still need your explicit approval and no spend is launched automatically.'
        );
      } else if (errCode) {
        setError(googleOAuthErrorMessage(errCode, detail));
      }
      if (connected || errCode) {
        params.delete('google');
        params.delete('google_error');
        params.delete('detail');
        const qs = params.toString();
        window.history.replaceState({}, '', `/ads${qs ? `?${qs}` : ''}`);
      }
    } catch {
      /* ignore malformed query strings */
    }
  }, [load]);

  const connectGoogleAds = async () => {
    setConnecting(true);
    setError('');
    setNotice('');
    try {
      const res = await api.get<{ authUrl?: string }>('/api/ads/google/oauth/start');
      if (!res?.authUrl) throw new Error('Google Ads authorization URL was not returned.');
      window.location.href = res.authUrl;
    } catch (err: any) {
      setError(err.message || 'Could not start Google Ads connection');
      setConnecting(false);
    }
  };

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

        {googleConnection && (
          <div id="google-ads-connection" className="mb-5 bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-blue-600" /> Google Ads Connection
                </h2>
                <p className="text-sm text-slate-600 mt-1 max-w-3xl">
                  {googleConnection.message ||
                    (googleConnection.configured
                      ? 'Google Ads is connected. Read-only account checks are active; no campaign is changed or spend launched without owner approval.'
                      : 'Google Ads is not connected yet. The owner can connect it from Social → Google Ads (Setup & Keys → Google Ads).')}
                </p>
                {googleConnection.error && (
                  <p className="text-xs text-red-700 mt-1.5">{googleConnection.error}</p>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
                    googleConnection.configured
                      ? 'bg-green-50 text-green-700 border-green-200'
                      : googleConnection.connected || googleConnection.updatedAt
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {googleConnection.configured
                    ? 'Connected'
                    : googleConnection.updatedAt
                      ? 'Setup incomplete'
                      : 'Not configured'}
                </span>
                {owner ? (
                  <>
                    <button
                      id="google-ads-connect-btn"
                      type="button"
                      onClick={connectGoogleAds}
                      disabled={connecting || !googleConnection.oauthClientConfigured}
                      title={
                        googleConnection.oauthClientConfigured
                          ? 'Authorize Google Ads with your Google account'
                          : 'Save Google OAuth Client ID & Client Secret in Social → Setup & Keys → Google OAuth Setup first'
                      }
                      className="px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {connecting ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Link2 className="w-4 h-4" />
                      )}
                      {connecting
                        ? 'Opening Google...'
                        : googleConnection.connected
                          ? 'Reconnect Google Ads'
                          : 'Connect Google Ads'}
                    </button>
                    <Link
                      href="/social#google-ads-card"
                      className="px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                    >
                      Social setup <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </>
                ) : (
                  <Link
                    href="/social#google-ads-card"
                    className="px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                  >
                    View setup steps <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </div>
            {!googleConnection.configured && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mt-3">
                {!googleConnection.oauthClientConfigured
                  ? 'Next: owner saves Google OAuth Client ID & Client Secret in Social → Setup & Keys → Google OAuth Setup (the same client works for YouTube and Google Ads).'
                  : !googleConnection.connected
                    ? 'Next: save your 10-digit Google Ads Customer ID in Social → Setup & Keys → Google Ads, then click Connect Google Ads here.'
                    : 'Almost done: save your 10-digit Google Ads Customer ID in Social → Setup & Keys → Google Ads.'}
              </p>
            )}
          </div>
        )}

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
