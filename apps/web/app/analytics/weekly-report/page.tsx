'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Clock,
  FileText,
  Mail,
  Phone,
  RefreshCw,
  CheckCircle,
  ExternalLink,
  TrendingUp,
  Eye,
  DollarSign,
  Users,
} from 'lucide-react';
import { api } from '@/lib/api';
import { isAdminOrOwner } from '@/lib/auth';

interface WeeklyReportData {
  period: { startDate: string; endDate: string };
  summary: {
    totalContent: number;
    published: number;
    pending: number;
    drafts: number;
    views: number;
    reach: number;
    engagement: number;
    clicks: number;
    ctr: number;
    adSpendCents: number;
    adSpendInr: number;
    conversions: number;
    costPerConversionCents: number;
    cplCents: number;
    cplInr: number;
  };
  platformComparison: Array<{
    platform: string;
    views: number;
    reach: number;
    engagement: number;
    clicks: number;
    ctr: number;
    adSpendCents: number;
    conversions: number;
    cplCents: number;
  }>;
  topicPerformance: Array<{
    topicId: string;
    topicTitle: string;
    category: string;
    contentCount: number;
    publishedCount: number;
    totalViews: number;
    totalEngagement: number;
    totalReach: number;
    avgCtr: number;
  }>;
  publishedThisWeek: number;
  totalReach: number;
  totalEngagement: number;
  totalAdSpendCents: number;
  totalAdSpendInr: number;
  bestPerformingTopics: Array<{
    topicId: string;
    topicTitle: string;
    category: string;
    contentCount: number;
    publishedCount: number;
    totalViews: number;
    totalEngagement: number;
    totalReach: number;
    avgCtr: number;
  }>;
  generatedAt: string;
}

const formatCurrency = (cents: number) => `₹${(cents / 100).toLocaleString()}`;
const formatNumber = (n: number) => n.toLocaleString();

export default function WeeklyReportPage() {
  const router = useRouter();
  const [report, setReport] = useState<WeeklyReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [canSend, setCanSend] = useState(false);

  useEffect(() => {
    let mounted = true;
    setCanSend(isAdminOrOwner());
    async function load() {
      try {
        const data = await api.get<WeeklyReportData>('/api/analytics/weekly-report');
        if (mounted) setReport(data);
      } catch (err: any) {
        if (mounted) setError(err.message || 'Failed to load weekly report');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => { mounted = false; };
  }, []);

  const [sendNotice, setSendNotice] = useState('');
  const [sending, setSending] = useState(false);

  const sendReport = async () => {
    setSendNotice('');
    setSending(true);
    try {
      const res = await api.post<any>('/api/analytics/send-weekly-report');
      if (res.sent) {
        setSendNotice(res.message || (res.mock ? 'Simulated in MOCK WhatsApp mode (not delivered).' : 'Weekly report sent via WhatsApp.'));
      } else {
        setSendNotice('Failed to send: ' + (res.error || 'unknown error'));
      }
    } catch (err: any) {
      setSendNotice('Failed to send: ' + (err.message || 'unknown error'));
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-4"></div>
          <p className="text-slate-600 dark:text-slate-400">Loading weekly report...</p>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen bg-slate-50 py-16">
        <div className="max-w-xl mx-auto px-4 text-center">
          <h1 className="text-lg font-semibold text-slate-900">Weekly report unavailable</h1>
          <p className="text-sm text-slate-600 mt-1">{error || 'Could not load the report.'}</p>
          <button onClick={() => router.push('/analytics')} className="mt-4 px-4 py-2 bg-slate-900 text-white text-sm rounded-md">
            Back to Analytics
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <ArrowLeft className="w-4 h-4 text-slate-400 hover:text-slate-600 cursor-pointer" />
            <a
              href="/analytics"
              className="text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              Analytics
            </a>
          </div>
          <div className="flex items-center gap-2">
            {canSend ? (
              <button
                onClick={sendReport}
                disabled={sending}
                className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-md transition flex items-center gap-2 disabled:opacity-50"
              >
                <Phone className="w-4 h-4" />
                {sending ? 'Sending...' : 'Send via WhatsApp'}
              </button>
            ) : (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2">
                Only owner/admin can send this report via WhatsApp
              </span>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-6 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        {sendNotice && (
          <div className="mb-6 p-4 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-sm flex items-start gap-2">
            <Phone className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{sendNotice}</span>
          </div>
        )}

        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-8">
          {/* Header */}
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Weekly Marketing Report</h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Report period:{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {report!.period.startDate.slice(0, 10)} to{' '}
                {report!.period.endDate.slice(0, 10)}
              </span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Generated: {new Date(report!.generatedAt).toLocaleString()}
            </p>
          </div>

          {/* Key Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Published This Week</p>
                  <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1">
                    {report!.publishedThisWeek}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
                  <TrendingUp className="w-5 h-5" />
                </div>
              </div>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Total Reach</p>
                  <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1">
                    {formatNumber(report!.totalReach)}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Ad Spend</p>
                  <p className="text-3xl font-bold text-slate-900 dark:text-white mt-1">
                    {formatCurrency(report!.totalAdSpendCents)}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-red-100 text-red-600 flex items-center justify-center">
                  <DollarSign className="w-5 h-5" />
                </div>
              </div>
            </div>
          </div>

          {/* Summary Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
              <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Views</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {formatNumber(report!.summary.views)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
              <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Engagement</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {formatNumber(report!.summary.engagement)}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
              <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">CTR</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {report!.summary.ctr.toFixed(1)}%
              </p>
            </div>
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
              <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Cost per Lead</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {formatCurrency(report!.summary.cplCents)}
              </p>
            </div>
          </div>

          {/* Platform Comparison */}
          <div className="mb-8">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Platform Comparison</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-6 py-3 font-medium text-slate-500">Platform</th>
                    <th className="px-6 py-3 font-medium text-slate-500 text-right">Views</th>
                    <th className="px-6 py-3 font-medium text-slate-500 text-right">Reach</th>
                    <th className="px-6 py-3 font-medium text-slate-500 text-right">Engagement</th>
                    <th className="px-6 py-3 font-medium text-slate-500 text-right">CTR</th>
                    <th className="px-6 py-3 font-medium text-slate-500 text-right">Ad Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                  {report!.platformComparison.map((p) => (
                    <tr key={p.platform} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                      <td className="px-6 py-4 text-slate-900 dark:text-white capitalize">
                        {p.platform.replace('_', ' ')}
                      </td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                        {formatNumber(p.views)}
                      </td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                        {formatNumber(p.reach)}
                      </td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                        {formatNumber(p.engagement)}
                      </td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                        {p.ctr.toFixed(1)}%
                      </td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                        {formatCurrency(p.adSpendCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Best Performing Topics */}
          <div className="mb-8">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Best Performing Topics</h3>
            <div className="space-y-3">
              {report!.bestPerformingTopics.map((t, i) => (
                <div key={t.topicId} className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        #{i + 1} {t.topicTitle}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                        {t.category.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {formatNumber(t.totalViews)} views
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.publishedCount} published
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-8 flex gap-4">
            <button
              onClick={() => router.push('/analytics')}
              className="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition"
            >
              Back to Analytics
            </button>
            {canSend && (
              <button
                onClick={sendReport}
                disabled={sending}
                className="px-6 py-3 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-md transition flex items-center gap-2 disabled:opacity-50"
              >
                <Phone className="w-4 h-4" />
                {sending ? 'Sending...' : 'Send Report via WhatsApp'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
