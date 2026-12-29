'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  BarChart3,
  PieChart as PieChartIcon,
  Clock,
  FileText,
  RefreshCw,
  Phone,
  TrendingUp,
  DollarSign,
  Users,
  Eye,
  ExternalLink,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  MousePointerClick,
  Mail,
  Send,
  Heart,
  MessageCircle,
  Share2,
  Bookmark,
} from 'lucide-react';
import { api } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';
import { formatDateTime } from '@/lib/content-preview';
import { PlatformBadge } from '@/components/content/PlatformPreview';

interface AnalyticsSummary {
  totalContent: number;
  published: number;
  pending: number;
  scheduled?: number;
  drafts: number;
  views: number;
  liveViews?: number;
  visits?: number;
  reach: number;
  engagement: number;
  clicks: number;
  ctr: number;
  leads?: number;
  adSpendCents: number;
  adSpendInr: number;
  conversions: number;
  costPerConversionCents: number;
  cplCents: number;
  cplInr: number;
  lastMetricsSyncAt?: string | null;
}

interface PlatformComparison {
  platform: string;
  views: number;
  liveViews?: number;
  reach: number;
  engagement: number;
  clicks: number;
  visits?: number;
  ctr: number;
  leads?: number;
  adSpendCents: number;
  conversions: number;
  cplCents: number;
}

interface TopicPerformance {
  topicId: string;
  topicTitle: string;
  category: string;
  contentCount: number;
  publishedCount: number;
  totalViews: number;
  totalEngagement: number;
  totalReach: number;
  avgCtr: number;
}

interface WeeklyReportData {
  period: { startDate: string; endDate: string };
  summary: AnalyticsSummary;
  platformComparison: PlatformComparison[];
  topicPerformance: TopicPerformance[];
  publishedThisWeek: number;
  totalReach: number;
  totalEngagement: number;
  totalAdSpendCents: number;
  totalAdSpendInr: number;
  bestPerformingTopics?: TopicPerformance[];
  generatedAt: string;
}

interface PostWiseRow {
  publishedContentId: string;
  contentItemId: string;
  title: string;
  topicTitle: string | null;
  platform: string;
  externalPostId: string | null;
  externalUrl: string | null;
  publishedAt: string | null;
  accountName: string | null;
  views: number;
  liveViews: number;
  reach: number;
  engagement: number;
  clicks: number;
  visits: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  ctr: number;
  leads: number;
  hasMetrics: boolean;
  metricDate: string | null;
}

interface PostWisePerformance {
  posts: PostWiseRow[];
  totals: {
    posts: number;
    views: number;
    liveViews: number;
    reach: number;
    engagement: number;
    clicks: number;
    visits: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    leads: number;
    lastSyncedAt: string | null;
  };
  generatedAt: string;
}

interface SyncPostResult {
  publishedContentId: string;
  contentItemId?: string;
  title?: string;
  platform: string;
  externalPostId?: string;
  ok: boolean;
  warnings?: string[];
  error?: string;
  metrics?: Record<string, any>;
}

interface SyncResult {
  ok: boolean;
  synced: boolean;
  syncedAt: string;
  postsProcessed: number;
  postsSucceeded: number;
  postsFailed: number;
  accounts?: Array<{ id: string; platform: string; accountName?: string | null }>;
  results?: SyncPostResult[];
  errors?: Array<{ publishedContentId?: string; platform?: string; externalPostId?: string; title?: string; error: string }>;
  message: string;
}

type SectionKey = 'summary' | 'platforms' | 'topics' | 'weekly' | 'postWise';

const SECTION_LABELS: Record<SectionKey, string> = {
  summary: 'Summary totals',
  platforms: 'Platform comparison',
  topics: 'Topic performance',
  weekly: 'Weekly report',
  postWise: 'Post-wise performance',
};

const PLATFORM_COLORS: Record<string, string> = {
  facebook: 'bg-[#1877F2]',
  instagram: 'bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600',
};
const LIVE_PLATFORMS = ['facebook', 'instagram'];

function errorMessage(reason: any): string {
  return reason?.message || reason?.error || 'Request failed';
}

function SectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="alert-error mb-4" role="alert">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="flex-1">{message}</span>
      <button type="button" onClick={onRetry} className="shrink-0 font-semibold underline">
        Retry
      </button>
    </div>
  );
}

function EmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-6 py-8 text-center text-sm text-slate-500">
        {children}
      </td>
    </tr>
  );
}

export default function AnalyticsPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [platforms, setPlatforms] = useState<PlatformComparison[]>([]);
  const [topics, setTopics] = useState<TopicPerformance[]>([]);
  const [weeklyReport, setWeeklyReport] = useState<WeeklyReportData | null>(null);
  const [postWise, setPostWise] = useState<PostWisePerformance | null>(null);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<SectionKey, string>>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [canSync, setCanSync] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [syncError, setSyncError] = useState('');

  useEffect(() => {
    setCanSync(isAdminOrOwner());
  }, []);

  const loadAll = useCallback(async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);
    setError('');

    const [sumRes, platRes, topicRes, reportRes, postRes] = await Promise.allSettled([
      api.get<AnalyticsSummary>('/api/analytics/summary'),
      api.get<{ comparison?: PlatformComparison[] }>('/api/analytics/platform-comparison'),
      api.get<{ topics?: TopicPerformance[] }>('/api/analytics/topics'),
      api.get<WeeklyReportData>('/api/analytics/weekly-report'),
      api.get<PostWisePerformance>('/api/analytics/post-wise'),
    ]);

    const errs: Partial<Record<SectionKey, string>> = {};
    if (sumRes.status === 'fulfilled') setSummary(sumRes.value);
    else {
      errs.summary = errorMessage(sumRes.reason);
      setError(errorMessage(sumRes.reason));
    }

    if (platRes.status === 'fulfilled') setPlatforms(platRes.value?.comparison || []);
    else {
      setPlatforms([]);
      errs.platforms = errorMessage(platRes.reason);
    }

    if (topicRes.status === 'fulfilled') setTopics(topicRes.value?.topics || []);
    else {
      setTopics([]);
      errs.topics = errorMessage(topicRes.reason);
    }

    if (reportRes.status === 'fulfilled') setWeeklyReport(reportRes.value);
    else {
      setWeeklyReport(null);
      errs.weekly = errorMessage(reportRes.reason);
    }

    if (postRes.status === 'fulfilled') setPostWise(postRes.value);
    else {
      setPostWise(null);
      errs.postWise = errorMessage(postRes.reason);
    }

    setSectionErrors(errs);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadAll(true);
  }, [loadAll]);

  const syncMetrics = async () => {
    setSyncBusy(true);
    setSyncError('');
    setSyncResult(null);
    try {
      const res = await api.post<SyncResult>('/api/analytics/sync-metrics');
      setSyncResult(res);
      await loadAll();
    } catch (err: any) {
      setSyncError(err.message || 'Failed to sync Meta metrics');
    } finally {
      setSyncBusy(false);
    }
  };

  const formatCurrency = (cents: number) => `₹${(Number(cents || 0) / 100).toLocaleString('en-IN')}`;
  const formatNumber = (n: number) => Number(n || 0).toLocaleString('en-IN');

  const fbIgPlatforms = platforms.filter((p) => LIVE_PLATFORMS.includes(String(p.platform).toLowerCase()));
  const posts = postWise?.posts || [];
  const totals = postWise?.totals;
  const anyMetrics = posts.some((p) => p.hasMetrics);
  const liveViews = summary?.liveViews ?? 0;
  const visits = summary?.visits ?? summary?.clicks ?? 0;
  const leads = summary?.leads ?? 0;
  const anyError = Object.values(sectionErrors).some(Boolean);

  const syncFailures =
    syncResult?.errors && syncResult.errors.length > 0
      ? syncResult.errors
      : (syncResult?.results || [])
          .filter((r) => !r.ok)
          .map((r) => ({
            publishedContentId: r.publishedContentId,
            platform: r.platform,
            externalPostId: r.externalPostId,
            title: r.title,
            error: r.error || 'Failed to fetch insights',
          }));

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Insights</span>
            <h1 className="page-title mt-1">Marketing Analytics</h1>
            <p className="page-subtitle max-w-3xl">
              Combined real data from Facebook and Instagram — total views, live views, visits (link clicks), reach,
              engagement, leads, and post-wise performance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadAll()}
              disabled={loading || refreshing}
              className="btn-secondary btn-sm"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canSync && (
              <button
                type="button"
                onClick={syncMetrics}
                disabled={syncBusy}
                data-sync-metrics
                className="btn-primary btn-sm"
                title="Sync real insights for live Facebook/Instagram posts from the Meta Graph API (read-only)"
              >
                {syncBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <TrendingUp className="h-4 w-4" />}
                {syncBusy ? 'Syncing metrics...' : 'Sync Meta metrics'}
              </button>
            )}
            <button
              type="button"
              onClick={() => router.push('/analytics/weekly-report')}
              className="btn-secondary btn-sm"
            >
              <FileText className="h-4 w-4" /> Weekly Report
            </button>
          </div>
        </div>

        {/* Sync result — honest status + provider errors */}
        {syncError && (
          <div className="alert-error mb-5" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Failed to sync metrics: {syncError}
            </span>
          </div>
        )}
        {syncResult && (
          <div
            className={`mb-5 rounded-xl border p-4 ${
              syncResult.ok
                ? 'border-emerald-200 bg-emerald-50'
                : syncResult.synced
                  ? 'border-amber-200 bg-amber-50'
                  : 'border-red-200 bg-red-50'
            }`}
            role="status"
            data-sync-result
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                {syncResult.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                )}
                <div>
                  <p className="text-sm font-semibold text-slate-900">{syncResult.message}</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Processed {syncResult.postsProcessed} post(s) · Synced {syncResult.postsSucceeded} · Failed{' '}
                    {syncResult.postsFailed} · {formatDateTime(syncResult.syncedAt)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSyncResult(null)}
                className="text-xs font-semibold text-slate-600 hover:underline"
              >
                Dismiss
              </button>
            </div>
            {syncFailures.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
                {syncFailures.map((f, idx) => (
                  <li key={`${f.publishedContentId || idx}-${idx}`} className="flex items-start gap-1.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
                    <span>
                      <strong className="capitalize">{f.platform}</strong>
                      {f.title ? ` — ${f.title}` : ''}: {f.error}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {(syncResult.results || []).some((r) => (r.warnings || []).length > 0) && (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                  View provider warnings
                </summary>
                <ul className="mt-1 space-y-1 text-[11px] text-slate-600">
                  {(syncResult.results || [])
                    .filter((r) => (r.warnings || []).length > 0)
                    .map((r, idx) => (
                      <li key={`${r.publishedContentId}-${idx}`}>
                        <strong className="capitalize">{r.platform}</strong> — {r.title || r.externalPostId}:{' '}
                        {(r.warnings || []).join(' · ')}
                      </li>
                    ))}
                </ul>
              </details>
            )}
          </div>
        )}

        {anyError && !loading && (
          <div className="alert-error mb-5" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">
              Some sections failed to load:{' '}
              {Object.keys(sectionErrors).map((k) => SECTION_LABELS[k as SectionKey]).join(', ')}. The rest of the data
              is shown below.
            </span>
            <button type="button" onClick={() => loadAll()} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-brand-500" />
          </div>
        ) : !summary ? (
          <div className="card p-10 text-center">
            <p className="text-sm font-medium text-slate-900">Could not load analytics</p>
            <p className="mt-1 text-sm text-slate-600">{error || 'The analytics service did not return a summary.'}</p>
            <button type="button" onClick={() => loadAll(true)} className="btn-primary btn-sm mt-4">
              <RefreshCw className="h-4 w-4" /> Retry
            </button>
          </div>
        ) : (
          <>
            {sectionErrors.summary && <SectionError message={`Summary: ${sectionErrors.summary}`} onRetry={() => loadAll()} />}

            {/* Content counts */}
            <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard
                title="Total Content"
                value={formatNumber(summary.totalContent)}
                icon={FileText}
                color="bg-brand-50 text-brand-600 border-brand-200"
              />
              <StatCard
                title="Published"
                value={formatNumber(summary.published)}
                icon={TrendingUp}
                color="bg-emerald-50 text-emerald-600 border-emerald-200"
              />
              <StatCard
                title="Scheduled"
                value={formatNumber(summary.scheduled ?? 0)}
                icon={Clock}
                color="bg-amber-50 text-amber-600 border-amber-200"
              />
              <StatCard
                title="Drafts"
                value={formatNumber(summary.drafts)}
                icon={FileText}
                color="bg-slate-50 text-slate-600 border-slate-200"
              />
            </div>

            {/* Combined social totals */}
            <section className="mb-8" data-analytics-section="totals">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Combined Totals — Facebook + Instagram
                  </h2>
                  <p className="text-xs text-slate-500">
                    Synced data for the last 30 days. Live views = views on live published posts; Visits = link clicks.
                  </p>
                </div>
                {summary.lastMetricsSyncAt && (
                  <span className="text-[11px] font-medium text-slate-500">
                    Last metrics sync: {formatDateTime(summary.lastMetricsSyncAt)}
                  </span>
                )}
              </div>

              {summary.views === 0 && !summary.lastMetricsSyncAt && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-xs text-slate-700">
                  <span>
                    No Meta insights have been synced yet — so views, live views, and visits show 0. These are filled
                    only from real synced data, never dummy numbers.
                  </span>
                  {canSync && (
                    <button type="button" onClick={syncMetrics} disabled={syncBusy} className="btn-primary btn-sm">
                      {syncBusy ? 'Syncing...' : 'Sync Meta metrics'}
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatCard
                  title="Total Views"
                  value={formatNumber(summary.views)}
                  icon={Eye}
                  color="bg-indigo-50 text-indigo-600 border-indigo-200"
                  testId="views"
                />
                <StatCard
                  title="Live Views"
                  value={formatNumber(liveViews)}
                  icon={TrendingUp}
                  color="bg-sky-50 text-sky-600 border-sky-200"
                  testId="live-views"
                />
                <StatCard
                  title="Visits / Link Clicks"
                  value={formatNumber(visits)}
                  icon={MousePointerClick}
                  color="bg-cyan-50 text-cyan-600 border-cyan-200"
                  testId="visits"
                />
                <StatCard
                  title="CTR"
                  value={`${Number(summary.ctr || 0).toFixed(1)}%`}
                  icon={PieChartIcon}
                  color="bg-orange-50 text-orange-600 border-orange-200"
                  testId="ctr"
                />
                <StatCard
                  title="Reach"
                  value={formatNumber(summary.reach)}
                  icon={Users}
                  color="bg-purple-50 text-purple-600 border-purple-200"
                  testId="reach"
                />
                <StatCard
                  title="Engagement"
                  value={formatNumber(summary.engagement)}
                  icon={BarChart3}
                  color="bg-rose-50 text-rose-600 border-rose-200"
                  testId="engagement"
                />
                <StatCard
                  title="Leads / Orders"
                  value={formatNumber(leads)}
                  icon={Phone}
                  color="bg-emerald-50 text-emerald-600 border-emerald-200"
                  testId="leads"
                />
                <StatCard
                  title="Live Posts"
                  value={formatNumber(totals?.posts ?? posts.length)}
                  icon={Send}
                  color="bg-brand-50 text-brand-600 border-brand-200"
                  testId="live-posts"
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Visits = link clicks from Meta insights; if link clicks are not available for a post, this shows 0.
                Leads/Orders are counted only from leads captured in the CRM and attributed to a post.
              </p>
            </section>

            {/* Ads totals (kept from earlier analytics scope) */}
            <section className="mb-8" data-analytics-section="ads">
              <h2 className="mb-3 font-display text-lg font-bold text-slate-900">Ads Performance</h2>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatCard
                  title="Ad Spend"
                  value={formatCurrency(summary.adSpendCents)}
                  icon={DollarSign}
                  color="bg-red-50 text-red-600 border-red-200"
                />
                <StatCard
                  title="Conversions"
                  value={formatNumber(summary.conversions)}
                  icon={TrendingUp}
                  color="bg-emerald-50 text-emerald-600 border-emerald-200"
                />
                <StatCard
                  title="Cost per Lead"
                  value={formatCurrency(summary.cplCents)}
                  icon={Mail}
                  color="bg-indigo-50 text-indigo-600 border-indigo-200"
                />
                <StatCard
                  title="Cost per Conversion"
                  value={formatCurrency(summary.costPerConversionCents)}
                  icon={DollarSign}
                  color="bg-cyan-50 text-cyan-600 border-cyan-200"
                />
              </div>
            </section>

            {/* Post-wise performance */}
            <section className="mb-8" data-analytics-section="post-wise">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">Post-wise Performance</h2>
                  <p className="text-xs text-slate-500">
                    Real views, live views, visits, engagement, and leads for each live Facebook / Instagram post.
                  </p>
                </div>
                {totals?.lastSyncedAt && (
                  <span className="text-[11px] font-medium text-slate-500">
                    Last synced: {formatDateTime(totals.lastSyncedAt)}
                  </span>
                )}
              </div>
              {sectionErrors.postWise && (
                <SectionError message={`Post-wise performance: ${sectionErrors.postWise}`} onRetry={() => loadAll()} />
              )}
              <div className="table-shell">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm" data-post-wise-table>
                    <thead className="border-b border-slate-100 bg-slate-50/80">
                      <tr>
                        <th className="th">Post</th>
                        <th className="th">Published</th>
                        <th className="th text-right">Views</th>
                        <th className="th text-right">Live Views</th>
                        <th className="th text-right">Reach</th>
                        <th className="th text-right">Engagement</th>
                        <th className="th text-right">Likes</th>
                        <th className="th text-right">Comments</th>
                        <th className="th text-right">Shares</th>
                        <th className="th text-right">Visits / Clicks</th>
                        <th className="th text-right">Leads</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {posts.length === 0 && (
                        <EmptyRow colSpan={11}>
                          {postWise
                            ? 'There are no live Facebook / Instagram posts yet. Once posts are published, post-wise views and visits will appear here.'
                            : 'Post-wise data failed to load.'}
                        </EmptyRow>
                      )}
                      {posts.map((p) => (
                        <tr key={p.publishedContentId} className="transition hover:bg-slate-50/70" data-post-row={p.publishedContentId}>
                          <td className="td min-w-[220px] max-w-[320px]">
                            <div className="flex items-start gap-2">
                              <PlatformBadge platform={p.platform} size="sm" />
                              <div className="min-w-0">
                                <Link
                                  href={`/content/items/${p.contentItemId}`}
                                  className="font-semibold text-slate-900 hover:text-brand-700"
                                >
                                  {p.title}
                                </Link>
                                <div className="mt-0.5 text-[11px] text-slate-500">
                                  {p.platform === 'instagram' ? 'Instagram' : 'Facebook'}
                                  {p.accountName ? ` · ${p.accountName}` : ''}
                                  {p.topicTitle ? ` · ${p.topicTitle}` : ''}
                                </div>
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  {p.hasMetrics
                                    ? `Metrics synced ${formatDateTime(p.metricDate)}`
                                    : 'Metrics not synced yet'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="td whitespace-nowrap text-xs text-slate-600">
                            {p.publishedAt ? formatDateTime(p.publishedAt) : '—'}
                            {p.externalUrl && (
                              <div className="mt-1">
                                <a
                                  href={p.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
                                >
                                  Live post <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            )}
                          </td>
                          <td className="td text-right font-semibold text-slate-900">{formatNumber(p.views)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.liveViews)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.reach)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.engagement)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.likes)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.comments)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.shares)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.visits ?? p.clicks)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.leads)}</td>
                        </tr>
                      ))}
                    </tbody>
                    {posts.length > 0 && totals && (
                      <tfoot className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-900">
                        <tr>
                          <td className="td" colSpan={2}>
                            Combined total ({posts.length} live post{posts.length === 1 ? '' : 's'})
                          </td>
                          <td className="td text-right">{formatNumber(totals.views)}</td>
                          <td className="td text-right">{formatNumber(totals.liveViews)}</td>
                          <td className="td text-right">{formatNumber(totals.reach)}</td>
                          <td className="td text-right">{formatNumber(totals.engagement)}</td>
                          <td className="td text-right">{formatNumber(totals.likes)}</td>
                          <td className="td text-right">{formatNumber(totals.comments)}</td>
                          <td className="td text-right">{formatNumber(totals.shares)}</td>
                          <td className="td text-right">{formatNumber(totals.visits ?? totals.clicks)}</td>
                          <td className="td text-right">{formatNumber(totals.leads)}</td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Heart className="h-3 w-3" /> Likes
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessageCircle className="h-3 w-3" /> Comments
                </span>
                <span className="inline-flex items-center gap-1">
                  <Share2 className="h-3 w-3" /> Shares
                </span>
                <span className="inline-flex items-center gap-1">
                  <Bookmark className="h-3 w-3" /> Saves (Instagram)
                </span>
                {!anyMetrics && posts.length > 0 && (
                  <span className="font-medium text-amber-700">
                    Metrics for these posts have not been synced yet — click &ldquo;Sync Meta metrics&rdquo;.
                  </span>
                )}
              </div>
            </section>

            {/* Platform Comparison */}
            <section className="mb-8" data-analytics-section="platforms">
              <div className="mb-3">
                <h2 className="font-display text-lg font-bold text-slate-900">Platform Comparison</h2>
                <p className="text-xs text-slate-500">Real side-by-side performance for Facebook and Instagram.</p>
              </div>
              {sectionErrors.platforms && (
                <SectionError message={`Platform comparison: ${sectionErrors.platforms}`} onRetry={() => loadAll()} />
              )}
              <div className="table-shell">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/80">
                      <tr>
                        <th className="th">Platform</th>
                        <th className="th text-right">Views</th>
                        <th className="th text-right">Live Views</th>
                        <th className="th text-right">Reach</th>
                        <th className="th text-right">Engagement</th>
                        <th className="th text-right">Clicks</th>
                        <th className="th text-right">Visits</th>
                        <th className="th text-right">CTR</th>
                        <th className="th text-right">Leads</th>
                        <th className="th text-right">Ad Spend</th>
                        <th className="th text-right">CPL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {fbIgPlatforms.map((p) => (
                        <tr key={p.platform} className="transition hover:bg-slate-50/70">
                          <td className="td">
                            <div className="flex items-center gap-2">
                              <span className={`h-2 w-2 rounded-full ${PLATFORM_COLORS[p.platform] || 'bg-slate-400'}`} />
                              <span className="font-medium capitalize text-slate-900">{p.platform}</span>
                            </div>
                          </td>
                          <td className="td text-right text-slate-700">{formatNumber(p.views)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.liveViews ?? 0)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.reach)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.engagement)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.clicks)}</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.visits ?? p.clicks)}</td>
                          <td className="td text-right text-slate-700">{Number(p.ctr || 0).toFixed(1)}%</td>
                          <td className="td text-right text-slate-700">{formatNumber(p.leads ?? 0)}</td>
                          <td className="td text-right text-slate-700">{formatCurrency(p.adSpendCents)}</td>
                          <td className="td text-right text-slate-700">{formatCurrency(p.cplCents)}</td>
                        </tr>
                      ))}
                      {fbIgPlatforms.length === 0 && (
                        <EmptyRow colSpan={11}>
                          No platform data found. After publishing posts, click &ldquo;Sync Meta metrics&rdquo;.
                        </EmptyRow>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* Best Performing Topics */}
            <section className="mb-8" data-analytics-section="topics">
              <div className="mb-3">
                <h2 className="font-display text-lg font-bold text-slate-900">Best Performing Topics</h2>
                <p className="text-xs text-slate-500">Views and engagement by topic (last 30 days).</p>
              </div>
              {sectionErrors.topics && (
                <SectionError message={`Topic performance: ${sectionErrors.topics}`} onRetry={() => loadAll()} />
              )}
              <div className="table-shell">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/80">
                      <tr>
                        <th className="th">Topic</th>
                        <th className="th text-right">Category</th>
                        <th className="th text-right">Content</th>
                        <th className="th text-right">Published</th>
                        <th className="th text-right">Views</th>
                        <th className="th text-right">Engagement</th>
                        <th className="th text-right">Avg CTR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topics.map((t) => (
                        <tr key={t.topicId} className="transition hover:bg-slate-50/70">
                          <td className="td font-medium text-slate-900">{t.topicTitle}</td>
                          <td className="td text-right capitalize text-slate-600">{t.category.replace(/_/g, ' ')}</td>
                          <td className="td text-right text-slate-600">{t.contentCount}</td>
                          <td className="td text-right text-slate-600">{t.publishedCount}</td>
                          <td className="td text-right text-slate-600">{formatNumber(t.totalViews)}</td>
                          <td className="td text-right text-slate-600">{formatNumber(t.totalEngagement)}</td>
                          <td className="td text-right text-slate-600">{Number(t.avgCtr || 0).toFixed(1)}%</td>
                        </tr>
                      ))}
                      {topics.length === 0 && (
                        <EmptyRow colSpan={7}>
                          No topic performance data yet. Publish content from a topic and sync metrics.
                        </EmptyRow>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* Weekly Report Card */}
            <section className="mb-8" data-analytics-section="weekly">
              {sectionErrors.weekly && (
                <SectionError message={`Weekly report: ${sectionErrors.weekly}`} onRetry={() => loadAll()} />
              )}
              <div className="card p-6">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
                    <Clock className="h-5 w-5 text-brand-600" /> Weekly Report
                  </h2>
                  <button
                    type="button"
                    onClick={() => router.push('/analytics/weekly-report')}
                    className="btn-primary btn-sm"
                  >
                    View Full Report <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                {!weeklyReport ? (
                  <p className="text-sm text-slate-500">Could not load the weekly report.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-xs font-medium uppercase text-slate-500">Period</p>
                        <p className="text-sm font-semibold text-slate-900">
                          {weeklyReport.period.startDate.slice(0, 10)} to {weeklyReport.period.endDate.slice(0, 10)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-xs font-medium uppercase text-slate-500">Published This Week</p>
                        <p className="text-lg font-semibold text-slate-900">{weeklyReport.publishedThisWeek}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-xs font-medium uppercase text-slate-500">Weekly Ad Spend</p>
                        <p className="text-lg font-semibold text-slate-900">
                          {formatCurrency(weeklyReport.totalAdSpendCents || 0)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-slate-600">
                      <span>
                        Best performing topic this week:{' '}
                        <strong className="text-slate-900">
                          {weeklyReport.bestPerformingTopics?.[0]?.topicTitle || '—'}
                        </strong>
                      </span>
                      <span>
                        This week views: <strong className="text-slate-900">{formatNumber(weeklyReport.summary.views)}</strong>
                      </span>
                      <span>
                        This week visits: <strong className="text-slate-900">{formatNumber(weeklyReport.summary.visits ?? weeklyReport.summary.clicks)}</strong>
                      </span>
                    </div>
                  </>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  color,
  testId,
}: {
  title: string;
  value: number | string;
  icon: any;
  color: string;
  testId?: string;
}) {
  return (
    <div className="card p-5" data-analytics-card={testId}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</p>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${color}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2 font-display text-2xl font-extrabold text-slate-900">{value}</p>
    </div>
  );
}
