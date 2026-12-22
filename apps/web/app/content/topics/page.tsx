'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Activity, ChevronRight, RefreshCw, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { categoryLabel, segmentLabel } from '@/lib/content-options';

interface Topic {
  id: string;
  title: string;
  category: string;
  description?: string;
  businessSegment?: string;
  keywords?: string[];
  isActive: boolean;
  createdAt: string;
  createdByUser?: { fullName?: string; email?: string };
  _count?: { contentItems?: number };
}

const CATEGORY_COLORS: Record<string, string> = {
  customer_problem: 'bg-red-100 text-red-700 border-red-200',
  product_feature: 'bg-blue-100 text-blue-700 border-blue-200',
  offer: 'bg-green-100 text-green-700 border-green-200',
  general_businessman_topic: 'bg-purple-100 text-purple-700 border-purple-200',
};

const SEGMENT_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'fmcg', label: 'FMCG' },
  { value: 'medical', label: 'Medical / Pharma' },
];

export default function TopicsPage() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('all');

  const load = async () => {
    setError('');
    setLoading(true);
    try {
      const data = await api.get<{ topics: Topic[] }>('/api/content/topics');
      setTopics(data.topics || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load topics');
      setTopics([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(
    () => (segmentFilter === 'all' ? topics : topics.filter((t) => t.businessSegment === segmentFilter)),
    [topics, segmentFilter]
  );

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
              <Link href="/content" className="hover:text-slate-800">Content</Link>
              <span>/</span>
              <span className="text-slate-700">Topics</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Content Topics</h1>
            <p className="text-slate-600 mt-1">
              Business topics and customer problems used to organise FMCG, Medical and general MargERP content.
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
              href="/content/topics/create"
              className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition"
            >
              <Plus className="w-4 h-4" /> Add Topic
            </Link>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2 mb-5">
          {SEGMENT_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setSegmentFilter(f.value)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition border ${
                segmentFilter === f.value
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-500">Title</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Category</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Segment</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Keywords</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-5 py-3 font-medium text-slate-500 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-slate-500">Loading topics...</td>
                  </tr>
                )}
                {!loading && filtered.map((topic) => (
                  <tr key={topic.id} className="hover:bg-slate-50 transition align-top">
                    <td className="px-5 py-4 max-w-[340px]">
                      <div className="font-medium text-slate-900">{topic.title}</div>
                      {topic.description && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{topic.description}</p>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${CATEGORY_COLORS[topic.category] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                        {categoryLabel(topic.category)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-600 whitespace-nowrap">
                      {segmentLabel(topic.businessSegment)}
                    </td>
                    <td className="px-5 py-4 text-slate-600 text-xs max-w-[240px]">
                      {(topic.keywords || []).join(', ') || '—'}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium border ${
                        topic.isActive
                          ? 'bg-green-50 text-green-700 border-green-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}>
                        <Activity className="w-3 h-3" />
                        {topic.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <Link
                          href={`/content/items?topicId=${topic.id}`}
                          className="text-blue-600 hover:text-blue-800 text-sm font-medium whitespace-nowrap inline-flex items-center gap-0.5"
                        >
                          View content <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                        <Link
                          href={`/content/items/create?topicId=${topic.id}`}
                          className="text-slate-600 hover:text-slate-900 text-sm font-medium whitespace-nowrap"
                        >
                          Add content
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                      No topics found{segmentFilter !== 'all' ? ' for this segment' : ''}. Add a topic to get started.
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
