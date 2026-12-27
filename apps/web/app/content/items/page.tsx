'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  Plus,
  RefreshCw,
  AlertCircle,
  FileText,
  Image as ImageIcon,
  Film,
  Music,
  Package,
  MessageCircle,
  BookOpen,
  FileDown,
  LayoutDashboard,
  CalendarClock,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { CONTENT_FORMATS, STATUS_FILTERS, formatLabel, segmentLabel, statusInfo } from '@/lib/content-options';
import { formatDateTime, type PreviewMedia } from '@/lib/content-preview';
import ContentMedia from '@/components/content/ContentMedia';
import Pagination from '@/components/ui/Pagination';

const PAGE_SIZE = 20;

interface ContentItem {
  id: string;
  title: string;
  format: string;
  targetPlatforms: string[];
  businessSegment?: string;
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

export default function ContentItemsPage() {
  const query = useQueryParams();
  const topicId = query?.get('topicId') || '';
  const segment = query?.get('segment') || '';
  const initialStatus = (query?.get('status') || '').toUpperCase();

  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [format, setFormat] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (query) {
      setStatus(initialStatus);
      setPage(1);
    }
  }, [query, initialStatus, topicId, segment]);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (status) qs.set('status', status);
      if (topicId) qs.set('topicId', topicId);
      if (segment) qs.set('segment', segment);
      if (format) qs.set('format', format);
      qs.set('page', String(page));
      qs.set('limit', String(PAGE_SIZE));
      const data = await api.get<{
        items: ContentItem[];
        total?: number;
        totalPages?: number;
      }>(`/api/content/items?${qs.toString()}`);
      if (requestId !== requestIdRef.current) return;
      const nextItems = data.items || [];
      setItems(nextItems);
      setTotal(typeof data.total === 'number' ? data.total : nextItems.length);
      setTotalPages(typeof data.totalPages === 'number' ? data.totalPages : 0);
      // If the current page disappeared (e.g. items were deleted), jump to the
      // last valid page instead of showing a misleading empty table.
      if (typeof data.totalPages === 'number' && data.totalPages > 0 && page > data.totalPages) {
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
  }, [status, topicId, segment, format, page]);

  useEffect(() => {
    load();
  }, [load]);

  const createHref = topicId ? `/content/items/create?topicId=${topicId}` : '/content/items/create';

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
              <Link href="/content" className="hover:text-slate-800">Content</Link>
              <span>/</span>
              <span className="text-slate-700">Items</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Content Items</h1>
            <p className="text-slate-600 mt-1">
              FMCG &amp; Medical content library — image, text, WhatsApp message, reel, video, PDF and blog.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/schedule"
              className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <CalendarClock className="w-4 h-4" /> Schedule
            </Link>
            <button
              onClick={load}
              disabled={loading}
              className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <Link
              href={createHref}
              className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition"
            >
              <Plus className="w-4 h-4" /> Create Content
            </Link>
          </div>
        </div>

        {error && (
          <div role="alert" className="mb-6 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {/* Segment filters */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide mr-1">Segment</span>
          {[
            { value: '', label: 'All segments' },
            { value: 'fmcg', label: 'FMCG' },
            { value: 'medical', label: 'Medical / Pharma' },
          ].map((s) => (
            <Link
              key={s.value}
              href={`/content/items?${new URLSearchParams({
                ...(s.value ? { segment: s.value } : {}),
                ...(status ? { status } : {}),
                ...(topicId ? { topicId } : {}),
                ...(format ? { format } : {}),
              }).toString()}`}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition border ${
                segment === s.value
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {s.label}
            </Link>
          ))}
        </div>

        {/* Status filter chips */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide mr-1">Status</span>
          <button
            onClick={() => {
              setStatus('');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition border ${
              !status ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            All
          </button>
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              onClick={() => {
                setStatus(s);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition border ${
                status === s ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {statusInfo(s).label}
            </button>
          ))}
        </div>

        {/* Format filter */}
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide mr-1">Format</span>
          <button
            onClick={() => {
              setFormat('');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition border ${
              !format ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            All formats
          </button>
          {CONTENT_FORMATS.map((f) => (
            <button
              key={f.value}
              onClick={() => {
                setFormat(f.value);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition border ${
                format === f.value ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {f.short}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-500">Title / Topic</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Format</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Segment</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Platforms</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Version</th>
                  <th className="px-5 py-3 font-medium text-slate-500 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-slate-500">Loading content items...</td>
                  </tr>
                )}
                {!loading && items.map((item) => {
                  const st = statusInfo(item.status);
                  const Icon = FORMAT_ICONS[item.format] || FileText;
                  const latestVersion = item.versions?.[0]?.versionNumber || 0;
                  const thumb = (item.media || []).find(
                    (m) =>
                      ['IMAGE', 'VIDEO'].includes(String(m.mediaType || '').toUpperCase()) &&
                      String(m.status || 'READY').toUpperCase() === 'READY'
                  );
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition align-top">
                      <td className="px-5 py-4 max-w-[400px]">
                        <div className="flex items-center gap-3">
                          {thumb ? (
                            <Link href={`/content/items/${item.id}`} className="shrink-0" title="Open content">
                              <ContentMedia media={thumb} variant="thumb" />
                            </Link>
                          ) : (
                            <span className="h-16 w-16 shrink-0 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400">
                              <Icon className="w-5 h-5" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <Link href={`/content/items/${item.id}`} className="font-medium text-slate-900 hover:text-blue-600 break-words">
                              {item.title}
                            </Link>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {item.topic?.title ? `Topic: ${item.topic.title}` : 'Standalone content'}
                            </div>
                            {item.scheduledFor && (
                              <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                                <CalendarClock className="w-3 h-3" /> {formatDateTime(item.scheduledFor)}
                              </div>
                            )}
                            {!item.scheduledFor && item.publishedAt && (
                              <div className="text-[11px] text-green-700 mt-1">
                                Published {formatDateTime(item.publishedAt)}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2 text-slate-700">
                          <Icon className="w-4 h-4 text-slate-400" />
                          <span className="text-xs">{formatLabel(item.format)}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 whitespace-nowrap">
                        {segmentLabel(item.businessSegment)}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 max-w-[180px]">
                        {(item.targetPlatforms || []).join(', ') || '—'}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${st.color}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        {latestVersion > 0 ? `v${latestVersion}` : 'No version'}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex flex-col items-end gap-1.5">
                          <Link
                            href={`/content/items/${item.id}`}
                            className="text-sm font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
                          >
                            Live preview →
                          </Link>
                          <Link
                            href={`/content/items/${item.id}?tab=edit`}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                          >
                            Edit
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-slate-500">
                      No content items match these filters.{' '}
                      <Link href={createHref} className="text-blue-600 hover:underline">Create content</Link>{' '}
                      or adjust the filters above.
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
            onPageChange={setPage}
            disabled={loading}
          />
        </div>
      </div>
    </div>
  );
}
