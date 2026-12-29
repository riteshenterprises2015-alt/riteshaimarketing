'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Globe,
  History,
  Image as ImageIcon,
  Loader2,
  LogIn,
  Megaphone,
  Package,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import Pagination from '@/components/ui/Pagination';

const PAGE_SIZE = 20;

type TabId = 'activity' | 'logins';

interface ActivityEntry {
  id: string;
  action: string;
  label: string;
  category: string;
  categoryLabel: string;
  resourceType: string;
  resourceId: string | null;
  details: Record<string, any> | null;
  summary: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string | null;
}

interface ActivityCategoryCount {
  id: string;
  label: string;
  count: number;
}

interface ActivityResponse {
  entries: ActivityEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  categories: ActivityCategoryCount[];
  allCount: number;
}

interface LoginRecord {
  id: string;
  createdAt: string | null;
  method: string;
  ipAddress: string | null;
  userAgent: string | null;
}

interface LoginResponse {
  records: LoginRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  todayLogins: number;
  last7DaysLogins: number;
  lastLoginAt: string | null;
  trackingNote: string | null;
}

const CATEGORY_META: Record<string, { icon: any; badge: string }> = {
  orders: { icon: ShoppingBag, badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  catalog: { icon: Package, badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  content: { icon: CheckCircle2, badge: 'bg-sky-50 text-sky-800 border-sky-200' },
  media: { icon: ImageIcon, badge: 'bg-violet-50 text-violet-800 border-violet-200' },
  publishing: { icon: Megaphone, badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  leads: { icon: Users, badge: 'bg-rose-50 text-rose-800 border-rose-200' },
  ads: { icon: Globe, badge: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  settings: { icon: Settings, badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  account: { icon: UserCheck, badge: 'bg-teal-50 text-teal-800 border-teal-200' },
  other: { icon: Activity, badge: 'bg-slate-100 text-slate-700 border-slate-200' },
};

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function loginMethodLabel(method: string): string {
  switch (String(method || '').toLowerCase()) {
    case 'register':
      return 'Register (auto sign-in)';
    case 'google_oauth':
    case 'google':
      return 'Google sign-in';
    case 'refresh':
      return 'Session refreshed';
    case 'password':
    default:
      return 'Password sign-in';
  }
}

/** Turn a user-agent string into a short, readable device/browser label. */
function summarizeUserAgent(ua?: string | null): string {
  const text = String(ua || '').trim();
  if (!text) return 'Unknown device';
  const browser =
    /Edg\//i.test(text)
      ? 'Edge'
      : /OPR\/|Opera/i.test(text)
        ? 'Opera'
        : /Chrome\//i.test(text) && !/Chromium/i.test(text)
          ? 'Chrome'
          : /Firefox\//i.test(text)
            ? 'Firefox'
            : /Safari\//i.test(text) && !/Chrome/i.test(text)
              ? 'Safari'
              : /curl|node|axios|python/i.test(text)
                ? 'API client'
                : 'Browser';
  const os = /Android/i.test(text)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(text)
      ? 'iOS'
      : /Windows/i.test(text)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(text)
          ? 'macOS'
          : /Linux/i.test(text)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

export default function ActivityPage() {
  const [tab, setTab] = useState<TabId>('activity');

  // Activity log state
  const [activity, setActivity] = useState<ActivityResponse | null>(null);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState('');
  const [activityPage, setActivityPage] = useState(1);
  const [category, setCategory] = useState('all');
  const [qDraft, setQDraft] = useState('');
  const [appliedQ, setAppliedQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [activityTick, setActivityTick] = useState(0);

  // Login records state
  const [logins, setLogins] = useState<LoginResponse | null>(null);
  const [loginsLoading, setLoginsLoading] = useState(true);
  const [loginsError, setLoginsError] = useState('');
  const [loginsPage, setLoginsPage] = useState(1);
  const [loginsTick, setLoginsTick] = useState(0);

  const loadActivity = useCallback(async () => {
    setActivityLoading(true);
    setActivityError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(activityPage));
      params.set('limit', String(PAGE_SIZE));
      if (category !== 'all') params.set('category', category);
      if (appliedQ.trim()) params.set('q', appliedQ.trim());
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const res = await api.get<ActivityResponse>(`/api/activity?${params.toString()}`);
      setActivity(res);
    } catch (e: any) {
      setActivityError(e?.message || 'Could not load your activity log.');
      setActivity(null);
    } finally {
      setActivityLoading(false);
    }
  }, [activityPage, category, appliedQ, from, to, activityTick]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  const loadLogins = useCallback(async () => {
    setLoginsLoading(true);
    setLoginsError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(loginsPage));
      params.set('limit', String(PAGE_SIZE));
      const res = await api.get<LoginResponse>(`/api/activity/logins?${params.toString()}`);
      setLogins(res);
    } catch (e: any) {
      setLoginsError(e?.message || 'Could not load your login records.');
      setLogins(null);
    } finally {
      setLoginsLoading(false);
    }
  }, [loginsPage, loginsTick]);

  useEffect(() => {
    void loadLogins();
  }, [loadLogins]);

  const activityFiltersActive = Boolean(category !== 'all' || appliedQ || from || to);

  const applyActivitySearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    setAppliedQ(qDraft.trim());
    setActivityPage(1);
  };

  const clearActivityFilters = () => {
    setCategory('all');
    setQDraft('');
    setAppliedQ('');
    setFrom('');
    setTo('');
    setActivityPage(1);
  };

  const selectedCategoryLabel = useMemo(() => {
    if (category === 'all') return 'All activity';
    return activity?.categories.find((c) => c.id === category)?.label || 'Activity';
  }, [activity, category]);

  return (
    <div className="app-page" data-activity-page>
      <div className="container-app">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">My Account</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <History className="h-7 w-7 text-brand-600" /> Activity &amp; Login Records
            </h1>
            <p className="page-subtitle max-w-2xl">
              A private history of your own account — what you added, edited, uploaded or deleted, and every time you
              signed in. Only your records are shown here.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 shadow-sm">
            <ShieldCheck className="h-4 w-4 text-emerald-600" /> Private to your account
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-5 flex flex-wrap items-center gap-2" role="tablist" aria-label="Activity sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'activity'}
            data-activity-tab="activity"
            onClick={() => setTab('activity')}
            className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
              tab === 'activity'
                ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Activity className="h-4 w-4" /> Activity Log
            {activity && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === 'activity' ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>
                {activity.allCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'logins'}
            data-activity-tab="logins"
            onClick={() => setTab('logins')}
            className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition ${
              tab === 'logins'
                ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <LogIn className="h-4 w-4" /> Login Records
            {logins && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === 'logins' ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>
                {logins.total}
              </span>
            )}
          </button>
        </div>

        {/* ================================================================ */}
        {/* ACTIVITY LOG TAB */}
        {/* ================================================================ */}
        <div className={tab === 'activity' ? 'space-y-5' : 'hidden'} data-activity-panel="activity">
          <div className="card space-y-4 p-4 sm:p-5">
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <Activity className="h-3.5 w-3.5" /> Categories
              </p>
              <div className="flex flex-wrap items-center gap-1.5" data-activity-categories>
                <button
                  type="button"
                  onClick={() => {
                    setCategory('all');
                    setActivityPage(1);
                  }}
                  aria-pressed={category === 'all'}
                  data-activity-category="all"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    category === 'all'
                      ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50'
                  }`}
                >
                  All activity
                  <span className={`rounded-full px-1.5 text-[10px] font-bold ${category === 'all' ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>
                    {activity?.allCount ?? 0}
                  </span>
                </button>
                {(activity?.categories || []).map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategory(cat.id);
                        setActivityPage(1);
                      }}
                      aria-pressed={active}
                      data-activity-category={cat.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50'
                      }`}
                    >
                      {cat.label}
                      <span className={`rounded-full px-1.5 text-[10px] font-bold ${active ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>
                        {cat.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={applyActivitySearch} className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={qDraft}
                  onChange={(e) => setQDraft(e.target.value)}
                  placeholder="Search activity by action or resource (e.g. order, product)"
                  aria-label="Search activity"
                  data-activity-search
                  className="input h-10 w-full pl-9 pr-9"
                />
                {qDraft && (
                  <button
                    type="button"
                    onClick={() => {
                      setQDraft('');
                      setAppliedQ('');
                      setActivityPage(1);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <span className="shrink-0">From</span>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setActivityPage(1);
                  }}
                  aria-label="Activity date from"
                  data-activity-from
                  className="input h-10 w-full"
                />
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <span className="shrink-0">To</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setActivityPage(1);
                  }}
                  aria-label="Activity date to"
                  data-activity-to
                  className="input h-10 w-full"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2 lg:col-span-4">
                <button type="submit" className="btn-primary btn-sm h-9" data-activity-search-submit>
                  <Search className="h-3.5 w-3.5" /> Search
                </button>
                {activityFiltersActive && (
                  <button type="button" onClick={clearActivityFilters} className="btn-secondary btn-sm h-9" data-activity-clear>
                    <X className="h-3.5 w-3.5" /> Clear filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActivityTick((n) => n + 1)}
                  disabled={activityLoading}
                  className="btn-secondary btn-sm h-9 ml-auto"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${activityLoading ? 'animate-spin' : ''}`} /> Refresh
                </button>
              </div>
            </form>
          </div>

          {activityError && (
            <div role="alert" className="alert-error">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{activityError}</span>
              <button type="button" onClick={() => setActivityTick((n) => n + 1)} className="font-semibold underline">
                Try again
              </button>
            </div>
          )}

          <div className="card overflow-hidden" data-activity-list>
            {activityLoading && !activity ? (
              <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading your activity...
              </div>
            ) : !activity || activity.entries.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 text-center sm:p-14" data-activity-empty>
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-amber-50 text-indigo-600">
                  <History className="h-7 w-7" />
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {activityFiltersActive ? 'No activity matches these filters' : 'No activity recorded yet'}
                </h2>
                <p className="mt-1 max-w-md text-sm text-slate-500">
                  {activityFiltersActive
                    ? 'Try a different category, search term or date range.'
                    : 'Actions you take in your account — adding products, placing or updating orders, uploading images, publishing posts and more — will appear here.'}
                </p>
                {activityFiltersActive && (
                  <button type="button" onClick={clearActivityFilters} className="btn-secondary btn-sm mt-4">
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {selectedCategoryLabel}
                  </p>
                  {activityLoading && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-indigo-600">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Refreshing...
                    </span>
                  )}
                </div>
                <ul className="divide-y divide-slate-100">
                  {activity.entries.map((entry) => {
                    const meta = CATEGORY_META[entry.category] || CATEGORY_META.other;
                    const Icon = meta.icon;
                    return (
                      <li
                        key={entry.id}
                        className="flex items-start gap-3 px-4 py-3.5 transition hover:bg-slate-50/70 sm:px-5"
                        data-activity-entry={entry.id}
                        data-activity-action={entry.action}
                        data-activity-entry-category={entry.category}
                      >
                        <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${meta.badge}`}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="text-sm font-semibold text-slate-900" data-activity-label>
                              {entry.label}
                            </p>
                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badge}`}>
                              {entry.categoryLabel}
                            </span>
                            {entry.resourceType && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                {entry.resourceType}
                              </span>
                            )}
                          </div>
                          {entry.summary && (
                            <p className="mt-1 break-words text-xs leading-relaxed text-slate-600" data-activity-summary>
                              {entry.summary}
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" /> {formatDateTime(entry.createdAt)}
                            </span>
                            {entry.ipAddress && (
                              <span className="inline-flex items-center gap-1">
                                <Globe className="h-3 w-3" /> {entry.ipAddress}
                              </span>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <Pagination
                  page={activity.page}
                  totalPages={activity.totalPages}
                  total={activity.total}
                  limit={activity.limit}
                  itemLabel="events"
                  onPageChange={(next) => setActivityPage(next)}
                  disabled={activityLoading}
                />
              </>
            )}
          </div>
        </div>

        {/* ================================================================ */}
        {/* LOGIN RECORDS TAB */}
        {/* ================================================================ */}
        <div className={tab === 'logins' ? 'space-y-5' : 'hidden'} data-activity-panel="logins">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-login-summary>
            {(
              [
                {
                  key: 'last',
                  label: 'Last sign-in',
                  value: logins?.lastLoginAt ? formatDateTime(logins.lastLoginAt) : 'No sign-ins yet',
                  hint: logins?.lastLoginAt ? formatDate(logins.lastLoginAt) : 'Sign in once to start tracking',
                  icon: Clock,
                  tone: 'bg-indigo-50 text-indigo-700 border-indigo-100',
                  compact: true,
                },
                {
                  key: 'today',
                  label: 'Sign-ins today',
                  value: String(logins?.todayLogins ?? 0),
                  hint: 'Since midnight (IST)',
                  icon: LogIn,
                  tone: 'bg-emerald-50 text-emerald-700 border-emerald-100',
                },
                {
                  key: 'week',
                  label: 'Last 7 days',
                  value: String(logins?.last7DaysLogins ?? 0),
                  hint: 'Rolling 7-day window',
                  icon: Activity,
                  tone: 'bg-sky-50 text-sky-700 border-sky-100',
                },
                {
                  key: 'total',
                  label: 'Total sign-ins',
                  value: String(logins?.total ?? 0),
                  hint: 'Recorded for your account',
                  icon: UserCheck,
                  tone: 'bg-amber-50 text-amber-700 border-amber-100',
                },
              ] as Array<{
                key: string;
                label: string;
                value: string;
                hint: string;
                icon: any;
                tone: string;
                compact?: boolean;
              }>
            ).map((card) => (
              <div key={card.key} className="card flex items-center gap-3 p-3.5" data-login-summary-card={card.key}>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${card.tone}`}>
                  <card.icon className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span
                    className={`block truncate font-extrabold leading-tight text-slate-900 ${card.compact ? 'text-sm' : 'text-xl'}`}
                    data-login-summary-value={card.key}
                  >
                    {card.value}
                  </span>
                  <span className="mt-1 block truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {card.label}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-slate-400">{card.hint}</span>
                </span>
              </div>
            ))}
          </div>

          {loginsError && (
            <div role="alert" className="alert-error">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{loginsError}</span>
              <button type="button" onClick={() => setLoginsTick((n) => n + 1)} className="font-semibold underline">
                Try again
              </button>
            </div>
          )}

          <div className="card overflow-hidden" data-login-list>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Your sign-in history</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Every sign-in to your account with date, time, method, IP address and device.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoginsTick((n) => n + 1)}
                disabled={loginsLoading}
                className="btn-secondary btn-sm h-9"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loginsLoading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>

            {loginsLoading && !logins ? (
              <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading your login records...
              </div>
            ) : !logins || logins.records.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 text-center sm:p-14" data-login-empty>
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-amber-50 text-indigo-600">
                  <LogIn className="h-7 w-7" />
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900">No sign-ins recorded yet</h2>
                <p className="mt-1 max-w-md text-sm text-slate-500">
                  {logins?.trackingNote || 'Your sign-ins will appear here after your next login.'}
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm" data-login-table>
                    <thead>
                      <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-3 sm:px-5">Date &amp; Time</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3">IP Address</th>
                        <th className="px-4 py-3">Device / Browser</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {logins.records.map((record, idx) => (
                        <tr
                          key={record.id}
                          className="hover:bg-slate-50/60"
                          data-login-row={record.id}
                          data-login-method={record.method}
                        >
                          <td className="px-4 py-3 sm:px-5">
                            <span className="block font-semibold text-slate-900">{formatDate(record.createdAt)}</span>
                            <span className="text-xs text-slate-500">{formatTime(record.createdAt)}</span>
                            {idx === 0 && (
                              <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-100">
                                Latest
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-700">
                            {loginMethodLabel(record.method)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">{record.ipAddress || '—'}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            <span className="block font-medium text-slate-800">{summarizeUserAgent(record.userAgent)}</span>
                            {record.userAgent && (
                              <span className="mt-0.5 block max-w-[280px] truncate text-[10px] text-slate-400" title={record.userAgent}>
                                {record.userAgent}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={logins.page}
                  totalPages={logins.totalPages}
                  total={logins.total}
                  limit={logins.limit}
                  itemLabel="logins"
                  onPageChange={(next) => setLoginsPage(next)}
                  disabled={loginsLoading}
                />
              </>
            )}
          </div>
        </div>

        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Activity and sign-in records are stored per account. Other users — including Owners and Admins — cannot see
          your records here, and you cannot see theirs.
        </p>
      </div>
    </div>
  );
}
