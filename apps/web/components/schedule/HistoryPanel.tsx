'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';

interface PublishedItem {
  id: string;
  platform: string;
  status: string;
  externalPostId?: string | null;
  externalUrl?: string | null;
  publishedAt?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  contentItem?: { id: string; title: string; format?: string } | null;
}

export const PUBLISH_STATUS_STYLES: Record<string, string> = {
  PUBLISHED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  SCHEDULED: 'border-blue-200 bg-blue-50 text-blue-700',
  FAILED: 'border-red-200 bg-red-50 text-red-700',
  CANCELLED: 'border-slate-200 bg-slate-100 text-slate-600',
};

function platformLabel(platform: string): string {
  if (platform === 'facebook') return 'Facebook Page';
  if (platform === 'instagram') return 'Instagram';
  if (platform === 'youtube') return 'YouTube';
  if (platform === 'linkedin') return 'LinkedIn';
  return platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : 'Other';
}

export default function HistoryPanel({ reloadKey = 0 }: { reloadKey?: number }) {
  const [published, setPublished] = useState<PublishedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ published?: PublishedItem[] }>('/api/social/published');
      setPublished(data.published || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load publishing history');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const handleRetry = async (id: string) => {
    setError('');
    setNotice('');
    setBusyId(id);
    try {
      const response = await api.post<any>(`/api/social/publish/${id}/retry`);
      if (response.success) {
        setNotice('Publishing retried successfully.');
      } else {
        setError(`Retry failed: ${response.error || 'Unknown error'}`);
      }
      await load();
    } catch (err: any) {
      setError(err.message || 'Retry failed');
      await load().catch(() => undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (id: string) => {
    if (!window.confirm('Cancel this scheduled publish?')) return;
    setError('');
    setNotice('');
    setBusyId(id);
    try {
      await api.post(`/api/social/publish/${id}/cancel`);
      setNotice('Scheduled publish cancelled.');
      await load();
    } catch (err: any) {
      setError(err.message || 'Cancel failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section id="history" className="scroll-mt-24" data-history-panel>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title">Publishing History</h2>
          <p className="mt-0.5 text-sm text-slate-500">A real record of every publish attempt.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="badge border-slate-200 bg-white text-slate-600">{published.length} records</span>
          <button type="button" onClick={load} disabled={loading} className="btn-secondary btn-sm">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="alert-success mb-4">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="alert-error mb-4">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="table-shell">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80">
              <tr>
                <th className="th">Content</th>
                <th className="th">Platform</th>
                <th className="th">Status</th>
                <th className="th">Post</th>
                <th className="th">Published At</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {published.map((p) => (
                <tr key={p.id} data-history-row={p.id} className="transition hover:bg-slate-50/70">
                  <td className="td">
                    <div className="max-w-[240px] truncate font-semibold text-slate-900">
                      {p.contentItem?.title || 'Content'}
                    </div>
                    {p.errorMessage && (
                      <div className="mt-0.5 max-w-[280px] text-xs text-red-600">{p.errorMessage}</div>
                    )}
                  </td>
                  <td className="td">{platformLabel(p.platform)}</td>
                  <td className="td">
                    <span className={`badge ${PUBLISH_STATUS_STYLES[p.status] || PUBLISH_STATUS_STYLES.CANCELLED}`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="td font-mono text-xs">
                    {p.externalPostId || '—'}
                    {p.externalUrl && (
                      <a
                        href={p.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-2 inline-flex items-center gap-0.5 text-brand-600 hover:text-brand-800"
                        title="Open post"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </td>
                  <td className="td text-xs">
                    {p.publishedAt ? new Date(p.publishedAt).toLocaleString('en-IN') : '—'}
                  </td>
                  <td className="td text-right">
                    {p.status === 'FAILED' && (
                      <button
                        type="button"
                        onClick={() => handleRetry(p.id)}
                        disabled={busyId === p.id}
                        className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 transition hover:bg-amber-100 disabled:opacity-50"
                      >
                        Retry
                      </button>
                    )}
                    {p.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        onClick={() => handleCancel(p.id)}
                        disabled={busyId === p.id}
                        className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    )}
                    {p.status !== 'FAILED' && p.status !== 'SCHEDULED' && (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && published.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                    No publishing history yet. Publish content to your connected Facebook or Instagram account — now or
                    automatically at its scheduled time.
                  </td>
                </tr>
              )}
              {loading && published.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                    Loading publishing history...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
