'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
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
  Share2,
  PenLine,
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
  { value: 'reel', label: 'Reel', icon: Film },
  { value: 'pdf', label: 'PDF', icon: FileDown },
  { value: 'blog', label: 'Blog', icon: BookOpen },
];

const SEGMENT_CARDS = [
  {
    value: 'fmcg',
    title: 'FMCG Distribution',
    blurb: 'Billing, batch & expiry tracking, FEFO, near-expiry alerts, schemes and distributor claims for FMCG businesses.',
    accent: 'border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    text: 'text-emerald-700',
  },
  {
    value: 'medical',
    title: 'Medical / Pharma Retail',
    blurb: 'Chemist & pharma distribution software — batch/expiry control, schedule tracking, e-invoicing and WhatsApp payment reminders.',
    accent: 'border-sky-200 bg-gradient-to-br from-sky-50/80 to-white',
    badge: 'bg-sky-100 text-sky-800 border-sky-200',
    text: 'text-sky-700',
  },
];

const STEPS = [
  { n: '1', title: 'Content likho', desc: 'Title, post ka text aur photo/video choose karein.' },
  { n: '2', title: 'Owner approval', desc: 'WhatsApp approval request bhejein, owner Approve karega.' },
  { n: '3', title: 'Publish karein', desc: 'Social page se abhi publish karein ya time set karein.' },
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
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Content studio</span>
            <h1 className="page-title mt-1">Content</h1>
            <p className="page-subtitle max-w-2xl">
              Yahan se MargERP ka marketing content banayein, owner se approval lein aur Facebook / Instagram par
              publish karein — sab ek jagah.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={load} className="btn-secondary btn-sm" disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <Link href="/content/items/create" className="btn-primary btn-sm">
              <Plus className="h-4 w-4" /> Naya Content Likho
            </Link>
          </div>
        </div>

        {/* 3-step guide */}
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {STEPS.map((s) => (
            <div key={s.n} className="card flex items-start gap-3 p-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white shadow-brand">
                {s.n}
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">{s.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {error && (
          <div className="alert-error mb-6">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {/* Stats */}
        <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(stats.length > 0
            ? stats
            : [
                { title: 'Pending Approvals', value: 0 },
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

        {/* Segment cards */}
        <div className="mb-8 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {SEGMENT_CARDS.map((seg) => (
            <div key={seg.value} className={`rounded-2xl border p-5 shadow-card sm:p-6 ${seg.accent}`}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-slate-900">{seg.title}</h2>
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${seg.badge}`}>
                  {segmentLabel(seg.value)}
                </span>
              </div>
              <p className="mb-4 text-sm leading-relaxed text-slate-600">{seg.blurb}</p>
              <div className="mb-4 flex flex-wrap gap-2">
                {FORMAT_SHORTCUTS.map((f) => (
                  <Link
                    key={f.value}
                    href={`/content/items?segment=${seg.value}&format=${f.value}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-brand-300 hover:text-brand-700"
                  >
                    <f.icon className="h-3.5 w-3.5" /> {f.label}
                  </Link>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <Link
                  href={`/content/items?segment=${seg.value}`}
                  className={`inline-flex items-center gap-1 font-semibold hover:underline ${seg.text}`}
                >
                  {seg.value === 'fmcg' ? 'FMCG' : 'Medical'} ka saara content dekhein{' '}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href={`/content/items/create?segment=${seg.value}`}
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900"
                >
                  <Plus className="h-3.5 w-3.5" /> Naya likhein
                </Link>
              </div>
            </div>
          ))}
        </div>

        {/* Quick nav */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: '/content/items', label: 'Content Library', desc: 'Saara content — topic, segment ya status se dhundein', icon: ListChecks },
            { href: '/content/topics', label: 'Topics', desc: 'Customer problems aur features ke topics', icon: FolderOpen },
            { href: '/approvals', label: 'Approvals', desc: 'Owner approval queue (WhatsApp)', icon: CheckCircle2 },
            { href: '/social', label: 'Publish', desc: 'Approved content Facebook / Instagram par bhejein', icon: Share2 },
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
              <PenLine className="h-4 w-4 text-brand-600" /> Haal hi me update hua content
            </h2>
            <Link href="/content/items" className="text-xs font-semibold text-brand-600 hover:underline">
              Saara dekhein
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80">
                <tr>
                  <th className="th">Title</th>
                  <th className="th">Type</th>
                  <th className="th">Segment</th>
                  <th className="th">Status</th>
                  <th className="th">Topic</th>
                  <th className="th text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                      Content load ho raha hai...
                    </td>
                  </tr>
                )}
                {!loading && recent.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                      Abhi koi content nahi hai.{' '}
                      <Link href="/content/items/create" className="font-semibold text-brand-600 hover:underline">
                        Pehla content likhein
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
                        <td className="td text-xs">{segmentLabel(item.businessSegment)}</td>
                        <td className="td">
                          <span className={`badge whitespace-nowrap ${st.color}`}>{st.label}</span>
                        </td>
                        <td className="td text-xs">{item.topic?.title || '—'}</td>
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
