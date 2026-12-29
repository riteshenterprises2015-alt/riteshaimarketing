'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  FolderOpen,
  ListChecks,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Share2,
  PenLine,
  Search,
  Layers,
  Inbox,
  ArrowRight,
  Pencil,
  Trash2,
  CalendarClock,
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatLabel, statusInfo } from '@/lib/content-options';
import { formatDateTime } from '@/lib/content-preview';

interface Stat {
  title: string;
  value: number;
}

interface RecentItem {
  id: string;
  title: string;
  format: string;
  status: string;
  updatedAt: string;
  topic?: { id: string; title: string } | null;
  versions?: Array<{ versionNumber: number }>;
}

interface TopicOverviewItem {
  id: string;
  title: string;
  status: string;
  format: string;
  updatedAt: string;
}

interface TopicOverview {
  id: string;
  title: string;
  category: string;
  description?: string | null;
  contentCount: number;
  recentItems: TopicOverviewItem[];
}

interface TopicsOverviewResponse {
  topics: TopicOverview[];
  standalone: { contentCount: number; recentItems: TopicOverviewItem[] };
}

const STATUS_DOT: Record<string, string> = {
  PUBLISHED: 'bg-emerald-500',
  APPROVED: 'bg-blue-500',
  PENDING_APPROVAL: 'bg-amber-500',
  REJECTED: 'bg-red-500',
  MODIFICATION_REQUESTED: 'bg-orange-500',
  FAILED: 'bg-red-500',
  DRAFT: 'bg-slate-300',
};

function TopicItemRow({ item }: { item: TopicOverviewItem }) {
  const st = statusInfo(item.status);
  return (
    <Link
      href={`/content/items/${item.id}`}
      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition hover:bg-slate-50"
      title={`${item.title} · ${st.label}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[item.status] || 'bg-slate-300'}`} />
      <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{item.title}</span>
      <span className="shrink-0 text-[10px] text-slate-400">{formatLabel(item.format)}</span>
    </Link>
  );
}

export default function ContentHubPage() {
  const router = useRouter();
  const [stats, setStats] = useState<Stat[]>([]);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [overview, setOverview] = useState<TopicsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deletingTopicId, setDeletingTopicId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    const [statsRes, recentRes, overviewRes] = await Promise.allSettled([
      api.get<Stat[]>('/api/content/dashboard-stats'),
      api.get<RecentItem[]>('/api/content/recent?limit=6'),
      api.get<TopicsOverviewResponse>('/api/content/topics/overview'),
    ]);
    const failures: string[] = [];
    if (statsRes.status === 'fulfilled') {
      setStats(Array.isArray(statsRes.value) ? statsRes.value : []);
    } else {
      setStats([]);
      failures.push(`Stats: ${(statsRes.reason as any)?.message || 'failed to load'}`);
    }
    if (recentRes.status === 'fulfilled') {
      setRecent(Array.isArray(recentRes.value) ? recentRes.value : []);
    } else {
      setRecent([]);
      failures.push(`Recent content: ${(recentRes.reason as any)?.message || 'failed to load'}`);
    }
    if (overviewRes.status === 'fulfilled') {
      setOverview(overviewRes.value || { topics: [], standalone: { contentCount: 0, recentItems: [] } });
    } else {
      setOverview(null);
      failures.push(`Topic-wise content: ${(overviewRes.reason as any)?.message || 'failed to load'}`);
    }
    if (failures.length) setError(failures.join(' · '));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    router.push(q ? `/content/items?q=${encodeURIComponent(q)}` : '/content/items');
  };

  const handleDeleteTopic = async (topic: TopicOverview) => {
    setError('');
    setNotice('');
    const ok = window.confirm(
      `Delete topic "${topic.title}"? Content items in this topic are kept and moved to Standalone content.`
    );
    if (!ok) return;
    setDeletingTopicId(topic.id);
    try {
      const res = await api.delete<{ unlinkedContent?: number }>(`/api/content/topics/${topic.id}`);
      const moved = Number(res?.unlinkedContent || 0);
      setNotice(
        moved > 0
          ? `Topic "${topic.title}" deleted. ${moved} content ${moved === 1 ? 'item was' : 'items were'} moved to Standalone content.`
          : `Topic "${topic.title}" deleted.`
      );
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete topic');
    } finally {
      setDeletingTopicId(null);
    }
  };

  const topics = overview?.topics || [];
  const standalone = overview?.standalone || { contentCount: 0, recentItems: [] };

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Content studio</span>
            <h1 className="page-title mt-1">Content</h1>
            <p className="page-subtitle max-w-2xl">
              Create marketing content, schedule it on the calendar and publish automatically to Facebook / Instagram —
              all in one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={load} className="btn-secondary btn-sm" disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <Link href="/content/items/create" className="btn-primary btn-sm">
              <Plus className="h-4 w-4" /> Create New Content
            </Link>
          </div>
        </div>

        {/* Searching Content hero */}
        <div className="card mb-6 overflow-hidden p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-brand">
              <Search className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-extrabold text-slate-900">Search Content</h2>
              <p className="text-xs text-slate-500">
                Find your content instantly by title, topic, caption, or hashtag — or browse topic-wise below.
              </p>
            </div>
          </div>
          <form onSubmit={submitSearch} className="mt-4 flex flex-col gap-2 sm:flex-row" role="search">
            <label htmlFor="content-search" className="sr-only">
              Search content
            </label>
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="content-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search content — e.g. billing, offer, MargERP, hashtag..."
                className="input pl-9"
              />
            </div>
            <button type="submit" className="btn-primary shrink-0">
              <Search className="h-4 w-4" /> Search Content
            </button>
          </form>
        </div>

        {notice && (
          <div role="status" className="alert-success mb-6">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="alert-error mb-6">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {/* Stats */}
        <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(stats.length > 0
            ? stats
            : [
                { title: 'Scheduled', value: 0 },
                { title: 'Published', value: 0 },
                { title: 'Drafts', value: 0 },
                { title: 'Total Content', value: 0 },
              ]
          ).map((s) => (
            <div key={s.title} className="card p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{s.title}</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">{loading ? '—' : s.value}</p>
            </div>
          ))}
        </div>

        {/* Topic-wise content */}
        <div className="mb-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
                <Layers className="h-5 w-5 text-brand-600" /> Topic-wise Content
              </h2>
              <p className="text-xs text-slate-500">
                Each topic can contain multiple content items — click any topic to view all of its posts.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/content/topics" className="btn-secondary btn-sm">
                <FolderOpen className="h-4 w-4" /> Manage Topics
              </Link>
              <Link href="/content/items" className="btn-ghost btn-sm">
                All content <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {loading && !overview ? (
            <div className="card p-8 text-center text-sm text-slate-500">Loading topic-wise content...</div>
          ) : !overview ? (
            <div className="card p-8 text-center text-sm text-slate-500">
              Could not load topic-wise content.{' '}
              <button type="button" onClick={load} className="font-semibold text-brand-600 hover:underline">
                Try again
              </button>
            </div>
          ) : topics.length === 0 && standalone.contentCount === 0 ? (
            <div className="card p-8 text-center">
              <FolderOpen className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm text-slate-600">There is no content or topic yet.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Link href="/content/items/create" className="btn-primary btn-sm">
                  <Plus className="h-4 w-4" /> Write your first content
                </Link>
                <Link href="/content/topics/create" className="btn-secondary btn-sm">
                  <FolderOpen className="h-4 w-4" /> Create a topic
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {topics.map((topic) => (
                <div key={topic.id} className="card flex flex-col overflow-hidden" data-topic-card={topic.id}>
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50 to-violet-50 text-brand-600">
                        <FolderOpen className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <Link
                          href={`/content/items?topicId=${topic.id}`}
                          className="line-clamp-2 font-semibold text-slate-900 hover:text-brand-700"
                        >
                          {topic.title}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {topic.contentCount} {topic.contentCount === 1 ? 'content' : 'contents'}
                          {topic.description ? ` · ${topic.description}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
                        {topic.contentCount}
                      </span>
                      <Link
                        href={`/content/topics?edit=${topic.id}`}
                        data-topic-edit={topic.id}
                        aria-label={`Edit topic ${topic.title}`}
                        title="Edit topic"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-brand-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDeleteTopic(topic)}
                        disabled={deletingTopicId === topic.id}
                        data-topic-delete={topic.id}
                        aria-label={`Delete topic ${topic.title}`}
                        title="Delete topic"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100 disabled:opacity-50"
                      >
                        {deletingTopicId === topic.id ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="min-h-[44px] flex-1 p-2">
                    {topic.recentItems.length === 0 ? (
                      <p className="px-2 py-3 text-xs text-slate-400">No content in this topic yet.</p>
                    ) : (
                      topic.recentItems.map((it) => <TopicItemRow key={it.id} item={it} />)
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-xs">
                    <Link
                      href={`/content/items?topicId=${topic.id}`}
                      className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                    >
                      View all ({topic.contentCount}) <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href={`/content/items/create?topicId=${topic.id}`}
                      className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                    >
                      <Plus className="h-3.5 w-3.5" /> Write new
                    </Link>
                  </div>
                </div>
              ))}

              {/* Standalone content (no topic) */}
              <div className="card flex flex-col overflow-hidden" data-topic-card="standalone">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                      <Inbox className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <Link
                        href="/content/items?topicId=none"
                        className="font-semibold text-slate-900 hover:text-brand-700"
                      >
                        Standalone content (no topic)
                      </Link>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {standalone.contentCount} {standalone.contentCount === 1 ? 'content' : 'contents'} — not linked to any topic
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                    {standalone.contentCount}
                  </span>
                </div>
                <div className="min-h-[44px] flex-1 p-2">
                  {standalone.recentItems.length === 0 ? (
                    <p className="px-2 py-3 text-xs text-slate-400">No standalone content yet.</p>
                  ) : (
                    standalone.recentItems.map((it) => <TopicItemRow key={it.id} item={it} />)
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-xs">
                  <Link
                    href="/content/items?topicId=none"
                    className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                  >
                    View all ({standalone.contentCount}) <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/content/items/create"
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                  >
                    <Plus className="h-3.5 w-3.5" /> Write new
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Quick nav */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: '/content/items', label: 'Content Library', desc: 'All content — search by topic, format, or status', icon: ListChecks },
            { href: '/content/topics', label: 'Topics', desc: 'Topics for customer problems and features', icon: FolderOpen },
            { href: '/schedule', label: 'Schedule', desc: 'Calendar with day-wise uploads — auto-publishes on time', icon: CalendarClock },
            { href: '/schedule?tab=publish', label: 'Publish', desc: 'Publish your content now to Facebook / Instagram', icon: Share2 },
          ].map((q) => (
            <Link key={q.href} href={q.href} className="card card-hover group p-4">
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50 to-violet-50 text-brand-600">
                <q.icon className="h-5 w-5" />
              </div>
              <p className="text-sm font-bold text-slate-900">{q.label}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{q.desc}</p>
            </Link>
          ))}
        </div>

        {/* Recent items */}
        <div className="table-shell">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <PenLine className="h-4 w-4 text-brand-600" /> Recently updated content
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
                  <th className="th">Type</th>
                  <th className="th">Status</th>
                  <th className="th">Topic</th>
                  <th className="th">Updated</th>
                  <th className="th text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                      Loading content...
                    </td>
                  </tr>
                )}
                {!loading && recent.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                      No content yet.{' '}
                      <Link href="/content/items/create" className="font-semibold text-brand-600 hover:underline">
                        Create your first content
                      </Link>
                      .
                    </td>
                  </tr>
                )}
                {!loading &&
                  recent.map((item) => {
                    const st = statusInfo(item.status);
                    return (
                      <tr key={item.id} className="transition hover:bg-slate-50/70">
                        <td className="td">
                          <Link href={`/content/items/${item.id}`} className="font-semibold text-slate-900 hover:text-brand-700">
                            {item.title}
                          </Link>
                        </td>
                        <td className="td text-xs">{formatLabel(item.format)}</td>
                        <td className="td">
                          <span className={`badge whitespace-nowrap ${st.color}`}>{st.label}</span>
                        </td>
                        <td className="td text-xs">{item.topic?.title || '—'}</td>
                        <td className="td whitespace-nowrap text-xs text-slate-500">
                          {item.updatedAt ? formatDateTime(item.updatedAt) : '—'}
                        </td>
                        <td className="td text-right">
                          <Link href={`/content/items/${item.id}`} className="text-xs font-semibold text-brand-600 hover:underline">
                            Open →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
