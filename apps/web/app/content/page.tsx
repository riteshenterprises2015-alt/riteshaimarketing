'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Plus,
  FolderOpen,
  FileText,
  Image as ImageIcon,
  MessageCircle,
  Film,
  FileDown,
  BookOpen,
  ListChecks,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatLabel, segmentLabel, statusInfo } from '@/lib/content-options';

interface Stat {
  title: string;
  value: number;
}

interface RecentItem {
  id: string;
  title: string;
  format: string;
  businessSegment?: string | null;
  status: string;
  updatedAt: string;
  topic?: { id: string; title: string } | null;
  versions?: Array<{ versionNumber: number }>;
}

const FORMAT_SHORTCUTS: Array<{ value: string; label: string; icon: any }> = [
  { value: 'image_post', label: 'Image', icon: ImageIcon },
  { value: 'text_post', label: 'Text', icon: FileText },
  { value: 'whatsapp_message', label: 'Msg', icon: MessageCircle },
  { value: 'reel', label: 'Reels', icon: Film },
  { value: 'youtube_video', label: 'Video', icon: Film },
  { value: 'pdf', label: 'PDF', icon: FileDown },
  { value: 'blog', label: 'Blog', icon: BookOpen },
];

const SEGMENT_CARDS = [
  {
    value: 'fmcg',
    title: 'FMCG Distribution',
    blurb: 'Billing, batch & expiry tracking, FEFO, near-expiry alerts, schemes and distributor claims for FMCG businesses.',
    accent: 'border-emerald-200 bg-emerald-50/60',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  {
    value: 'medical',
    title: 'Medical / Pharma Retail',
    blurb: 'Chemist & pharma distribution software — batch/expiry control, schedule tracking, e-invoicing and WhatsApp payment reminders.',
    accent: 'border-sky-200 bg-sky-50/60',
    badge: 'bg-sky-100 text-sky-800 border-sky-200',
  },
];

export default function ContentHubPage() {
  const [stats, setStats] = useState<Stat[]>([]);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, recentRes] = await Promise.all([
        api.get<Stat[]>('/api/content/dashboard-stats'),
        api.get<RecentItem[]>('/api/content/recent?limit=6'),
      ]);
      setStats(Array.isArray(statsRes) ? statsRes : []);
      setRecent(Array.isArray(recentRes) ? recentRes : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load content library');
      setStats([]);
      setRecent([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Content Library</h1>
            <p className="text-slate-600 mt-1">
              Topic-wise MargERP marketing content for FMCG &amp; Medical segments — image, text, WhatsApp message, reels, video, PDF and blog.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={load}
              className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
            <Link
              href="/content/generate"
              className="flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-md transition"
            >
              <Sparkles className="w-4 h-4 text-blue-600" /> AI Generator
            </Link>
            <Link
              href="/content/topics/create"
              className="flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-md transition"
            >
              <FolderOpen className="w-4 h-4" /> Add Topic
            </Link>
            <Link
              href="/content/items/create"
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

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {(stats.length > 0 ? stats : [
            { title: 'Pending Approvals', value: 0 },
            { title: 'Published', value: 0 },
            { title: 'Drafts', value: 0 },
            { title: 'Total Content', value: 0 },
          ]).map((s) => (
            <div key={s.title} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{s.title}</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{loading ? '—' : s.value}</p>
            </div>
          ))}
        </div>

        {/* Segment cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-8">
          {SEGMENT_CARDS.map((seg) => (
            <div key={seg.value} className={`rounded-xl border p-5 ${seg.accent}`}>
              <div className="flex items-center justify-between gap-3 mb-2">
                <h2 className="text-lg font-bold text-slate-900">{seg.title}</h2>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${seg.badge}`}>
                  {segmentLabel(seg.value)}
                </span>
              </div>
              <p className="text-sm text-slate-600 mb-4">{seg.blurb}</p>
              <div className="flex flex-wrap gap-2 mb-4">
                {FORMAT_SHORTCUTS.map((f) => (
                  <Link
                    key={f.value}
                    href={`/content/items?segment=${seg.value}&format=${f.value}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 transition"
                  >
                    <f.icon className="w-3.5 h-3.5" /> {f.label}
                  </Link>
                ))}
              </div>
              <div className="flex items-center gap-3 text-sm">
                <Link href={`/content/items?segment=${seg.value}`} className="font-medium text-blue-700 hover:underline inline-flex items-center gap-1">
                  View all {seg.value === 'fmcg' ? 'FMCG' : 'Medical'} content <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link href={`/content/generate`} className="text-slate-600 hover:text-slate-900">
                  Generate with AI
                </Link>
              </div>
            </div>
          ))}
        </div>

        {/* Quick nav */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { href: '/content/items', label: 'All Content Items', desc: 'Filter by topic, segment, format, status', icon: ListChecks },
            { href: '/content/topics', label: 'Content Topics', desc: 'Manage customer problems & features', icon: FolderOpen },
            { href: '/approvals', label: 'Approvals', desc: 'Owner approval queue (WhatsApp)', icon: CheckCircle2 },
            { href: '/social', label: 'Publish', desc: 'Publish approved content to your accounts', icon: ArrowRight },
          ].map((q) => (
            <Link
              key={q.href}
              href={q.href}
              className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:border-blue-300 hover:shadow transition"
            >
              <q.icon className="w-5 h-5 text-blue-600 mb-2" />
              <p className="text-sm font-semibold text-slate-900">{q.label}</p>
              <p className="text-xs text-slate-500 mt-0.5">{q.desc}</p>
            </Link>
          ))}
        </div>

        {/* Recent items */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recently updated content</h2>
            <Link href="/content/items" className="text-xs font-medium text-blue-600 hover:underline">
              View all
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-500">Title</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Format</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Segment</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Topic</th>
                  <th className="px-5 py-3 font-medium text-slate-500 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">Loading content...</td>
                  </tr>
                )}
                {!loading && recent.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      No content yet. Run the seed script or create your first content item.
                    </td>
                  </tr>
                )}
                {!loading && recent.map((item) => {
                  const st = statusInfo(item.status);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition">
                      <td className="px-5 py-3">
                        <Link href={`/content/items/${item.id}`} className="font-medium text-slate-900 hover:text-blue-600">
                          {item.title}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{formatLabel(item.format)}</td>
                      <td className="px-5 py-3 text-xs text-slate-600">{segmentLabel(item.businessSegment)}</td>
                      <td className="px-5 py-3">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium border whitespace-nowrap ${st.color}`}>{st.label}</span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{item.topic?.title || '—'}</td>
                      <td className="px-5 py-3 text-right">
                        <Link href={`/content/items/${item.id}`} className="text-xs font-medium text-blue-600 hover:underline">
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
