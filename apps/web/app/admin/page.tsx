'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  LayoutDashboard,
  LogIn,
  Package,
  RefreshCw,
  Shield,
  ShoppingBag,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { api, ApiError, resolveMediaUrl } from '@/lib/api';
import { getUser } from '@/lib/auth';

// ---------------------------------------------------------------------------
// Response types (mirror GET /api/admin/overview)
// ---------------------------------------------------------------------------
interface AdminUser {
  id: string;
  email: string;
  fullName: string | null;
  role: string;
  isActive: boolean;
  phone: string | null;
  createdAt: string | null;
  loginCount: number;
  lastLoginAt: string | null;
  contentCount: number;
  publishedContentCount: number;
  scheduledContentCount: number;
  orderCount: number;
  orderValue: number;
  socialAccountCount: number;
  connectedPlatforms: string[];
}

interface CatalogCustomer {
  name: string;
  phone: string;
  email: string | null;
  ordersCount: number;
  totalValue: number;
  lastOrderAt: string | null;
  lastOrderNo: string | null;
  statuses: Record<string, number>;
}

interface AdminProduct {
  id: string;
  index: number;
  profileId: string;
  profileSlug: string;
  businessName: string;
  ownerId: string | null;
  ownerEmail: string | null;
  isLegacyProfile: boolean;
  name: string;
  company: string;
  category: string;
  details: string;
  price: string;
  mrp: string;
  rate: number | null;
  mrpValue: number | null;
  photoUrl: string;
  photos: string[];
  productUrl: string;
  catalogPath: string;
  productPath: string;
}

interface AdminProfile {
  id: string;
  businessName: string;
  slug: string;
  ownerId: string | null;
  ownerEmail: string | null;
  isLegacyProfile: boolean;
  productsCount: number;
  productsWithPhotos: number;
  productsWithoutPrice: number;
  catalogTheme: string | null;
  acceptOrders: boolean;
  isPublishedPublicly: boolean;
  catalogPath: string;
  updatedAt: string | null;
}

interface AdminOrderItem {
  id: string;
  productIndex: number;
  name: string;
  company: string;
  category: string;
  details: string;
  priceLabel: string;
  mrpLabel: string;
  unitPrice: number | null;
  quantity: number;
  lineTotal: number | null;
  photoUrl: string;
}

interface AdminOrder {
  id: string;
  orderNo: string;
  ownerId: string;
  ownerEmail: string | null;
  profileSlug: string | null;
  status: string;
  statusLabel: string;
  statusDate: string | null;
  remark: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  note: string;
  orderDate: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  subtotal: number | null;
  totalItems: number;
  totalQuantity: number;
  items: AdminOrderItem[];
}

interface PlatformState {
  platform: string;
  label: string;
  state: 'PUBLISHED' | 'PENDING' | 'RETRYING' | 'STOPPED';
  attempts: number;
  attemptLimitReached: boolean;
  lastAttemptAt: string | null;
  error: string | null;
}

interface ContentDiagnosis {
  id: string;
  title: string;
  format: string;
  status: string;
  scheduledFor: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
  creator: { id: string; email: string; fullName: string | null; role: string } | null;
  targetPlatforms: string[];
  versionCount: number;
  latestVersion: { id: string; versionNumber: number; createdAt: string | null } | null;
  mediaCount: number;
  readyMediaTypes: string[];
  hardBlockers: string[];
  warnings: string[];
  lastError: string | null;
  platformStates: PlatformState[];
  due: boolean;
  willAutoPublish: boolean;
  stage: 'due' | 'scheduled' | 'draft' | 'blocked' | 'partially_published' | 'inactive';
  stageLabel: string;
  contentPath: string;
}

interface RunDetails {
  at: string | null;
  trigger: string;
  durationMs: number | null;
  due: number;
  repairedVersions: number;
  expiredPendingApprovals: number;
  counts: { published: number; failed: number; alreadyPublished: number; skipped: number };
  published: Array<{
    contentItemId?: string;
    title?: string;
    platform?: string;
    success?: boolean;
    skipped?: string | null;
    error?: string | null;
    externalPostId?: string | null;
  }>;
  skipped: Array<{ contentItemId?: string; title?: string; reason?: string }>;
  error: string | null;
}

interface AdminOverview {
  generatedAt: string;
  viewer: { id: string | null; email: string | null; role: string };
  permissions: { canClearLoginRecords: boolean };
  users: { total: number; active: number; list: AdminUser[] };
  customers: { registeredUsers: number; orderCustomersCount: number; list: CatalogCustomer[] };
  products: {
    total: number;
    profilesCount: number;
    withPhotos: number;
    withoutPrice: number;
    list: AdminProduct[];
    profiles: AdminProfile[];
  };
  orders: {
    summary: {
      total: number;
      totalValue: number;
      pending: number;
      pendingValue: number;
      byStatus: Record<string, { count: number; value: number }>;
    };
    list: AdminOrder[];
  };
  content: {
    summary: {
      total: number;
      allIncludingArchived: number;
      published: number;
      archived: number;
      unpublished: number;
      dueNow: number;
      scheduledUpcoming: number;
      blocked: number;
      withErrors: number;
      statusCounts: Record<string, number>;
    };
    unpublished: ContentDiagnosis[];
    recentPublished: Array<{
      id: string;
      platform: string;
      publishedAt: string | null;
      externalUrl: string | null;
      contentItemId: string;
      title: string;
    }>;
  };
  autoPublish: {
    status: 'healthy' | 'stale' | 'error' | 'never';
    lastRun: RunDetails | null;
    ageMinutes: number | null;
    dueNowCount: number;
    upcomingContentCount: number;
    nextScheduled: { id: string; title: string; scheduledFor: string | null } | null;
    recentRuns: RunDetails[];
    triggers: Array<{ name: string; detail: string }>;
    note: string;
  };
  logins: {
    summary: {
      totalLogins: number;
      uniqueUsers: number;
      todayLogins: number;
      last7DaysLogins: number;
      totalAccounts: number;
      activeAccounts: number;
      trackingSince: string | null;
    };
    recent: Array<{
      id: string;
      userId: string | null;
      createdAt: string | null;
      ipAddress: string | null;
      userAgent: string | null;
      method: string;
      user: { id: string; email: string; fullName: string | null; role: string; isActive: boolean } | null;
      email: string | null;
      fullName: string | null;
      role: string | null;
    }>;
    note: string;
  };
  socialAccounts: Array<{
    id: string;
    userId: string;
    ownerEmail: string | null;
    platform: string;
    accountName: string;
    isActive: boolean;
    updatedAt: string | null;
  }>;
}

type AdminTab = 'overview' | 'users' | 'products' | 'orders' | 'logins';

const TABS: Array<{ key: AdminTab; label: string; icon: any }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'users', label: 'Users & Customers', icon: Users },
  { key: 'products', label: 'Live Products', icon: Package },
  { key: 'orders', label: 'Orders', icon: ShoppingBag },
  { key: 'logins', label: 'Login Records', icon: UserCheck },
];

// ---------------------------------------------------------------------------
// Small formatting helpers
// ---------------------------------------------------------------------------
function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatMoney(value?: number | null): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatDuration(ms?: number | null): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function relativeAge(minutes?: number | null): string {
  if (minutes === null || minutes === undefined) return '';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

function roleBadgeClass(role?: string | null): string {
  const r = String(role || '').toUpperCase();
  if (r === 'OWNER') return 'bg-purple-50 text-purple-800 border-purple-200';
  if (r === 'ADMIN') return 'bg-blue-50 text-blue-800 border-blue-200';
  if (r === 'MARKETER') return 'bg-sky-50 text-sky-800 border-sky-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function triggerLabel(trigger: string): string {
  switch (trigger) {
    case 'cron':
      return 'External cron';
    case 'app':
      return 'In-app poll';
    case 'storefront':
      return 'Storefront visit';
    case 'manual':
      return 'Manual';
    default:
      return trigger || 'Unknown';
  }
}

function autoStatusStyle(status: string): { label: string; badge: string; dot: string } {
  switch (status) {
    case 'healthy':
      return { label: 'Running normally', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' };
    case 'stale':
      return { label: 'No recent run', badge: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' };
    case 'error':
      return { label: 'Last run failed', badge: 'bg-red-50 text-red-800 border-red-200', dot: 'bg-red-500' };
    default:
      return { label: 'Not run yet', badge: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400' };
  }
}

function stageStyle(stage: ContentDiagnosis['stage']): string {
  switch (stage) {
    case 'due':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'blocked':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'partially_published':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'scheduled':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'inactive':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function platformStateStyle(state: PlatformState['state']): string {
  switch (state) {
    case 'PUBLISHED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'STOPPED':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'RETRYING':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function platformStateLabel(state: PlatformState['state']): string {
  switch (state) {
    case 'PUBLISHED':
      return 'Published';
    case 'STOPPED':
      return 'Stopped (retry limit)';
    case 'RETRYING':
      return 'Retrying';
    default:
      return 'Waiting';
  }
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [localRole, setLocalRole] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('overview');

  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState('');
  const [clearSuccess, setClearSuccess] = useState('');

  const [productSearch, setProductSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const res = await api.get<AdminOverview>('/api/admin/overview');
      setData(res);
      setForbidden(false);
    } catch (err: any) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 401)) {
        setForbidden(true);
        setError(
          err.status === 403
            ? 'This dashboard is only for Owners and Admins. Your account does not have permission to view it.'
            : err.message
        );
      } else {
        setError(err?.message || 'Could not load the admin dashboard.');
      }
      setData(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const u = getUser();
    const role = String(u?.role || '').toUpperCase() || null;
    setLocalRole(role);
    // Known non-admin roles get the access-denied view immediately without
    // firing a request that is guaranteed to return 403.
    if (role && role !== 'OWNER' && role !== 'ADMIN') {
      setForbidden(true);
      setLoading(false);
      return;
    }
    load(false);
  }, [load]);

  const isRoleDeniedLocally =
    !!localRole && localRole !== 'OWNER' && localRole !== 'ADMIN' && !data;

  const handleClearLogins = async () => {
    setClearing(true);
    setClearError('');
    setClearSuccess('');
    try {
      const res = await api.delete<{ ok: boolean; cleared: number; clearedAt: string }>(
        '/api/admin/login-records',
        { confirm: true }
      );
      setClearSuccess(
        `Cleared ${res.cleared} login record${res.cleared === 1 ? '' : 's'}. New sign-ins will be recorded again.`
      );
      setClearOpen(false);
      await load(true);
    } catch (err: any) {
      setClearError(err?.message || 'Could not clear login records.');
    } finally {
      setClearing(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const list = data?.products.list || [];
    const q = productSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      [p.name, p.company, p.category, p.businessName, p.ownerEmail || ''].some((v) =>
        String(v || '').toLowerCase().includes(q)
      )
    );
  }, [data, productSearch]);

  const filteredOrders = useMemo(() => {
    const list = data?.orders.list || [];
    const q = orderSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((o) =>
      [
        o.orderNo,
        o.customerName,
        o.customerPhone,
        o.customerEmail,
        o.customerAddress,
        o.ownerEmail || '',
        o.statusLabel,
        ...o.items.map((it) => it.name),
      ].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [data, orderSearch]);

  if (forbidden || isRoleDeniedLocally) {
    return (
      <div className="app-page">
        <div className="mx-auto max-w-xl px-4">
          <div className="card p-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50">
              <Shield className="h-7 w-7 text-amber-700" />
            </div>
            <h1 className="page-title">Access denied</h1>
            <p className="mt-2 text-sm text-slate-600">
              The Admin Dashboard can only be viewed by the <strong>Owner</strong> and <strong>Admin</strong>. Your
              account does not have permission to view it.
            </p>
            <Link href="/dashboard" className="btn-primary btn-sm mt-5">
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const auto = data?.autoPublish;
  const autoStyle = autoStatusStyle(auto?.status || 'never');

  return (
    <div className="app-page" data-admin-page>
      <div className="container-app">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Owner / Admin</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <LayoutDashboard className="h-6 w-6 text-brand-600" /> Admin Dashboard
            </h1>
            <p className="page-subtitle max-w-3xl">
              Everything in one place: registered users, catalog customers, live products, orders with customer
              details, content that is updated but not published yet, auto-publish health, and login records.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {data?.generatedAt ? (
              <span className="text-xs text-slate-500">Updated {formatDateTime(data.generatedAt)}</span>
            ) : null}
            <button
              type="button"
              onClick={() => load(true)}
              disabled={loading || refreshing}
              className="btn-secondary btn-sm"
              data-admin-refresh
            >
              <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-6 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm" role="tablist">
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-admin-tab={t.key}
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <t.icon className="h-4 w-4" />
                {t.label}
                {t.key === 'overview' && data && data.content.summary.unpublished > 0 ? (
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {data.content.summary.unpublished}
                  </span>
                ) : null}
                {t.key === 'orders' && data && data.orders.summary.pending > 0 ? (
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {data.orders.summary.pending} pending
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {error && !forbidden && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="card p-10 text-center text-sm text-slate-500">Loading the admin dashboard...</div>
        ) : null}

        {data && tab === 'overview' && (
          <>
            {/* Summary cards */}
            <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-6">
              {[
                {
                  label: 'Registered Users',
                  value: data.users.total,
                  hint: `${data.users.active} active`,
                  icon: Users,
                  tone: 'text-indigo-600',
                  tab: 'users' as AdminTab,
                },
                {
                  label: 'Catalog Customers',
                  value: data.customers.orderCustomersCount,
                  hint: `${data.orders.summary.total} orders placed`,
                  icon: UserCheck,
                  tone: 'text-sky-600',
                  tab: 'users' as AdminTab,
                },
                {
                  label: 'Live Products',
                  value: data.products.total,
                  hint: `${data.products.profilesCount} catalog${data.products.profilesCount === 1 ? '' : 's'}`,
                  icon: Package,
                  tone: 'text-emerald-600',
                  tab: 'products' as AdminTab,
                },
                {
                  label: 'Orders',
                  value: data.orders.summary.total,
                  hint: `${data.orders.summary.pending} pending · ${formatMoney(data.orders.summary.totalValue)}`,
                  icon: ShoppingBag,
                  tone: 'text-amber-600',
                  tab: 'orders' as AdminTab,
                },
                {
                  label: 'Not Published Yet',
                  value: data.content.summary.unpublished,
                  hint: `${data.content.summary.published} published · ${data.content.summary.blocked} blocked`,
                  icon: CalendarClock,
                  tone: 'text-rose-600',
                  tab: 'overview' as AdminTab,
                },
                {
                  label: 'Login Records',
                  value: data.logins.summary.totalLogins,
                  hint: `${data.logins.summary.uniqueUsers} user${data.logins.summary.uniqueUsers === 1 ? '' : 's'} · ${data.logins.summary.todayLogins} today`,
                  icon: LogIn,
                  tone: 'text-violet-600',
                  tab: 'logins' as AdminTab,
                },
              ].map((card) => (
                <button
                  key={card.label}
                  type="button"
                  onClick={() => setTab(card.tab)}
                  data-admin-card={card.label.toLowerCase().replace(/[^a-z]+/g, '-')}
                  className="card p-4 text-left transition hover:border-indigo-200 hover:shadow-md"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{card.label}</p>
                    <card.icon className={`h-4 w-4 shrink-0 ${card.tone}`} />
                  </div>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{card.value}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{card.hint}</p>
                </button>
              ))}
            </div>

            {/* Auto-publish health */}
            <section className="card mb-8 p-5" data-admin-autopublish>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                    <CalendarClock className="h-4 w-4 text-brand-600" /> Auto-Publish Health
                  </h2>
                  <p className="mt-1 max-w-3xl text-xs text-slate-500">
                    Scheduled posts publish automatically when they are due — no approval step. Every trigger calls the
                    same idempotent runner, and the last run is saved here.
                  </p>
                </div>
                <span
                  data-admin-auto-status={auto?.status || 'never'}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${autoStyle.badge}`}
                >
                  <span className={`h-2 w-2 rounded-full ${autoStyle.dot}`} />
                  {autoStyle.label}
                </span>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Last Run</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {auto?.lastRun?.at ? formatDateTime(auto.lastRun.at) : 'Never recorded'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {auto?.lastRun
                      ? `${triggerLabel(auto.lastRun.trigger)}${auto.ageMinutes !== null ? ` · ${relativeAge(auto.ageMinutes)}` : ''}`
                      : 'Runs every minute while a dashboard is open'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Due Now / Upcoming</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {auto?.dueNowCount ?? 0} due · {auto?.upcomingContentCount ?? 0} upcoming
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {auto?.nextScheduled
                      ? `Next: ${auto.nextScheduled.title} (${formatDateTime(auto.nextScheduled.scheduledFor)})`
                      : 'Nothing scheduled ahead'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Last Run Result</p>
                  {auto?.lastRun ? (
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {auto.lastRun.counts.published} published · {auto.lastRun.counts.failed} failed ·{' '}
                      {auto.lastRun.counts.skipped} skipped
                    </p>
                  ) : (
                    <p className="mt-1 text-sm font-semibold text-slate-900">No runs yet</p>
                  )}
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {auto?.lastRun
                      ? `Checked ${auto.lastRun.due} due · took ${formatDuration(auto.lastRun.durationMs)}`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Content Summary</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {data.content.summary.published} published · {data.content.summary.unpublished} not published
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {data.content.summary.total} active · {data.content.summary.archived} archived
                  </p>
                </div>
              </div>

              {auto?.lastRun?.error ? (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>Last run error:</strong> {auto.lastRun.error}
                  </span>
                </div>
              ) : null}

              {auto && auto.lastRun && (auto.lastRun.skipped.length > 0 || auto.lastRun.published.length > 0) ? (
                <div className="mb-4 grid gap-3 lg:grid-cols-2">
                  {auto.lastRun.published.length > 0 ? (
                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="mb-2 text-xs font-semibold text-slate-700">Last run activity</p>
                      <ul className="space-y-1.5">
                        {auto.lastRun.published.slice(0, 6).map((p, idx) => (
                          <li key={`${p.contentItemId || 'item'}-${p.platform || 'p'}-${idx}`} className="flex items-start gap-2 text-xs">
                            {p.success && !p.skipped ? (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : p.skipped ? (
                              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            ) : (
                              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                            )}
                            <span className="text-slate-700">
                              <strong>{p.title || 'Untitled'}</strong> · {p.platform}
                              {p.skipped ? ` — ${p.skipped}` : p.error ? ` — ${p.error}` : ' — published'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {auto.lastRun.skipped.length > 0 ? (
                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="mb-2 text-xs font-semibold text-slate-700">Skipped in last run</p>
                      <ul className="space-y-1.5">
                        {auto.lastRun.skipped.slice(0, 6).map((s, idx) => (
                          <li key={`${s.contentItemId || 'skip'}-${idx}`} className="flex items-start gap-2 text-xs text-slate-700">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span>
                              <strong>{s.title || 'Untitled'}</strong> — {s.reason}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-700">What triggers auto-publishing</p>
                  <ul className="space-y-1.5">
                    {(auto?.triggers || []).map((t) => (
                      <li key={t.name} className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">{t.name}:</span> {t.detail}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-slate-500">{auto?.note}</p>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-700">Recent auto-publish runs</p>
                  {auto && auto.recentRuns.length > 0 ? (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] text-slate-500">
                          <tr>
                            <th className="px-3 py-2 font-medium">Time</th>
                            <th className="px-3 py-2 font-medium">Trigger</th>
                            <th className="px-3 py-2 font-medium text-right">Due</th>
                            <th className="px-3 py-2 font-medium text-right">Published</th>
                            <th className="px-3 py-2 font-medium text-right">Failed</th>
                            <th className="px-3 py-2 font-medium">Result</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {auto.recentRuns.slice(0, 6).map((run, idx) => (
                            <tr key={`${run.at || 'run'}-${idx}`}>
                              <td className="whitespace-nowrap px-3 py-2 text-slate-700">{formatDateTime(run.at)}</td>
                              <td className="px-3 py-2 text-slate-600">{triggerLabel(run.trigger)}</td>
                              <td className="px-3 py-2 text-right text-slate-700">{run.due}</td>
                              <td className="px-3 py-2 text-right font-semibold text-emerald-700">{run.counts.published}</td>
                              <td className="px-3 py-2 text-right font-semibold text-red-700">{run.counts.failed}</td>
                              <td className="px-3 py-2 text-slate-600">
                                {run.error ? (
                                  <span className="text-red-700">{run.error}</span>
                                ) : run.counts.published + run.counts.failed + run.counts.skipped === 0 ? (
                                  'No action needed'
                                ) : (
                                  `${run.counts.skipped} skipped`
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
                      No run history yet. History rows appear when a run has due content or an error.
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Content not published yet */}
            <section className="mb-8" data-admin-unpublished>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Updated but Not Published Yet</h2>
                  <p className="text-xs text-slate-500">
                    Drafts, scheduled posts and failed posts with the real reason each one is waiting or blocked.
                  </p>
                </div>
                <Link href="/schedule" className="btn-secondary btn-sm">
                  Open Schedule <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {data.content.unpublished.length === 0 ? (
                <div className="card p-8 text-center text-sm text-slate-500">
                  <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
                  Every content item is published. Nothing is waiting.
                </div>
              ) : (
                <div className="space-y-3">
                  {data.content.unpublished.map((c) => (
                    <div key={c.id} className="card p-4" data-admin-content-row data-content-stage={c.stage}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={c.contentPath}
                              className="truncate text-sm font-semibold text-slate-900 hover:text-indigo-700"
                            >
                              {c.title || 'Untitled content'}
                            </Link>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stageStyle(c.stage)}`}
                            >
                              {c.stageLabel}
                            </span>
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              {c.status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            By {c.creator?.fullName || c.creator?.email || 'Unknown user'}
                            {c.scheduledFor ? ` · Scheduled ${formatDateTime(c.scheduledFor)}` : ' · Not scheduled'}
                            {` · Updated ${formatDateTime(c.updatedAt)}`}
                            {c.latestVersion
                              ? ` · v${c.latestVersion.versionNumber}`
                              : ' · No version yet'}
                            {c.readyMediaTypes.length > 0 ? ` · Media: ${c.readyMediaTypes.join(', ')}` : ' · No media'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {c.platformStates.length === 0 ? (
                            <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                              No platform selected
                            </span>
                          ) : (
                            c.platformStates.map((ps) => (
                              <span
                                key={ps.platform}
                                title={ps.error || undefined}
                                data-platform-state={ps.state}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${platformStateStyle(ps.state)}`}
                              >
                                {ps.label}: {platformStateLabel(ps.state)}
                                {ps.attempts > 0 && ps.state !== 'PUBLISHED' ? ` (${ps.attempts})` : ''}
                              </span>
                            ))
                          )}
                          <Link
                            href={c.contentPath}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                          >
                            Open <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>

                      {c.platformStates.some((ps) => ps.error) ? (
                        <ul className="mt-3 space-y-1">
                          {c.platformStates
                            .filter((ps) => ps.error)
                            .map((ps) => (
                              <li
                                key={`err-${ps.platform}`}
                                className="flex items-start gap-2 rounded-lg border border-red-100 bg-red-50/60 px-2.5 py-1.5 text-xs text-red-700"
                              >
                                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>
                                  <strong>{ps.label} error:</strong> {ps.error}
                                  {ps.attempts > 0 ? ` · Attempts: ${ps.attempts}` : ''}
                                </span>
                              </li>
                            ))}
                        </ul>
                      ) : null}

                      {c.hardBlockers.length > 0 ? (
                        <ul className="mt-3 space-y-1">
                          {c.hardBlockers.map((b, idx) => (
                            <li
                              key={`blocker-${idx}`}
                              className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900"
                            >
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {c.warnings.length > 0 ? (
                        <ul className="mt-2 space-y-1">
                          {c.warnings.map((w, idx) => (
                            <li key={`warn-${idx}`} className="flex items-start gap-2 text-xs text-slate-600">
                              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span>{w}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}

              {data.content.recentPublished.length > 0 ? (
                <div className="mt-5">
                  <p className="mb-2 text-xs font-semibold text-slate-700">Recently published</p>
                  <div className="flex flex-wrap gap-2">
                    {data.content.recentPublished.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] text-emerald-800"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span className="max-w-[220px] truncate font-medium">{r.title}</span>
                        <span className="text-emerald-700">· {r.platform} · {formatDateTime(r.publishedAt)}</span>
                        {r.externalUrl ? (
                          <a
                            href={r.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-900 underline"
                          >
                            View
                          </a>
                        ) : null}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          </>
        )}

        {data && tab === 'users' && (
          <>
            <section className="table-shell mb-8" data-admin-users>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Registered Users</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    All customer/user accounts on the platform with their role, logins, content and orders.
                  </p>
                </div>
                <span className="text-xs text-slate-500">{data.users.total} accounts</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-5 py-3 font-medium text-slate-500">User</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Role</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Joined</th>
                      <th className="px-5 py-3 text-right font-medium text-slate-500">Logins</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Last Login</th>
                      <th className="px-5 py-3 text-right font-medium text-slate-500">Content</th>
                      <th className="px-5 py-3 text-right font-medium text-slate-500">Orders</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Connected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.users.list.map((u) => (
                      <tr key={u.id} className="align-top transition hover:bg-slate-50" data-admin-user-row>
                        <td className="px-5 py-3">
                          <div className="font-medium text-slate-900">{u.fullName || u.email}</div>
                          <div className="break-all text-xs text-slate-500">{u.email}</div>
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${roleBadgeClass(u.role)}`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              u.isActive
                                ? 'border-green-200 bg-green-50 text-green-800'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {u.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                          {formatDateTime(u.createdAt)}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900">{u.loginCount}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                          {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'No login yet'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-slate-600">
                          <span className="font-semibold text-slate-900">{u.contentCount}</span> total ·{' '}
                          {u.publishedContentCount} published · {u.scheduledContentCount} scheduled
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-slate-600">
                          <span className="font-semibold text-slate-900">{u.orderCount}</span> ·{' '}
                          {formatMoney(u.orderValue)}
                        </td>
                        <td className="px-5 py-3 text-xs capitalize text-slate-600">
                          {u.connectedPlatforms.length > 0 ? u.connectedPlatforms.join(', ') : 'None'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="table-shell mb-8" data-admin-customers>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Catalog Customers</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Customers who placed orders from the public catalog (grouped by phone number).
                  </p>
                </div>
                <span className="text-xs text-slate-500">{data.customers.orderCustomersCount} customers</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-5 py-3 font-medium text-slate-500">Customer</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Phone</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Email</th>
                      <th className="px-5 py-3 text-right font-medium text-slate-500">Orders</th>
                      <th className="px-5 py-3 text-right font-medium text-slate-500">Total Value</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Last Order</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Statuses</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.customers.list.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                          No catalog orders yet.
                        </td>
                      </tr>
                    ) : (
                      data.customers.list.map((c) => (
                        <tr key={`${c.phone}-${c.name}`} className="align-top hover:bg-slate-50">
                          <td className="px-5 py-3 font-medium text-slate-900">{c.name}</td>
                          <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-700">{c.phone || '—'}</td>
                          <td className="break-all px-5 py-3 text-xs text-slate-600">{c.email || '—'}</td>
                          <td className="px-5 py-3 text-right font-semibold text-slate-900">{c.ordersCount}</td>
                          <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-slate-700">
                            {formatMoney(c.totalValue)}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                            {formatDateTime(c.lastOrderAt)}
                            {c.lastOrderNo ? <div className="text-[11px] text-slate-400">{c.lastOrderNo}</div> : null}
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-600">
                            {Object.entries(c.statuses)
                              .map(([st, n]) => `${st}: ${n}`)
                              .join(', ')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="table-shell" data-admin-social>
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Connected Social Accounts</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Accounts each user connected. Posts always publish through the content creator&apos;s own account.
                  </p>
                </div>
                <span className="text-xs text-slate-500">{data.socialAccounts.length} accounts</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-5 py-3 font-medium text-slate-500">Owner</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Platform</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Account</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.socialAccounts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                          No social accounts connected.
                        </td>
                      </tr>
                    ) : (
                      data.socialAccounts.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3 text-xs text-slate-700">{a.ownerEmail || '—'}</td>
                          <td className="px-5 py-3 text-xs font-medium capitalize text-slate-800">{a.platform}</td>
                          <td className="px-5 py-3 text-xs text-slate-700">{a.accountName || '—'}</td>
                          <td className="px-5 py-3">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                a.isActive
                                  ? 'border-green-200 bg-green-50 text-green-800'
                                  : 'border-slate-200 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {a.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                            {formatDateTime(a.updatedAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {data && tab === 'products' && (
          <>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Live Products</h2>
                <p className="text-xs text-slate-500">
                  Products currently live in every catalog ({data.products.total} products across{' '}
                  {data.products.profilesCount} catalog{data.products.profilesCount === 1 ? '' : 's'};{' '}
                  {data.products.withPhotos} with photos, {data.products.withoutPrice} without a numeric price).
                </p>
              </div>
              <input
                type="search"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search products, company, business..."
                className="input w-full sm:w-72"
                aria-label="Search products"
                data-admin-product-search
              />
            </div>

            <div className="mb-5 flex flex-wrap gap-2">
              {data.products.profiles.map((p) => (
                <Link
                  key={p.id}
                  href={p.catalogPath}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-200 hover:text-indigo-700"
                >
                  <span className="font-semibold">{p.businessName}</span>
                  <span className="text-slate-400">/{p.slug}</span>
                  <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-600">
                    {p.productsCount}
                  </span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              ))}
            </div>

            {filteredProducts.length === 0 ? (
              <div className="card p-10 text-center text-sm text-slate-500">
                {data.products.list.length === 0 ? 'No products in any catalog yet.' : 'No products match your search.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-admin-products>
                {filteredProducts.map((p) => (
                  <div key={p.id} className="card flex gap-3 p-4" data-admin-product-row>
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                      {p.photoUrl ? (
                        <img
                          src={resolveMediaUrl(p.photoUrl)}
                          alt={p.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="h-6 w-6 text-slate-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900" title={p.name}>
                          {p.name}
                        </p>
                        <Link
                          href={p.productPath}
                          className="shrink-0 text-xs font-medium text-indigo-700 hover:underline"
                          title="Open catalog page"
                        >
                          View
                        </Link>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {[p.company, p.category].filter(Boolean).join(' · ') || 'No company/category'}
                      </p>
                      <p className="mt-1.5 text-sm font-semibold text-slate-900">
                        {p.price || (p.rate !== null ? formatMoney(p.rate) : 'Price not set')}
                        {p.mrp && p.mrp !== p.price ? (
                          <span className="ml-2 text-xs font-normal text-slate-400 line-through">{p.mrp}</span>
                        ) : null}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-slate-500" title={p.businessName}>
                        {p.businessName}
                        {p.ownerEmail ? ` · ${p.ownerEmail}` : p.isLegacyProfile ? ' · legacy profile' : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {data && tab === 'orders' && (
          <>
            <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                { label: 'Total Orders', value: data.orders.summary.total, icon: ShoppingBag },
                { label: 'Pending', value: data.orders.summary.pending, icon: Clock },
                { label: 'Total Order Value', value: formatMoney(data.orders.summary.totalValue), icon: BarChart3 },
                { label: 'Pending Value', value: formatMoney(data.orders.summary.pendingValue), icon: AlertCircle },
              ].map((card) => (
                <div key={card.label} className="card p-4" data-admin-order-card={card.label.toLowerCase().replace(/[^a-z]+/g, '-')}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{card.label}</p>
                    <card.icon className="h-4 w-4 shrink-0 text-slate-400" />
                  </div>
                  <p className="mt-1 text-xl font-bold text-slate-900">{card.value}</p>
                </div>
              ))}
            </div>

            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Orders with Customer Details</h2>
                <p className="text-xs text-slate-500">
                  Latest {data.orders.list.length} order{data.orders.list.length === 1 ? '' : 's'} across all catalog
                  owners. Showing {filteredOrders.length} after search.
                </p>
              </div>
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order no, customer, phone, product..."
                className="input w-full sm:w-80"
                aria-label="Search orders"
                data-admin-order-search
              />
            </div>

            {filteredOrders.length === 0 ? (
              <div className="card p-10 text-center text-sm text-slate-500">
                {data.orders.list.length === 0 ? 'No orders yet.' : 'No orders match your search.'}
              </div>
            ) : (
              <div className="space-y-4" data-admin-orders>
                {filteredOrders.map((o) => (
                  <div key={o.id} className="card p-4" data-admin-order-row>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-900">{o.orderNo}</span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              o.status === 'PENDING'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : o.status === 'SALE' || o.status === 'ACCEPTED'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 bg-slate-100 text-slate-700'
                            }`}
                          >
                            {o.statusLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Placed {formatDateTime(o.orderDate || o.createdAt)} · Catalog owner:{' '}
                          {o.ownerEmail || o.ownerId}
                          {o.profileSlug ? ` · /${o.profileSlug}` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-bold text-slate-900">{formatMoney(o.subtotal)}</p>
                        <p className="text-[11px] text-slate-500">
                          {o.totalItems} product{o.totalItems === 1 ? '' : 's'} · {o.totalQuantity} qty
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,300px)_1fr]">
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs" data-admin-order-customer>
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Customer Details
                        </p>
                        <p className="text-sm font-semibold text-slate-900">{o.customerName || '—'}</p>
                        <p className="mt-0.5 text-slate-700">
                          Phone: <span className="font-medium">{o.customerPhone || '—'}</span>
                        </p>
                        <p className="mt-0.5 break-all text-slate-700">
                          Email: <span className="font-medium">{o.customerEmail || '—'}</span>
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap text-slate-700">
                          Address: <span className="font-medium">{o.customerAddress || '—'}</span>
                        </p>
                        {o.note ? (
                          <p className="mt-0.5 whitespace-pre-wrap text-slate-700">
                            Note: <span className="font-medium">{o.note}</span>
                          </p>
                        ) : null}
                        {o.remark ? (
                          <p className="mt-0.5 whitespace-pre-wrap text-slate-700">
                            Remark: <span className="font-medium">{o.remark}</span>
                          </p>
                        ) : null}
                        {o.statusDate ? (
                          <p className="mt-1 text-[11px] text-slate-500">
                            Status updated {formatDateTime(o.statusDate)}
                          </p>
                        ) : null}
                      </div>

                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-[11px] text-slate-500">
                            <tr>
                              <th className="px-3 py-2 font-medium">Item</th>
                              <th className="px-3 py-2 font-medium">Price</th>
                              <th className="px-3 py-2 text-right font-medium">Qty</th>
                              <th className="px-3 py-2 text-right font-medium">Line Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {o.items.map((it) => (
                              <tr key={it.id}>
                                <td className="px-3 py-2">
                                  <div className="font-medium text-slate-900">{it.name}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {[it.company, it.category].filter(Boolean).join(' · ')}
                                    {it.details ? ` — ${it.details}` : ''}
                                  </div>
                                </td>
                                <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                                  {it.unitPrice !== null ? formatMoney(it.unitPrice) : it.priceLabel || '—'}
                                  {it.mrpLabel && it.mrpLabel !== it.priceLabel ? (
                                    <span className="ml-1.5 text-[11px] text-slate-400 line-through">{it.mrpLabel}</span>
                                  ) : null}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold text-slate-900">{it.quantity}</td>
                                <td className="whitespace-nowrap px-3 py-2 text-right text-slate-700">
                                  {it.lineTotal !== null ? formatMoney(it.lineTotal) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {data && tab === 'logins' && (
          <>
            <div className="alert-info mb-6 text-xs" data-admin-logins-note>
              {data.logins.note}
              {data.logins.summary.trackingSince ? (
                <>
                  {' '}
                  <strong>Tracking started:</strong> {formatDateTime(data.logins.summary.trackingSince)}.
                </>
              ) : null}
            </div>

            <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
              {[
                { label: 'Total Logins', value: data.logins.summary.totalLogins },
                { label: 'Unique Users Logged In', value: data.logins.summary.uniqueUsers },
                { label: 'Today Logins', value: data.logins.summary.todayLogins },
                { label: 'Last 7 Days Logins', value: data.logins.summary.last7DaysLogins },
                { label: 'Active Registered Users', value: data.logins.summary.activeAccounts },
              ].map((card) => (
                <div key={card.label} className="card p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{card.label}</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{card.value}</p>
                </div>
              ))}
            </div>

            {/* Clear login records (Owner only) */}
            <section className="card mb-6 p-4" data-admin-clear-section>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Trash2 className="h-4 w-4 text-red-500" /> Clear Login Records
                  </h2>
                  <p className="mt-1 max-w-2xl text-xs text-slate-500">
                    Permanently removes every saved login record for all users. Login tracking keeps working, so future
                    sign-ins will be recorded again from zero.
                  </p>
                </div>
                {data.permissions.canClearLoginRecords ? (
                  <button
                    type="button"
                    onClick={() => {
                      setClearOpen(true);
                      setClearError('');
                      setClearSuccess('');
                    }}
                    disabled={clearing || clearOpen || data.logins.summary.totalLogins === 0}
                    className="btn-secondary btn-sm !border-red-200 !text-red-700 hover:!bg-red-50 disabled:opacity-50"
                    data-admin-clear-logins
                  >
                    <Trash2 className="h-4 w-4" /> Clear all login records
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Only the Owner can clear login records.</span>
                )}
              </div>

              {clearOpen ? (
                <div
                  className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3"
                  data-admin-clear-confirm-panel
                >
                  <p className="text-sm font-semibold text-red-800">
                    Clear {data.logins.summary.totalLogins} login record
                    {data.logins.summary.totalLogins === 1 ? '' : 's'} for all users?
                  </p>
                  <p className="mt-1 text-xs text-red-700">This cannot be undone.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleClearLogins}
                      disabled={clearing}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                      data-admin-clear-confirm
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {clearing ? 'Clearing...' : 'Yes, clear all login records'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setClearOpen(false)}
                      disabled={clearing}
                      className="btn-secondary btn-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}

              {clearError ? (
                <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span>{clearError}</span>
                </div>
              ) : null}
              {clearSuccess ? (
                <div
                  role="status"
                  className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800"
                  data-admin-clear-success
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span>{clearSuccess}</span>
                </div>
              ) : null}
            </section>

            <section className="table-shell mb-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Recent Login Events</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Each row is a real successful sign-in. A token refresh or page load does not count as a new login.
                  </p>
                </div>
                <Link href="/admin/login-records" className="btn-secondary btn-sm">
                  Full login history <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-5 py-3 font-medium text-slate-500">User</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Role</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Login Time</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Method</th>
                      <th className="px-5 py-3 font-medium text-slate-500">IP Address</th>
                      <th className="px-5 py-3 font-medium text-slate-500">Device / Browser</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.logins.recent.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                          No login records yet. The next successful sign-in will appear here.
                        </td>
                      </tr>
                    ) : (
                      data.logins.recent.map((ev) => {
                        const email = ev.user?.email || ev.email || 'Unknown user';
                        const fullName = ev.user?.fullName || ev.fullName || '';
                        const role = ev.user?.role || ev.role || null;
                        return (
                          <tr key={ev.id} className="align-top hover:bg-slate-50" data-admin-login-row>
                            <td className="px-5 py-3">
                              <div className="font-medium text-slate-900">{fullName || email}</div>
                              <div className="break-all text-xs text-slate-500">{email}</div>
                            </td>
                            <td className="px-5 py-3">
                              {role ? (
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${roleBadgeClass(role)}`}
                                >
                                  {role}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-700">
                              {formatDateTime(ev.createdAt)}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                              {ev.method === 'register' ? 'Register (auto login)' : 'Password login'}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-slate-600">
                              {ev.ipAddress || '—'}
                            </td>
                            <td className="max-w-[320px] px-5 py-3 text-xs text-slate-600">
                              {ev.userAgent ? (
                                <span className="block truncate" title={ev.userAgent}>
                                  {ev.userAgent}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
