'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FileEdit,
  RefreshCw,
  Users,
  MousePointerClick,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { formatDateTime } from '@/lib/content-preview';

interface ReportSummary {
  live: number;
  upcoming: number;
  duePending: number;
  livePosts: number;
  failedPosts: number;
  unscheduled: number;
  tracked: number;
}

interface ReportDay {
  date: string;
  scheduled: number;
  published: number;
  livePosts: number;
  failedPosts: number;
  views: number;
  reach: number;
  engagement: number;
  clicks: number;
  leads: number;
}

interface ReportItem {
  id: string;
  title: string;
  status: string;
  day: string;
  dayKey: string;
  bucket: 'live' | 'upcoming' | 'due' | 'other';
  topicTitle: string | null;
  scheduledFor: string | null;
  publishedAt: string | null;
  livePosts: number;
  failedPosts: number;
  totalPlatforms: number;
  views: number;
  reach: number;
  engagement: number;
  clicks: number;
  leads: number;
}

interface ReportResponse {
  summary: ReportSummary;
  days: ReportDay[];
  items: ReportItem[];
  generatedAt?: string;
}

const BUCKETS = [
  { key: 'live', label: 'Live', hint: 'Posts that have been published', tone: 'text-emerald-700', icon: CheckCircle2 },
  { key: 'upcoming', label: 'Upcoming', hint: 'Upcoming scheduled posts', tone: 'text-brand-700', icon: Clock },
  { key: 'due', label: 'Overdue', hint: 'Due time has passed, not live yet', tone: 'text-amber-700', icon: AlertTriangle },
  { key: 'unscheduled', label: 'Unscheduled drafts', hint: 'Drafts without a schedule', tone: 'text-slate-700', icon: FileEdit },
] as const;

const BUCKET_BADGES: Record<string, { label: string; cls: string }> = {
  live: { label: 'Live', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  upcoming: { label: 'Upcoming', cls: 'border-blue-200 bg-blue-50 text-blue-700' },
  due: { label: 'Overdue', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  other: { label: 'Not in report', cls: 'border-slate-200 bg-slate-100 text-slate-700' },
};

function formatDay(date: string): string {
  if (!date) return '—';
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function fmt(n: number): string {
  return Number(n || 0).toLocaleString('en-IN');
}

export default function ScheduleReportPage() {
  const query = useQueryParams();
  const bucketParam = query?.get('bucket') || '';
  const bucket = ['live', 'upcoming', 'due', 'unscheduled'].includes(bucketParam) ? bucketParam : '';

  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<ReportResponse>('/api/content/schedule/report');
      setData(res);
    } catch (err: any) {
      setData(null);
      setError(err.message || 'Could not load the schedule report');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const summary: ReportSummary = data?.summary || {
    live: 0,
    upcoming: 0,
    duePending: 0,
    livePosts: 0,
    failedPosts: 0,
    unscheduled: 0,
    tracked: 0,
  };
  const days = data?.days || [];
  const items = data?.items || [];
  const filteredItems =
    bucket && bucket !== 'unscheduled' ? items.filter((i) => i.bucket === bucket) : items;

  const bucketValue = (key: string): number => {
    if (key === 'live') return summary.live;
    if (key === 'upcoming') return summary.upcoming;
    if (key === 'due') return summary.duePending;
    return summary.unscheduled;
  };

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sm text-slate-500">
              <Link href="/content" className="hover:text-brand-700">Content</Link>
              <span>/</span>
              <Link href="/schedule" className="hover:text-brand-700">Schedule</Link>
              <span>/</span>
              <span className="text-slate-700">Report</span>
            </div>
            <span className="eyebrow">Schedule report</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <BarChart3 className="h-6 w-6 text-brand-600" /> Day-wise Schedule Report
            </h1>
            <p className="page-subtitle max-w-3xl">
              How many posts went out each day, how many went live, how many failed, how many views came in, and how
              many leads/orders arrived — all in one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/schedule" className="btn-secondary btn-sm">
              <ArrowLeft className="h-4 w-4" /> Schedule
            </Link>
            <button type="button" onClick={load} disabled={loading} className="btn-primary btn-sm">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="alert-error mb-5" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={load} className="font-semibold underline">
              Retry
            </button>
          </div>
        )}

        {/* Clickable summary cards */}
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {BUCKETS.map((b) => {
            const Icon = b.icon;
            const active = bucket === b.key;
            return (
              <Link
                key={b.key}
                href={active ? '/schedule/report' : `/schedule/report?bucket=${b.key}`}
                data-report-bucket={b.key}
                className={`card p-4 transition ${
                  active
                    ? 'border-brand-300 bg-brand-50/60 ring-2 ring-brand-200'
                    : 'hover:border-brand-300 hover:bg-brand-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{b.label}</p>
                  <Icon className={`h-4 w-4 shrink-0 ${b.tone}`} />
                </div>
                <p className={`mt-1 font-display text-2xl font-extrabold ${b.tone}`}>
                  {loading && !data ? '—' : fmt(bucketValue(b.key))}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">{b.hint}</p>
              </Link>
            );
          })}
        </div>

        {/* Platform-level live/failed counts */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Live platform posts</p>
            <p className="mt-0.5 font-display text-xl font-extrabold text-emerald-700">
              {loading && !data ? '—' : fmt(summary.livePosts)}
            </p>
            <p className="text-[11px] text-slate-500">Live on Facebook + Instagram</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Failed publishes</p>
            <p className="mt-0.5 font-display text-xl font-extrabold text-red-700">
              {loading && !data ? '—' : fmt(summary.failedPosts)}
            </p>
            <p className="text-[11px] text-slate-500">Rejected by the provider</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total tracked items</p>
            <p className="mt-0.5 font-display text-xl font-extrabold text-slate-900">
              {loading && !data ? '—' : fmt(summary.tracked)}
            </p>
            <p className="text-[11px] text-slate-500">Items with a schedule or publish date</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Report updated</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-800">
              {data?.generatedAt ? formatDateTime(data.generatedAt) : '—'}
            </p>
            <p className="text-[11px] text-slate-500">Latest data refresh</p>
          </div>
        </div>

        {/* Day-wise table */}
        <section className="mb-8">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Day-wise report</h2>
              <p className="text-xs text-slate-500">
                Scheduled posts, posts that went live, failed publishes, views, and leads/orders for each day.
              </p>
            </div>
          </div>
          <div className="table-shell">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" data-report-days-table>
                <thead className="border-b border-slate-100 bg-slate-50/80">
                  <tr>
                    <th className="th">Day (IST)</th>
                    <th className="th text-right">Scheduled</th>
                    <th className="th text-right">Published</th>
                    <th className="th text-right">Live posts</th>
                    <th className="th text-right">Failed</th>
                    <th className="th text-right">Views</th>
                    <th className="th text-right">Reach</th>
                    <th className="th text-right">Engagement</th>
                    <th className="th text-right">Clicks / Visits</th>
                    <th className="th text-right">Leads / Orders</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && days.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-6 py-10 text-center text-sm text-slate-500">
                        Loading report...
                      </td>
                    </tr>
                  )}
                  {!loading && days.length === 0 && (
                    <tr>
                      <td colSpan={10} className="px-6 py-10 text-center text-sm text-slate-500">
                        There are no scheduled or published posts yet — once content is scheduled or published, the
                        day-wise report will appear here.
                      </td>
                    </tr>
                  )}
                  {days.map((d) => (
                    <tr key={d.date} className="transition hover:bg-slate-50/70" data-report-day={d.date}>
                      <td className="td whitespace-nowrap font-semibold text-slate-900">{formatDay(d.date)}</td>
                      <td className="td text-right text-slate-700">{fmt(d.scheduled)}</td>
                      <td className="td text-right font-semibold text-emerald-700">{fmt(d.published)}</td>
                      <td className="td text-right text-slate-700">{fmt(d.livePosts)}</td>
                      <td className={`td text-right ${d.failedPosts > 0 ? 'font-semibold text-red-700' : 'text-slate-500'}`}>
                        {fmt(d.failedPosts)}
                      </td>
                      <td className="td text-right text-slate-700">{fmt(d.views)}</td>
                      <td className="td text-right text-slate-700">{fmt(d.reach)}</td>
                      <td className="td text-right text-slate-700">{fmt(d.engagement)}</td>
                      <td className="td text-right text-slate-700">{fmt(d.clicks)}</td>
                      <td className="td text-right text-slate-700">{fmt(d.leads)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Views / reach / clicks are shown only when Meta insights have been synced (via{' '}
            <Link href="/analytics" className="font-semibold text-brand-700 hover:underline">
              Sync metrics
            </Link>{' '}
            on the Analytics page). Leads/orders are counted only when a lead is attributed to a post — otherwise 0,
            never fake data.
          </p>
        </section>

        {/* Content-wise list */}
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {bucket && bucket !== 'unscheduled'
                  ? `Posts — ${BUCKETS.find((b) => b.key === bucket)?.label}`
                  : 'All tracked posts'}
              </h2>
              <p className="text-xs text-slate-500">
                {bucket ? (
                  <>
                    A bucket filter is active.{' '}
                    <Link href="/schedule/report" className="font-semibold text-brand-700 hover:underline">
                      Clear filter
                    </Link>
                  </>
                ) : (
                  'Open any post to view its preview, edit it, or check its publish status.'
                )}
              </p>
            </div>
          </div>

          {bucket === 'unscheduled' ? (
            <div className="card p-8 text-center">
              <FileEdit className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                {fmt(summary.unscheduled)} unscheduled draft{summary.unscheduled === 1 ? '' : 's'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Unscheduled drafts have no time set, so they do not appear in any day&apos;s report. To schedule them, go
                to the &ldquo;Unscheduled drafts&rdquo; section on the Schedule page.
              </p>
              <Link href="/schedule" className="btn-primary btn-sm mt-4">
                <CalendarClock className="h-4 w-4" /> Open Schedule page
              </Link>
            </div>
          ) : (
            <div className="table-shell">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm" data-report-items-table>
                  <thead className="border-b border-slate-100 bg-slate-50/80">
                    <tr>
                      <th className="th">Post</th>
                      <th className="th">Day</th>
                      <th className="th">Status</th>
                      <th className="th text-right">Live / Failed posts</th>
                      <th className="th text-right">Views</th>
                      <th className="th text-right">Reach</th>
                      <th className="th text-right">Clicks</th>
                      <th className="th text-right">Leads / Orders</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading && items.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-6 py-10 text-center text-sm text-slate-500">
                          Loading posts...
                        </td>
                      </tr>
                    )}
                    {!loading && filteredItems.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-6 py-10 text-center text-sm text-slate-500">
                          {bucket
                            ? 'There are no posts in this bucket yet.'
                            : 'There are no scheduled or published posts yet.'}{' '}
                          <Link href="/content/items" className="font-semibold text-brand-700 hover:underline">
                            Open content library
                          </Link>
                          .
                        </td>
                      </tr>
                    )}
                    {filteredItems.map((it) => {
                      const badge = BUCKET_BADGES[it.bucket] || BUCKET_BADGES.other;
                      const when = it.publishedAt || it.scheduledFor;
                      return (
                        <tr key={it.id} className="align-top transition hover:bg-slate-50/70" data-report-item={it.id}>
                          <td className="td max-w-[340px]">
                            <Link
                              href={`/content/items/${it.id}`}
                              className="font-semibold text-slate-900 hover:text-brand-700"
                            >
                              {it.title}
                            </Link>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {it.topicTitle ? `Topic: ${it.topicTitle}` : 'Standalone content'}
                            </div>
                          </td>
                          <td className="td whitespace-nowrap text-xs text-slate-600">
                            {formatDay(it.dayKey)}
                            {when && <div className="text-[11px] text-slate-400">{formatDateTime(when)}</div>}
                          </td>
                          <td className="td">
                            <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <div className="mt-0.5 text-[10px] text-slate-400">{it.status}</div>
                          </td>
                          <td className="td whitespace-nowrap text-right text-xs">
                            <span className="font-semibold text-emerald-700">{fmt(it.livePosts)}</span>
                            <span className="text-slate-400"> / </span>
                            <span className={it.failedPosts > 0 ? 'font-semibold text-red-700' : 'text-slate-500'}>
                              {fmt(it.failedPosts)}
                            </span>
                          </td>
                          <td className="td text-right text-slate-700">{fmt(it.views)}</td>
                          <td className="td text-right text-slate-700">{fmt(it.reach)}</td>
                          <td className="td text-right text-slate-700">{fmt(it.clicks)}</td>
                          <td className="td text-right text-slate-700">{fmt(it.leads)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5" /> Views: latest synced Meta insights
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> Reach: unique accounts reached
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MousePointerClick className="h-3.5 w-3.5" /> Clicks / visits: link clicks from Meta insights
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
