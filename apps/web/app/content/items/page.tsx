'use client';

import { useEffect, useState, useCallback } from 'react';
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
} from 'lucide-react';
import { api } from '@/lib/api';
import { useQueryParams } from '@/lib/useQueryParams';
import { CONTENT_FORMATS, STATUS_FILTERS, formatLabel, segmentLabel, statusInfo } from '@/lib/content-options';

interface ContentItem {
  id: string;
  title: string;
  format: string;
  targetPlatforms: string[];
  businessSegment?: string;
  status: string;
  priority: number;
  scheduledFor?: string | null;
  createdAt: string;
  topic?: { id: string; title: string } | null;
  versions: Array<{ versionNumber: number; createdAt: string }>;
  approvals: Array<{ decision: string; createdAt: string }>;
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

  useEffect(() => {
    if (query) setStatus(initialStatus);
  }, [query, initialStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (status) qs.set('status', status);
      if (topicId) qs.set('topicId', topicId);
      if (segment) qs.set('segment', segment);
      if (format) qs.set('format', format);
      const url = `/api/content/items${qs.toString() ? `?${qs.toString()}` : ''}`;
      const data = await api.get<{ items: ContentItem[] }>(url);
      setItems(data.items || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load content items');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [status, topicId, segment, format]);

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
          <div className="flex items-center gap-2">
            <button
              onClick={load}
              className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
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
          <div className="mb-6 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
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
            onClick={() => setStatus('')}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition border ${
              !status ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            All
          </button>
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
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
            onClick={() => setFormat('')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition border ${
              !format ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            All formats
          </button>
          {CONTENT_FORMATS.map((f) => (
            <button
              key={f.value}
              onClick={() => setFormat(f.value)}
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
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition align-top">
                      <td className="px-5 py-4 max-w-[360px]">
                        <Link href={`/content/items/${item.id}`} className="font-medium text-slate-900 hover:text-blue-600">
                          {item.title}
                        </Link>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {item.topic?.title ? `Topic: ${item.topic.title}` : 'Standalone content'}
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
                        <Link
                          href={`/content/items/${item.id}`}
                          className="text-sm font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
                        >
                          Open →
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {!loading && items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-slate-500">
                      No content items match these filters.{' '}
                      <Link href={createHref} className="text-blue-600 hover:underline">Create content</Link> or run the seed script to load the FMCG/Medical library.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
