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
import { ComingSoonBadge } from '@/components/ComingSoonCard';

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
            <h1 className="text-2xl font-bold text-slate-900">Content</h1>
            <p className="text-slate-600 mt-1">
              Yahan se MargERP ka marketing content banao, owner se approval lo aur Facebook / Instagram / YouTube par
              publish karo — sab ek jagah.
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
              className="flex items-center gap-2 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-500 text-sm font-medium rounded-md transition"
            >
              <Sparkles className="w-4 h-4 text-amber-600" /> AI Generator
              <ComingSoonBadge />
            </Link>
            <Link
              href="/content/items/create"
              className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition"
            >
              <Plus className="w-4 h-4" /> Naya Content Likho
            </Link>
          </div>
        </div>

        {/* Simple 3-step guide */}
        <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
          <p className="text-sm font-semibold text-slate-900">Bas 3 aasan steps:</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2 text-sm text-slate-700">
            <div className="flex gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">1</span>
              <span><strong>Content likho</strong> — title, post ka text aur photo/video.</span>
            </div>
            <div className="flex gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">2</span>
              <span><strong>Owner approval</strong> — WhatsApp approval request bhejo, owner Approve karega.</span>
            </div>
            <div className="flex gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">3</span>
              <span><strong>Publish</strong> — Social page se abhi publish karo ya time set karo.</span>
            </div>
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
              <div className="flex items-center gap-3 text-sm flex-wrap">
                <Link href={`/content/items?segment=${seg.value}`} className="font-medium text-blue-700 hover:underline inline-flex items-center gap-1">
                  {seg.value === 'fmcg' ? 'FMCG' : 'Medical'} ka saara content dekhein <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link href={`/content/items/create?segment=${seg.value}`} className="text-slate-700 hover:text-slate-900 inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Naya likhein
                </Link>
                <Link href="/content/generate" className="text-slate-400 hover:text-slate-600 inline-flex items-center gap-1 text-xs">
                  AI Generator <ComingSoonBadge />
                </Link>
              </div>
            </div>
          ))}
        </div>

        {/* Quick nav */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { href: '/content/items', label: 'Content Library', desc: 'Saara content — topic, segment ya status se dhundein', icon: ListChecks },
            { href: '/content/topics', label: 'Topics', desc: 'Customer problems aur features ke topics', icon: FolderOpen },
            { href: '/approvals', label: 'Approvals', desc: 'Owner approval queue (WhatsApp)', icon: CheckCircle2 },
            { href: '/social', label: 'Publish', desc: 'Approved content Facebook / Instagram / YouTube par bhejein', icon: ArrowRight },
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
            <h2 className="text-sm font-semibold text-slate-900">Haal hi me update hua content</h2>
            <Link href="/content/items" className="text-xs font-medium text-blue-600 hover:underline">
              Saara dekhein
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-500">Title</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Type</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Segment</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Topic</th>
                  <th className="px-5 py-3 font-medium text-slate-500 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">Content load ho raha hai...</td>
                  </tr>
                )}
                {!loading && recent.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      Abhi koi content nahi hai.{' '}
                      <Link href="/content/items/create" className="text-blue-600 font-medium hover:underline">
                        Pehla content likhein
                      </Link>
                      .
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
