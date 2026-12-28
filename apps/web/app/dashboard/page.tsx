'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  BarChart3,
  Mail,
  Film,
  MessageCircle,
  Clock,
  Users,
  Share2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Play,
  Image as ImageIcon,
  Link as LinkIcon,
  Smartphone,
} from 'lucide-react';
import { api } from '@/lib/api';
import { getUser, isOwner } from '@/lib/auth';

type Platform = 'youtube' | 'facebook' | 'instagram' | 'linkedin';

const PLATFORMS: Array<{ key: Platform; label: string; icon: any; color: string; hint: string }> = [
  { key: 'facebook', label: 'Facebook Page', icon: Smartphone, color: 'bg-blue-50 text-blue-700 border-blue-200', hint: 'Pages publishing & lead ads' },
  { key: 'instagram', label: 'Instagram', icon: ImageIcon, color: 'bg-purple-50 text-purple-700 border-purple-200', hint: 'Reels, images & captions' },
  { key: 'youtube', label: 'YouTube', icon: Play, color: 'bg-red-50 text-red-700 border-red-200', hint: 'Shorts & long videos' },
  { key: 'linkedin', label: 'LinkedIn', icon: LinkIcon, color: 'bg-sky-50 text-sky-700 border-sky-200', hint: 'B2B distributor posts' },
];

interface SocialAccount {
  id: string;
  platform: string;
  accountName: string;
  accountId: string;
  isActive: boolean;
  isVerified?: boolean | null;
  lastSyncAt?: string | null;
}

const STATUS_STYLES: Record<string, { label: string; color: string }> = {
  DRAFT: { label: 'Draft', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  PENDING_APPROVAL: { label: 'Pending Approval', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Approved', color: 'bg-green-100 text-green-800 border-green-200' },
  REJECTED: { label: 'Rejected', color: 'bg-red-100 text-red-800 border-red-200' },
  MODIFICATION_REQUESTED: { label: 'Modification Requested', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  PUBLISHED: { label: 'Published', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  FAILED: { label: 'Failed', color: 'bg-red-100 text-red-800 border-red-200' },
  ARCHIVED: { label: 'Archived', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export default function DashboardPage() {
  const [userName, setUserName] = useState('');
  const [owner, setOwner] = useState(false);
  const [stats, setStats] = useState<Array<{ title: string; value: number | string; color: string; loading: boolean }>>([
    { title: 'Pending Approvals', value: '--', color: 'border-amber-500 text-amber-600 bg-amber-50', loading: true },
    { title: 'Published', value: '--', color: 'border-blue-500 text-blue-600 bg-blue-50', loading: true },
    { title: 'Drafts', value: '--', color: 'border-slate-500 text-slate-600 bg-slate-50', loading: true },
    { title: 'Total Content', value: '--', color: 'border-purple-500 text-purple-600 bg-purple-50', loading: true },
  ]);
  const [recent, setRecent] = useState<Array<{ id: string; title: string; platform: string; status: string; type: string }>>([]);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [configured, setConfigured] = useState<Record<Platform, boolean> | null>(null);
  const [socialLoading, setSocialLoading] = useState(true);
  const [connecting, setConnecting] = useState<Platform | null>(null);
  const [socialError, setSocialError] = useState('');
  const [error, setError] = useState('');
  const [clock, setClock] = useState('');
  const [leadCount, setLeadCount] = useState<number | null>(null);
  const [waStatus, setWaStatus] = useState<{
    manual: boolean;
    mock: boolean;
    configured: boolean;
    error?: string | null;
  } | null>(null);

  useEffect(() => {
    const u = getUser();
    if (u) setUserName(`${u.fullName} (${String(u.role).toUpperCase()})`);
    setOwner(isOwner());
    const tick = () => setClock(new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }));
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;

    async function loadSocial() {
      try {
        const data = await api.get<{ accounts: SocialAccount[]; configured: Record<Platform, boolean> }>('/api/social/accounts');
        if (!mounted) return;
        setAccounts(data.accounts || []);
        setConfigured(data.configured || null);
      } catch (err: any) {
        if (mounted) setSocialError(err.message || 'Failed to load social accounts');
      } finally {
        if (mounted) setSocialLoading(false);
      }
    }

    async function loadDashboard() {
      try {
        const [statsRes, recentRes, leadsRes, waRes] = await Promise.all([
          api.get<Array<{ title: string; value: number }>>('/api/content/dashboard-stats'),
          api.get<Array<any>>('/api/content/recent?limit=5'),
          api.get<any>('/api/leads/stats').catch(() => null),
          api
            .get<{
              manual?: boolean;
              approvalMode?: string;
              mock?: boolean;
              configured?: boolean;
              error?: string | null;
            }>('/api/whatsapp/status')
            .catch(() => null),
        ]);

        if (!mounted) return;
        setWaStatus(
          waRes
            ? {
                manual: waRes.manual === true || waRes.approvalMode === 'manual',
                mock: waRes.mock === true,
                configured: waRes.configured === true,
                error: waRes.error || null,
              }
            : null
        );
        const statMap: Record<string, number> = {};
        (statsRes || []).forEach((s) => { statMap[s.title] = s.value; });
        setStats([
          { title: 'Pending Approvals', value: statMap['Pending Approvals'] ?? 0, color: 'border-amber-500 text-amber-600 bg-amber-50', loading: false },
          { title: 'Published', value: statMap['Published'] ?? 0, color: 'border-blue-500 text-blue-600 bg-blue-50', loading: false },
          { title: 'Drafts', value: statMap['Drafts'] ?? 0, color: 'border-slate-500 text-slate-600 bg-slate-50', loading: false },
          { title: 'Total Content', value: statMap['Total Content'] ?? 0, color: 'border-purple-500 text-purple-600 bg-purple-50', loading: false },
        ]);
        setRecent(
          (recentRes || []).map((r: any) => ({
            id: r.id,
            title: r.title,
            platform: Array.isArray(r.targetPlatforms) && r.targetPlatforms.length ? r.targetPlatforms.join(', ') : '—',
            status: String(r.status || 'DRAFT').toUpperCase(),
            type: String(r.format || 'content').replace(/_/g, ' '),
          }))
        );
        if (leadsRes && typeof leadsRes.total === 'number') setLeadCount(leadsRes.total);
      } catch (err: any) {
        if (mounted) setError(err.message || 'Failed to load dashboard data');
      }
    }

    loadDashboard();
    loadSocial();
    return () => { mounted = false; };
  }, []);

  const handleConnect = async (platform: Platform) => {
    setSocialError('');
    setConnecting(platform);
    try {
      const res = await api.get<{ authUrl: string }>(`/api/social/oauth/${platform}`);
      if (res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        setSocialError(`No OAuth URL returned for ${platform}`);
        setConnecting(null);
      }
    } catch (err: any) {
      setSocialError(err.message || `Could not start ${platform} connection`);
      setConnecting(null);
    }
  };

  const accountsFor = (p: Platform) => accounts.filter((a) => a.platform === p && a.isActive);
  const connectedCount = PLATFORMS.filter((p) => accountsFor(p.key).length > 0).length;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20 gap-4">
            <div className="flex items-center gap-6 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900">Marketing Dashboard</h1>
              <div className="hidden md:flex items-center gap-5 text-sm text-slate-500">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  {clock}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-green-500" />
                  Live data
                </span>
              </div>
            </div>
            {userName && <span className="text-sm text-slate-500 hidden sm:inline">{userName}</span>}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {error && (
          <div className="mb-6 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}

        {/* WhatsApp approval delivery fallback banner (manual mode / auto not live) */}
        {waStatus && waStatus.manual && (
          <div
            id="dashboard-wa-manual-banner"
            className="mb-6 p-4 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-sm flex items-start gap-3 flex-wrap"
          >
            <MessageCircle className="w-5 h-5 mt-0.5 shrink-0 text-blue-700" />
            <div className="flex-1 min-w-[240px]">
              <p className="font-semibold">Manual WhatsApp approval mode active hai</p>
              <p className="text-xs text-blue-800 mt-0.5">
                App koi automatic WhatsApp message nahi bhejta. Content item kholkar{' '}
                <strong>Open WhatsApp / Copy message</strong> se approval request apne WhatsApp se bhejein, phir Approvals
                page par Approve / Reject karein. Approved scheduled posts due time par auto-publish hote hain.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/approvals"
                className="px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium"
              >
                Open Approvals
              </Link>
              <Link
                href="/social#whatsapp"
                className="px-3 py-1.5 rounded-md border border-blue-300 bg-white hover:bg-blue-50 text-blue-800 text-xs font-medium"
              >
                WhatsApp setup
              </Link>
            </div>
          </div>
        )}
        {waStatus && !waStatus.manual && (waStatus.mock || !waStatus.configured) && (
          <div
            id="dashboard-wa-blocked-banner"
            className="mb-6 p-4 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-sm flex items-start gap-3 flex-wrap"
          >
            <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
            <div className="flex-1 min-w-[240px]">
              <p className="font-semibold">Automatic WhatsApp delivery live nahi hai</p>
              <p className="text-xs text-amber-800 mt-0.5">
                {waStatus.error ||
                  'Twilio/Meta credentials complete nahi hain, isliye approval requests real phone par nahi jayengi. Owner Social → Setup & Keys me credentials save karein, ya Manual WhatsApp mode choose karein — manual mode me aap khud apne WhatsApp se message bhejte hain.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/social#whatsapp"
                className="px-3 py-1.5 rounded-md bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium"
              >
                Open WhatsApp setup
              </Link>
            </div>
          </div>
        )}

        {/* Stat Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-5 mb-8">
          {stats.map((stat) => (
            <div key={stat.title} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-500">{stat.title}</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">
                    {stat.loading ? <span className="animate-pulse">--</span> : stat.value}
                  </p>
                </div>
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center border ${stat.color}`}>
                  {stat.title === 'Pending Approvals' ? <Clock className="w-5 h-5" /> : stat.title === 'Published' ? <LayoutDashboard className="w-5 h-5" /> : stat.title === 'Drafts' ? <Mail className="w-5 h-5" /> : <BarChart3 className="w-5 h-5" />}
                </div>
              </div>
            </div>
          ))}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">Leads</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{leadCount === null ? '--' : leadCount}</p>
              </div>
              <div className="w-10 h-10 rounded-lg flex items-center justify-center border border-emerald-500 text-emerald-600 bg-emerald-50">
                <Users className="w-5 h-5" />
              </div>
            </div>
          </div>
        </div>

        {/* Social Media Connect */}
        <section className="mb-8">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <div className="flex items-start justify-between gap-4 mb-5 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Share2 className="w-5 h-5 text-blue-600" />
                  Social Media Connect
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  {socialLoading
                    ? 'Checking your connected accounts...'
                    : `${connectedCount} of ${PLATFORMS.length} platforms connected for your account. Each user's accounts are private to them.`}
                </p>
              </div>
              <Link href="/social" className="text-sm font-medium text-blue-600 hover:text-blue-800 flex items-center gap-1">
                Manage &amp; publish <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            {socialError && (
              <div className="mb-4 p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{socialError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {PLATFORMS.map((p) => {
                const list = accountsFor(p.key);
                const isConfigured = configured ? configured[p.key] : false;
                const connected = list.length > 0;
                const Icon = p.icon;
                const isSoon = p.key === 'linkedin' && !connected;
                if (isSoon) {
                  return (
                    <div key={p.key} className="rounded-xl border border-slate-200 p-4 flex flex-col">
                      <div className="flex items-center justify-between mb-3">
                        <div className={`w-10 h-10 rounded-lg border flex items-center justify-center ${p.color}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                          Coming Soon
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900 text-sm">{p.label}</div>
                      <div className="text-xs text-slate-500 mt-0.5 mb-3">{p.hint}</div>
                      <div className="mt-auto">
                        <div className="text-[11px] leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
                          LinkedIn connection abhi Coming Soon hai. Facebook, Instagram aur YouTube pe publishing pe koi
                          asar nahi.
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={p.key} className="rounded-xl border border-slate-200 p-4 flex flex-col">
                    <div className="flex items-center justify-between mb-3">
                      <div className={`w-10 h-10 rounded-lg border flex items-center justify-center ${p.color}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      {socialLoading ? (
                        <span className="text-xs text-slate-400">Checking...</span>
                      ) : connected ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-200">
                          <CheckCircle2 className="w-3 h-3" /> Connected
                        </span>
                      ) : isConfigured ? (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                          Not connected
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 border border-amber-200">
                          Not configured
                        </span>
                      )}
                    </div>
                    <div className="font-semibold text-slate-900 text-sm">{p.label}</div>
                    <div className="text-xs text-slate-500 mt-0.5 mb-3">{p.hint}</div>

                    <div className="mt-auto">
                      {socialLoading ? (
                        <div className="h-9 rounded-md bg-slate-100 animate-pulse" />
                      ) : connected ? (
                        <div className="space-y-2">
                          {list.map((a) => (
                            <div key={a.id} className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5">
                              <div className="font-medium text-slate-800 truncate">{a.accountName}</div>
                              <div className="text-[11px] text-slate-500">
                                {a.isVerified ? 'Verified' : 'Connected'} · ID {a.accountId || '—'}
                              </div>
                            </div>
                          ))}
                          <button
                            onClick={() => handleConnect(p.key)}
                            disabled={connecting === p.key || !isConfigured}
                            className="w-full py-2 px-3 rounded-md text-xs font-medium border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 flex items-center justify-center gap-1.5"
                          >
                            {connecting === p.key ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                            Reconnect
                          </button>
                        </div>
                      ) : isConfigured ? (
                        <button
                          onClick={() => handleConnect(p.key)}
                          disabled={connecting === p.key}
                          className="w-full py-2 px-3 rounded-md text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-1.5"
                        >
                          {connecting === p.key ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LinkIcon className="w-3.5 h-3.5" />}
                          {connecting === p.key ? 'Opening...' : `Connect ${p.label.split(' ')[0]}`}
                        </button>
                      ) : (
                        <div className="text-[11px] leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
                          {owner ? (
                            <>
                              {p.label} abhi connect nahi hai.{' '}
                              <Link href="/social?tab=setup#setup-keys" className="font-medium underline">
                                Social → Setup &amp; Keys
                              </Link>{' '}
                              me credentials save karke connect karein.
                            </>
                          ) : (
                            <>{p.label} abhi connect nahi hai. Apne owner/admin se connect karne ko kahein.</>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Quick Actions & Recent Content */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-4">
            <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <Mail className="w-4 h-4" />
                Quick Actions
              </h2>
              <div className="space-y-2">
                <Link href="/content/items/create" className="w-full py-2.5 px-4 border border-slate-200 rounded-lg text-left text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 transition flex items-center gap-2">
                  <Film className="w-4 h-4" /> Naya content likho
                </Link>
                <Link href="/content/generate" className="w-full py-2.5 px-4 border border-slate-200 rounded-lg text-left text-sm font-medium text-slate-500 bg-white hover:bg-slate-50 transition flex items-center gap-2">
                  <Film className="w-4 h-4" /> AI Generator
                  <span className="ml-auto px-1.5 py-0 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-semibold uppercase">
                    Coming Soon
                  </span>
                </Link>
                <Link href="/content/items" className="w-full py-2.5 px-4 border border-slate-200 rounded-lg text-left text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 transition flex items-center gap-2">
                  <LayoutDashboard className="w-4 h-4" /> Content library (FMCG &amp; Medical)
                </Link>
                <Link href="/leads" className="w-full py-2.5 px-4 border border-slate-200 rounded-lg text-left text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 transition flex items-center gap-2">
                  <Users className="w-4 h-4" /> Leads
                </Link>
                <Link href="/approvals" className="w-full py-2.5 px-4 border border-slate-200 rounded-lg text-left text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 transition flex items-center gap-2">
                  <MessageCircle className="w-4 h-4" /> WhatsApp approvals
                </Link>
              </div>
            </section>
          </div>

          <div className="lg:col-span-2">
            <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <LayoutDashboard className="w-4 h-4" />
                Recent Content
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-3 font-medium text-slate-500">Title</th>
                      <th className="px-4 py-3 font-medium text-slate-500">Platforms</th>
                      <th className="px-4 py-3 font-medium text-slate-500">Type</th>
                      <th className="px-4 py-3 font-medium text-slate-500">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {recent.map((item) => {
                      const st = STATUS_STYLES[item.status] || { label: item.status.replace(/_/g, ' '), color: 'bg-slate-100 text-slate-700 border-slate-200' };
                      return (
                        <tr key={item.id} className="hover:bg-slate-50 transition">
                          <td className="px-4 py-3">
                            <Link href={`/content/items/${item.id}`} className="text-slate-900 hover:text-blue-600 font-medium">
                              {item.title}
                            </Link>
                          </td>
                          <td className="px-4 py-3 text-slate-600 capitalize">{item.platform}</td>
                          <td className="px-4 py-3 text-slate-600 capitalize">{item.type}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${st.color}`}>{st.label}</span>
                          </td>
                        </tr>
                      );
                    })}
                    {recent.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-6 py-8 text-center text-slate-500">
                          No content yet. Seed the FMCG/Medical library or generate your first content.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
