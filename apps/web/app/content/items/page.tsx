'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import {
  Plus,
  RefreshCw,
  AlertCircle,
  FileText,
  Image as ImageIcon,
  Film,
  MessageCircle,
  BookOpen,
  FileDown,
  LayoutDashboard,
  CalendarClock,
  Search,
  Trash2,
  Pencil,
  Eye,
  LayoutList,
  Layers,
  CheckCircle2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { CONTENT_FORMAT_OPTIONS, STATUS_FILTERS, formatLabel, statusInfo } from '@/lib/content-options';
import { formatDateTime, normalizePlatformList, type PreviewMedia } from '@/lib/content-preview';
import { PlatformBadge } from '@/components/content/PlatformPreview';
import ContentMedia from '@/components/content/ContentMedia';
import Pagination from '@/components/ui/Pagination';

const PAGE_SIZE = 20;
const TOPIC_VIEW_LIMIT = 200;

interface ContentItem {
  id: string;
  title: string;
  format: string;
  targetPlatforms: string[];
  status: string;
  priority: number;
  scheduledFor?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  topic?: { id: string; title: string } | null;
  versions: Array<{ versionNumber: number; createdAt: string }>;
  approvals: Array<{ decision: string; createdAt: string }>;
  media?: PreviewMedia[];
}

interface TopicOption {
  id: string;
  title: string;
  isActive?: boolean;
}

const FORMAT_ICONS: Record<string, any> = {
  image_post: ImageIcon,
  text_post: FileText,
  whatsapp_message: MessageCircle,
  reel: Film,
  short_video: Film,
  youtube_video: Film,
  carousel: LayoutDashboard,
  ad_copy: LayoutDashboard,
  pdf: FileDown,
  blog: BookOpen,
};

function visiblePlatforms(item: ContentItem): string[] {
  return normalizePlatformList(item.targetPlatforms).filter((p) => p === 'facebook' || p === 'instagram');
}

export default function ContentItemsPage() {
  const query = useQueryParams();
  const [initialized, setInitialized] = useState(false);

  const [items, setItems] = useState<ContentItem[]>([]);
  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [topicId, setTopicId] = useState('');
  const [status, setStatus] = useState('');
  const [format, setFormat] = useState('');
  const [view, setView] = useState<'list' | 'topic'>('list');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const requestIdRef = useRef(0);

  // Read initial filters from the URL once (supports links from the hub such
  // as ?q=..., ?topicId=..., ?filter=...).
  useEffect(() => {
    if (!query || initialized) return;
    const q = query.get('q') || query.get('search') || '';
    setSearchInput(q);
    setSearch(q);
    setTopicId(query.get('topicId') || '');
    setStatus((query.get('status') || '').toUpperCase());
    setFormat(query.get('format') || '');
    setView(query.get('view') === 'topic' ? 'topic' : 'list');
    const urlNotice = query.get('notice');
    if (urlNotice) setNotice(urlNotice);
    setInitialized(true);
  }, [query, initialized]);

  useEffect(() => {
    api
      .get<{ topics?: TopicOption[] }>('/api/content/topics')
      .then((data) => setTopics((data.topics || []).filter((t) => t.isActive !== false)))
      .catch(() => setTopics([]));
  }, []);

  const syncUrl = useCallback(
    (next: { q: string; topicId: string; status: string; format: string; view: 'list' | 'topic'; page?: number }) => {
      const qs = new URLSearchParams();
      if (next.q) qs.set('q', next.q);
      if (next.topicId) qs.set('topicId', next.topicId);
      if (next.status) qs.set('status', next.status);
      if (next.format) qs.set('format', next.format);
      if (next.view === 'topic') qs.set('view', 'topic');
      if (next.view === 'list' && next.page && next.page > 1) qs.set('page', String(next.page));
      const s = qs.toString();
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', s ? `/content/items?${s}` : '/content/items');
      }
    },
    []
  );

  const load = useCallback(async () => {
    if (!initialized) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (status) qs.set('status', status);
      if (topicId) qs.set('topicId', topicId);
      if (format) qs.set('format', format);
      if (search) qs.set('search', search);
      if (view === 'topic') {
        qs.set('limit', String(TOPIC_VIEW_LIMIT));
      } else {
        qs.set('page', String(page));
        qs.set('limit', String(PAGE_SIZE));
      }
      const data = await api.get<{
        items: ContentItem[];
        total?: number;
        totalPages?: number;
      }>(`/api/content/items?${qs.toString()}`);
      if (requestId !== requestIdRef.current) return;
      const nextItems = data.items || [];
      setItems(nextItems);
      setTotal(typeof data.total === 'number' ? data.total : nextItems.length);
      setTotalPages(view === 'topic' ? 0 : typeof data.totalPages === 'number' ? data.totalPages : 0);
      // If the current page disappeared (e.g. items were deleted), jump to the
      // last valid page instead of showing a misleading empty table.
      if (
        view === 'list' &&
        typeof data.totalPages === 'number' &&
        data.totalPages > 0 &&
        page > data.totalPages
      ) {
        setPage(data.totalPages);
      }
    } catch (err: any) {
      if (requestId !== requestIdRef.current) return;
      setError(err.message || 'Failed to load content items');
      setItems([]);
      setTotal(0);
      setTotalPages(0);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [initialized, status, topicId, format, search, view, page]);

  useEffect(() => {
    load();
  }, [load]);

  const applyFilters = (next: {
    q?: string;
    topicId?: string;
    status?: string;
    format?: string;
    view?: 'list' | 'topic';
  }) => {
    const nq = next.q !== undefined ? next.q : search;
    const nt = next.topicId !== undefined ? next.topicId : topicId;
    const ns = next.status !== undefined ? next.status : status;
    const nf = next.format !== undefined ? next.format : format;
    const nv = next.view !== undefined ? next.view : view;

    // Same filters and already on page 1 => no state change would trigger a
    // reload, so fetch explicitly.
    const unchanged = nq === search && nt === topicId && ns === status && nf === format && nv === view && page === 1;
    setSearch(nq);
    setTopicId(nt);
    setStatus(ns);
    setFormat(nf);
    setView(nv);
    setPage(1);
    setNotice('');
    syncUrl({ q: nq, topicId: nt, status: ns, format: nf, view: nv, page: 1 });
    if (unchanged) load();
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    applyFilters({ q: searchInput.trim() });
  };

  const clearFilters = () => {
    setSearchInput('');
    applyFilters({ q: '', topicId: '', status: '', format: '' });
  };

  const changePage = (nextPage: number) => {
    setPage(nextPage);
    syncUrl({ q: search, topicId, status, format, view, page: nextPage });
  };

  const removeItem = async (item: ContentItem) => {
    const ok = window.confirm(
      `"${item.title}" delete karein?\n\nDraft kabhi publish nahi hua to wo permanently delete ho jayega. Agar ye post publish ho chuka hai to delete nahi hoga — archive ho jayega aur live post, uske metrics aur history safe rahenge.`
    );
    if (!ok) return;
    setError('');
    setNotice('');
    setBusyId(item.id);
    try {
      const res = await api.delete<{ deleted?: boolean; archived?: boolean; message?: string }>(
        `/api/content/items/${item.id}`
      );
      setNotice(
        res?.message ||
          (res?.archived
            ? 'Ye content publish ho chuka hai — delete nahi kiya, archive kar diya gaya.'
            : 'Content delete ho gaya.')
      );
      if (view === 'list' && items.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await load();
      }
    } catch (err: any) {
      setError(err.message || 'Content delete nahi ho paya');
    } finally {
      setBusyId(null);
    }
  };

  const createHref = topicId && topicId !== 'none' ? `/content/items/create?topicId=${topicId}` : '/content/items/create';
  const hasFilters = Boolean(search || topicId || status || format);
  const activeTopic = topics.find((t) => t.id === topicId);

  const grouped = useMemo(() => {
    const map = new Map<string, { key: string; title: string; items: ContentItem[] }>();
    for (const item of items) {
      const key = item.topic?.id || '__standalone__';
      if (!map.has(key)) {
        map.set(key, {
          key,
          title: item.topic?.title || 'Alag content (bina topic)',
          items: [],
        });
      }
      map.get(key)!.items.push(item);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.key === '__standalone__') return 1;
      if (b.key === '__standalone__') return -1;
      return a.title.localeCompare(b.title);
    });
  }, [items]);

  const renderActions = (item: ContentItem) => (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <Link
        href={`/content/items/${item.id}`}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition hover:border-brand-300 hover:text-brand-700"
        title="Live preview dekhein"
      >
        <Eye className="h-3.5 w-3.5" /> Preview
      </Link>
      <Link
        href={`/content/items/${item.id}?tab=edit`}
        className="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-100"
        title="Content modify / edit karein"
      >
        <Pencil className="h-3.5 w-3.5" /> Modify
      </Link>
      <button
        type="button"
        onClick={() => removeItem(item)}
        disabled={busyId === item.id}
        data-delete-item={item.id}
        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
        title="Delete ya archive karein"
      >
        {busyId === item.id ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Trash2 className="h-3.5 w-3.5" />
        )}
        Delete
      </button>
    </div>
  );

  const renderItemMain = (item: ContentItem) => {
    const st = statusInfo(item.status);
    const Icon = FORMAT_ICONS[item.format] || FileText;
    const latestVersion = item.versions?.[0]?.versionNumber || 0;
    const platforms = visiblePlatforms(item);
    const thumb = (item.media || []).find(
      (m) =>
        ['IMAGE', 'VIDEO'].includes(String(m.mediaType || '').toUpperCase()) &&
        String(m.status || 'READY').toUpperCase() === 'READY'
    );
    return (
      <>
        <div className="flex items-center gap-3">
          {thumb ? (
            <Link href={`/content/items/${item.id}`} className="shrink-0" title="Open content">
              <ContentMedia media={thumb} variant="thumb" />
            </Link>
          ) : (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-400">
              <Icon className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0">
            <Link
              href={`/content/items/${item.id}`}
              className="break-words font-medium text-slate-900 hover:text-brand-700"
            >
              {item.title}
            </Link>
            <div className="mt-0.5 text-xs text-slate-500">
              {item.topic?.title ? `Topic: ${item.topic.title}` : 'Standalone content'}
            </div>
            {item.scheduledFor && (
              <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                <CalendarClock className="h-3 w-3" /> {formatDateTime(item.scheduledFor)}
              </div>
            )}
            {!item.scheduledFor && item.publishedAt && (
              <div className="mt-1 text-[11px] text-emerald-700">Published {formatDateTime(item.publishedAt)}</div>
            )}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-700">
            <Icon className="h-3.5 w-3.5 text-slate-400" /> {formatLabel(item.format)}
          </span>
          {platforms.map((p) => (
            <PlatformBadge key={p} platform={p} size="sm" />
          ))}
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.color}`}>{st.label}</span>
          <span className="text-[11px] text-slate-500">
            {latestVersion > 0 ? `v${latestVersion}` : 'No version'}
          </span>
        </div>
      </>
    );
  };

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sm text-slate-500">
              <Link href="/content" className="hover:text-slate-800">Content</Link>
              <span>/</span>
              <span className="text-slate-700">Items</span>
            </div>
            <span className="eyebrow">Content library</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <Search className="h-6 w-6 text-brand-600" /> Searching Content
            </h1>
            <p className="page-subtitle max-w-2xl">
              Har topic ke multiple posts ek jagah — search karein, topic-wise dekhein, modify karein ya delete karein.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/schedule" className="btn-secondary btn-sm">
              <CalendarClock className="h-4 w-4" /> Schedule
            </Link>
            <button onClick={load} disabled={loading} className="btn-secondary btn-sm">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <Link href={createHref} className="btn-primary btn-sm">
              <Plus className="h-4 w-4" /> Create Content
            </Link>
          </div>
        </div>

        {/* Search + view switch */}
        <div className="card mb-4 p-4 sm:p-5">
          <form onSubmit={submitSearch} className="flex flex-col gap-2 sm:flex-row" role="search">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <label htmlFor="library-search" className="sr-only">
                Search content
              </label>
              <input
                id="library-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Title, topic ya post ke text se dhundein..."
                className="input pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <button type="submit" className="btn-primary shrink-0">
                <Search className="h-4 w-4" /> Search
              </button>
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    applyFilters({ q: '' });
                  }}
                  className="btn-ghost btn-sm shrink-0"
                  title="Search hatao"
                >
                  <X className="h-4 w-4" /> Clear
                </button>
              )}
            </div>
          </form>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="library-topic" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Topic
              </label>
              <select
                id="library-topic"
                value={topicId}
                onChange={(e) => applyFilters({ topicId: e.target.value })}
                className="input w-auto min-w-[200px] py-1.5 text-sm"
              >
                <option value="">Saare topics</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
                <option value="none">Alag content (bina topic)</option>
              </select>
              {topicId && (
                <span className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700">
                  {topicId === 'none' ? 'Alag content' : activeTopic?.title || 'Selected topic'}
                  <button
                    type="button"
                    onClick={() => applyFilters({ topicId: '' })}
                    aria-label="Topic filter hatao"
                    className="rounded-full p-0.5 hover:bg-brand-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {hasFilters && (
                <button type="button" onClick={clearFilters} className="text-xs font-semibold text-brand-700 hover:underline">
                  Saare filters hatao
                </button>
              )}
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1" role="group" aria-label="View mode">
              <button
                type="button"
                onClick={() => applyFilters({ view: 'list' })}
                aria-pressed={view === 'list'}
                data-view-mode="list"
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  view === 'list' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" /> List
              </button>
              <button
                type="button"
                onClick={() => applyFilters({ view: 'topic' })}
                aria-pressed={view === 'topic'}
                data-view-mode="topic"
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  view === 'topic' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="h-3.5 w-3.5" /> Topic-wise
              </button>
            </div>
          </div>
        </div>

        {notice && (
          <div className="alert-success mb-4" role="status">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="alert-error mb-4" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {/* Status filter chips */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Status</span>
          <button
            onClick={() => applyFilters({ status: '' })}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
              !status ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            All
          </button>
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              onClick={() => applyFilters({ status: s })}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                status === s ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {statusInfo(s).label}
            </button>
          ))}
        </div>

        {/* Format filter */}
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Format</span>
          <button
            onClick={() => applyFilters({ format: '' })}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              !format ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            All formats
          </button>
          {CONTENT_FORMAT_OPTIONS.map((f) => (
            <button
              key={f.value}
              onClick={() => applyFilters({ format: f.value })}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                format === f.value ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {f.short}
            </button>
          ))}
        </div>

        {view === 'list' ? (
          <div className="table-shell">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/80">
                  <tr>
                    <th className="th">Title / Topic</th>
                    <th className="th">Format</th>
                    <th className="th">Platforms</th>
                    <th className="th">Status</th>
                    <th className="th">Version</th>
                    <th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                        Content load ho raha hai...
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    items.map((item) => {
                      const st = statusInfo(item.status);
                      const Icon = FORMAT_ICONS[item.format] || FileText;
                      const latestVersion = item.versions?.[0]?.versionNumber || 0;
                      const platforms = visiblePlatforms(item);
                      const thumb = (item.media || []).find(
                        (m) =>
                          ['IMAGE', 'VIDEO'].includes(String(m.mediaType || '').toUpperCase()) &&
                          String(m.status || 'READY').toUpperCase() === 'READY'
                      );
                      return (
                        <tr key={item.id} className="align-top transition hover:bg-slate-50">
                          <td className="td max-w-[400px]">
                            <div className="flex items-center gap-3">
                              {thumb ? (
                                <Link href={`/content/items/${item.id}`} className="shrink-0" title="Open content">
                                  <ContentMedia media={thumb} variant="thumb" />
                                </Link>
                              ) : (
                                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-400">
                                  <Icon className="h-5 w-5" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <Link
                                  href={`/content/items/${item.id}`}
                                  className="break-words font-medium text-slate-900 hover:text-brand-700"
                                >
                                  {item.title}
                                </Link>
                                <div className="mt-0.5 text-xs text-slate-500">
                                  {item.topic?.title ? `Topic: ${item.topic.title}` : 'Standalone content'}
                                </div>
                                {item.scheduledFor && (
                                  <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                                    <CalendarClock className="h-3 w-3" /> {formatDateTime(item.scheduledFor)}
                                  </div>
                                )}
                                {!item.scheduledFor && item.publishedAt && (
                                  <div className="mt-1 text-[11px] text-emerald-700">
                                    Published {formatDateTime(item.publishedAt)}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="td">
                            <div className="flex items-center gap-2 text-slate-700">
                              <Icon className="h-4 w-4 text-slate-400" />
                              <span className="text-xs">{formatLabel(item.format)}</span>
                            </div>
                          </td>
                          <td className="td">
                            <div className="flex flex-wrap items-center gap-1">
                              {platforms.length > 0 ? (
                                platforms.map((p) => <PlatformBadge key={p} platform={p} size="sm" />)
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </div>
                          </td>
                          <td className="td">
                            <span className={`whitespace-nowrap rounded-full border px-2 py-1 text-xs font-medium ${st.color}`}>
                              {st.label}
                            </span>
                          </td>
                          <td className="td text-xs text-slate-600">
                            {latestVersion > 0 ? `v${latestVersion}` : 'No version'}
                          </td>
                          <td className="td text-right">{renderActions(item)}</td>
                        </tr>
                      );
                    })}
                  {!loading && items.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                        Koi content match nahi hua.{' '}
                        <Link href={createHref} className="font-semibold text-brand-700 hover:underline">
                          Naya content banayein
                        </Link>{' '}
                        ya filters badlein.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              totalPages={totalPages}
              total={total}
              limit={PAGE_SIZE}
              itemLabel="content items"
              onPageChange={changePage}
              disabled={loading}
            />
          </div>
        ) : (
          <div className="space-y-4" data-topic-view>
            {loading && (
              <div className="card p-10 text-center text-sm text-slate-500">Topic-wise content load ho raha hai...</div>
            )}
            {!loading && grouped.length === 0 && (
              <div className="card p-10 text-center text-sm text-slate-500">
                Koi content match nahi hua.{' '}
                <Link href={createHref} className="font-semibold text-brand-700 hover:underline">
                  Naya content banayein
                </Link>
                .
              </div>
            )}
            {!loading &&
              grouped.map((group) => (
                <div key={group.key} className="table-shell" data-topic-group={group.key}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-100 bg-brand-50 text-brand-600">
                        <Layers className="h-4 w-4" />
                      </span>
                      <h2 className="text-sm font-bold text-slate-900">{group.title}</h2>
                      <span className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
                        {group.items.length} {group.items.length === 1 ? 'content' : 'contents'}
                      </span>
                    </div>
                    {group.key !== '__standalone__' && (
                      <Link
                        href={`/content/items/create?topicId=${group.key}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                      >
                        <Plus className="h-3.5 w-3.5" /> Is topic me naya content
                      </Link>
                    )}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.items.map((item) => (
                      <div key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">{renderItemMain(item)}</div>
                        <div className="shrink-0 sm:pl-4">{renderActions(item)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            {!loading && total > items.length && (
              <p className="text-center text-xs text-slate-500">
                Pehle {items.length} / {total} content dikh rahe hain — search ya filters se list chhoti karein.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
