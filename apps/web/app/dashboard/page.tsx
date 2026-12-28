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
  ArrowRight,
  Image as ImageIcon,
  Link as LinkIcon,
  Smartphone,
  FileText,
  Sparkles,
} from 'lucide-react';
import { api } from '@/lib/api';
import { getUser, isOwner } from '@/lib/auth';

type Platform = 'facebook' | 'instagram';

const PLATFORMS: Array<{
  key: Platform;
  label: string;
  icon: any;
  tile: string;
  button: string;
  hint: string;
}> = [
  {
    key: 'facebook',
    label: 'Facebook Page',
    icon: Smartphone,
    tile: 'border-blue-200 bg-blue-50 text-[#1877F2]',
    button: 'bg-[#1877F2] hover:bg-[#0f66d6]',
    hint: 'Page posts, images & videos',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    icon: ImageIcon,
    tile: 'border-pink-200 bg-gradient-to-br from-amber-50 via-pink-50 to-purple-50 text-pink-600',
    button: 'bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:brightness-110',
    hint: 'Reels, images & captions',
  },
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
  APPROVED: { label: 'Approved', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  REJECTED: { label: 'Rejected', color: 'bg-red-100 text-red-800 border-red-200' },
  MODIFICATION_REQUESTED: { label: 'Modification Requested', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  PUBLISHED: { label: 'Published', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  FAILED: { label: 'Failed', color: 'bg-red-100 text-red-800 border-red-200' },
  ARCHIVED: { label: 'Archived', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

type StatCard = {
  title: string;
  value: number | string;
  loading: boolean;
  icon: any;
  tile: string;
};

const INITIAL_STATS: StatCard[] = [
  { title: 'Pending Approvals', value: '--', loading: true, icon: Clock, tile: 'border-amber-200 bg-amber-50 text-amber-600' },
  { title: 'Published', value: '--', loading: true, icon: CheckCircle2, tile: 'border-blue-200 bg-blue-50 text-blue-600' },
  { title: 'Drafts', value: '--', loading: true, icon: FileText, tile: 'border-slate-200 bg-slate-50 text-slate-600' },
  { title: 'Total Content', value: '--', loading: true, icon: BarChart3, tile: 'border-violet-200 bg-violet-50 text-violet-600' },
];

export default function DashboardPage() {
  const [userName, setUserName] = useState('');
  const [owner, setOwner] = useState(false);
  const [stats, setStats] = useState<StatCard[]>(INITIAL_STATS);
  const [recent, setRecent] = useState<Array<{ id: string; title: string; platform: string; status: string; type: string }>>([]);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [configured, setConfigured] = useState<Partial<Record<Platform, boolean>> | null>(null);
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
          { title: 'Pending Approvals', value: statMap['Pending Approvals'] ?? 0, loading: false, icon: Clock, tile: 'border-amber-200 bg-amber-50 text-amber-600' },
          { title: 'Published', value: statMap['Published'] ?? 0, loading: false, icon: CheckCircle2, tile: 'border-blue-200 bg-blue-50 text-blue-600' },
          { title: 'Drafts', value: statMap['Drafts'] ?? 0, loading: false, icon: FileText, tile: 'border-slate-200 bg-slate-50 text-slate-600' },
          { title: 'Total Content', value: statMap['Total Content'] ?? 0, loading: false, icon: BarChart3, tile: 'border-violet-200 bg-violet-50 text-violet-600' },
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
    <div className="app-page">
      <div className="container-app">
        {/* Header */}
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Overview</span>
            <h1 className="page-title mt-1">Marketing Dashboard</h1>
            <p className="page-subtitle">
              {userName ? `Welcome back, ${userName}` : 'Aapke content, approvals aur publishing ka ek overview.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 shadow-sm">
              <Clock className="h-3.5 w-3.5 text-slate-400" /> {clock}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Live data
            </span>
          </div>
        </div>

        {error && (
          <div className="alert-error mb-5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {/* WhatsApp manual mode banners */}
        {waStatus && waStatus.manual && (
          <div
            id="dashboard-wa-manual-banner"
            className="mb-6 flex flex-wrap items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-950"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div className="min-w-[240px] flex-1">
              <p className="font-bold">Manual WhatsApp approval mode active hai</p>
              <p className="mt-0.5 text-xs leading-relaxed text-brand-900/80">
                App koi automatic WhatsApp message nahi bhejta. Content item kholkar{' '}
                <strong>Open WhatsApp / Copy message</strong> se approval request apne WhatsApp se bhejein, phir Approvals
                page par Approve / Reject karein. Approved scheduled posts due time par auto-publish hote hain.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/approvals" className="btn-primary btn-sm">
                Open Approvals
              </Link>
              <Link href="/help#approvals" className="btn-secondary btn-sm">
                How it works
              </Link>
            </div>
          </div>
        )}
        {waStatus && !waStatus.manual && (waStatus.mock || !waStatus.configured) && (
          <div
            id="dashboard-wa-blocked-banner"
            className="alert-warning mb-6 flex-wrap"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-[240px] flex-1">
              <p className="font-semibold">Automatic WhatsApp delivery abhi live nahi hai</p>
              <p className="mt-0.5 text-xs">
                {waStatus.error ||
                  'Approval requests automatically phone par nahi jayengi. Manual mode me aap khud apne WhatsApp se message bhejte hain.'}
              </p>
            </div>
            <Link href="/coming-soon#whatsapp-connection" className="btn-primary btn-sm">
              Coming Soon details
            </Link>
          </div>
        )}

        {/* Stat Cards */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.title} className="card p-5 transition hover:shadow-card-hover">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{stat.title}</p>
                    <p className="mt-1.5 font-display text-2xl font-extrabold text-slate-900">
                      {stat.loading ? <span className="animate-pulse text-slate-300">--</span> : stat.value}
                    </p>
                  </div>
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${stat.tile}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </div>
              </div>
            );
          })}
          <div className="card p-5 transition hover:shadow-card-hover">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Leads</p>
                <p className="mt-1.5 font-display text-2xl font-extrabold text-slate-900">
                  {leadCount === null ? <span className="animate-pulse text-slate-300">--</span> : leadCount}
                </p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600">
                <Users className="h-5 w-5" />
              </div>
            </div>
          </div>
        </div>

        {/* Social Media Connect */}
        <section className="mb-8">
          <div className="card p-5 sm:p-6">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="icon-tile">
                  <Share2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="section-title">Social Media Connect</h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {socialLoading
                      ? 'Checking your connected accounts...'
                      : `${connectedCount} of ${PLATFORMS.length} platforms connected for your account. Each user's accounts are private to them.`}
                  </p>
                </div>
              </div>
              <Link href="/social" className="btn-secondary btn-sm">
                Manage &amp; publish <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {socialError && (
              <div className="alert-warning mb-4">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{socialError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {PLATFORMS.map((p) => {
                const list = accountsFor(p.key);
                const isConfigured = configured ? Boolean(configured[p.key]) : false;
                const connected = list.length > 0;
                const Icon = p.icon;
                return (
                  <div key={p.key} className="card card-hover flex flex-col p-4 sm:p-5">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className={`flex h-11 w-11 items-center justify-center rounded-xl border ${p.tile}`}>
                        <Icon className="h-5 w-5" />
                      </div>
                      {socialLoading ? (
                        <span className="text-xs text-slate-400">Checking...</span>
                      ) : connected ? (
                        <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Connected
                        </span>
                      ) : isConfigured ? (
                        <span className="badge border-slate-200 bg-slate-50 text-slate-600">Not connected</span>
                      ) : (
                        <span className="badge border-amber-200 bg-amber-50 text-amber-800">Not configured</span>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900">{p.label}</div>
                    <div className="mb-3 mt-0.5 text-xs text-slate-500">{p.hint}</div>

                    <div className="mt-auto">
                      {socialLoading ? (
                        <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                      ) : connected ? (
                        <div className="space-y-2">
                          {list.map((a) => (
                            <div key={a.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                              <div className="truncate font-semibold text-slate-800">{a.accountName}</div>
                              <div className="text-[11px] text-slate-500">
                                {a.isVerified ? 'Verified' : 'Connected'} · ID {a.accountId || '—'}
                              </div>
                            </div>
                          ))}
                          <button
                            onClick={() => handleConnect(p.key)}
                            disabled={connecting === p.key || !isConfigured}
                            className="btn-secondary btn-sm w-full"
                          >
                            {connecting === p.key ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                            Reconnect
                          </button>
                        </div>
                      ) : isConfigured ? (
                        <button
                          onClick={() => handleConnect(p.key)}
                          disabled={connecting === p.key}
                          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition disabled:opacity-50 ${p.button}`}
                        >
                          {connecting === p.key ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <LinkIcon className="h-3.5 w-3.5" />}
                          {connecting === p.key ? 'Opening...' : `Connect ${p.label.split(' ')[0]}`}
                        </button>
                      ) : (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                          {owner ? (
                            <>
                              {p.label} abhi connect nahi hai.{' '}
                              <Link href="/social?tab=setup#setup-keys" className="font-semibold underline">
                                Social → Setup &amp; Keys
                              </Link>{' '}
                              me Meta App credentials save karke connect karein.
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
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-1">
            <section className="card p-5 sm:p-6">
              <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Sparkles className="h-4 w-4 text-brand-600" /> Quick Actions
              </h2>
              <div className="space-y-2">
                <Link
                  href="/content/items/create"
                  className="flex w-full items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-left text-sm font-semibold text-brand-800 transition hover:border-brand-300 hover:bg-brand-100"
                >
                  <Film className="h-4 w-4" /> Naya content likho
                </Link>
                <Link
                  href="/content/items"
                  className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <LayoutDashboard className="h-4 w-4" /> Content library
                </Link>
                <Link
                  href="/leads"
                  className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <Users className="h-4 w-4" /> Leads
                </Link>
                <Link
                  href="/approvals"
                  className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp approvals
                </Link>
                <Link
                  href="/content"
                  className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <Mail className="h-4 w-4" /> Content hub
                </Link>
              </div>
            </section>
          </div>

          <div className="lg:col-span-2">
            <section className="card overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 sm:px-6">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <LayoutDashboard className="h-4 w-4 text-brand-600" /> Recent Content
                </h2>
                <Link href="/content/items" className="text-xs font-semibold text-brand-600 hover:underline">
                  View all
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/80">
                    <tr>
                      <th className="th">Title</th>
                      <th className="th">Platforms</th>
                      <th className="th">Type</th>
                      <th className="th">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recent.map((item) => {
                      const st = STATUS_STYLES[item.status] || {
                        label: item.status.replace(/_/g, ' '),
                        color: 'bg-slate-100 text-slate-700 border-slate-200',
                      };
                      return (
                        <tr key={item.id} className="transition hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <Link href={`/content/items/${item.id}`} className="font-semibold text-slate-900 hover:text-brand-700">
                              {item.title}
                            </Link>
                          </td>
                          <td className="px-4 py-3 capitalize text-slate-600">{item.platform}</td>
                          <td className="px-4 py-3 capitalize text-slate-600">{item.type}</td>
                          <td className="px-4 py-3">
                            <span className={`badge whitespace-nowrap ${st.color}`}>{st.label}</span>
                          </td>
                        </tr>
                      );
                    })}
                    {recent.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-6 py-10 text-center text-sm text-slate-500">
                          No content yet.{' '}
                          <Link href="/content/items/create" className="font-semibold text-brand-600 hover:underline">
                            Pehla content likhein
                          </Link>
                          .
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
