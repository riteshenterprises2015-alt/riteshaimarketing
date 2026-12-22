'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  PieChart as PieChartIcon,
  LineChart,
  Clock,
  FileText,
  Mail,
  RefreshCw,
  Phone,
  TrendingUp,
  DollarSign,
  Users,
  Eye,
  ExternalLink,
  ChevronRight,
} from 'lucide-react';
import { api } from '@/lib/api';

interface AnalyticsSummary {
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
}

interface PlatformComparison {
  platform: string;
  views: number;
  reach: number;
  engagement: number;
  clicks: number;
  ctr: number;
  adSpendCents: number;
  conversions: number;
  cplCents: number;
}

interface TopicPerformance {
  topicId: string;
  topicTitle: string;
  category: string;
  contentCount: number;
  publishedCount: number;
  totalViews: number;
  totalEngagement: number;
  totalReach: number;
  avgCtr: number;
}

interface WeeklyReportData {
  period: { startDate: string; endDate: string };
  summary: AnalyticsSummary;
  platformComparison: PlatformComparison[];
  topicPerformance: TopicPerformance[];
  publishedThisWeek: number;
  totalReach: number;
  totalEngagement: number;
  totalAdSpendCents: number;
  totalAdSpendInr: number;
  bestPerformingTopics: TopicPerformance[];
  generatedAt: string;
}

const PLATFORM_COLORS: Record<string, string> = {
  youtube: 'bg-red-500',
  facebook: 'bg-blue-600',
  instagram: 'bg-purple-500',
  linkedin: 'bg-sky-700',
  google_ads: 'bg-green-500',
  meta_ads: 'bg-pink-500',
};

export default function AnalyticsPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [platforms, setPlatforms] = useState<PlatformComparison[]>([]);
  const [topics, setTopics] = useState<TopicPerformance[]>([]);
  const [weeklyReport, setWeeklyReport] = useState<WeeklyReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [sumRes, platRes, topicRes, reportRes] = await Promise.all([
          api.get<AnalyticsSummary>('/api/analytics/summary').catch(() => null),
          api.get<{ comparison: PlatformComparison[] }>('/api/analytics/platform-comparison').catch(() => ({ comparison: [] })),
          api.get<{ topics: TopicPerformance[] }>('/api/analytics/topics').catch(() => ({ topics: [] })),
          api.get<WeeklyReportData>('/api/analytics/weekly-report').catch(() => null),
        ]);

        if (mounted) {
          if (sumRes) setSummary(sumRes);
          if (platRes) setPlatforms(platRes.comparison);
          if (topicRes) setTopics(topicRes.topics);
          if (reportRes) setWeeklyReport(reportRes);
        }
      } catch (err: any) {
        if (mounted) setError(err.message || 'Failed to load analytics');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => { mounted = false; };
  }, []);

  const formatCurrency = (cents: number) => `₹${(cents / 100).toLocaleString()}`;
  const formatNumber = (n: number) => n.toLocaleString();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Marketing Analytics</h1>
            <p className="text-slate-600 dark:text-slate-400 mt-1">
              Views, reach, engagement, CTR, ad spend, and performance insights.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => router.push('/analytics/weekly-report')}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition flex items-center gap-2"
            >
              <FileText className="w-4 h-4" />
              Weekly Report
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
          </div>
        ) : !summary ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
            <p className="text-sm font-medium text-slate-900">Analytics could not be loaded</p>
            <p className="text-sm text-slate-600 mt-1">{error || 'The analytics service did not return a summary.'}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-md hover:bg-slate-800"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
              <StatCard
                title="Total Content"
                value={summary!.totalContent}
                icon={FileText}
                color="bg-blue-50 text-blue-600 border-blue-200"
              />
              <StatCard
                title="Published"
                value={summary!.published}
                icon={TrendingUp}
                color="bg-green-50 text-green-600 border-green-200"
              />
              <StatCard
                title="Pending Approval"
                value={summary!.pending}
                icon={Clock}
                color="bg-amber-50 text-amber-600 border-amber-200"
              />
              <StatCard
                title="Drafts"
                value={summary!.drafts}
                icon={FileText}
                color="bg-slate-50 text-slate-600 border-slate-200"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
              <StatCard
                title="Views"
                value={formatNumber(summary!.views)}
                icon={Eye}
                color="bg-indigo-50 text-indigo-600 border-indigo-200"
              />
              <StatCard
                title="Reach"
                value={formatNumber(summary!.reach)}
                icon={Users}
                color="bg-purple-50 text-purple-600 border-purple-200"
              />
              <StatCard
                title="Engagement"
                value={formatNumber(summary!.engagement)}
                icon={BarChart3}
                color="bg-rose-50 text-rose-600 border-rose-200"
              />
              <StatCard
                title="CTR"
                value={`${summary!.ctr.toFixed(1)}%`}
                icon={PieChartIcon}
                color="bg-orange-50 text-orange-600 border-orange-200"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
              <StatCard
                title="Ad Spend"
                value={formatCurrency(summary!.adSpendCents)}
                icon={DollarSign}
                color="bg-red-50 text-red-600 border-red-200"
              />
              <StatCard
                title="Conversions"
                value={formatNumber(summary!.conversions)}
                icon={Eye}
                color="bg-emerald-50 text-emerald-600 border-emerald-200"
              />
              <StatCard
                title="Cost per Lead"
                value={formatCurrency(summary!.cplCents)}
                icon={Mail}
                color="bg-indigo-50 text-indigo-600 border-indigo-200"
              />
              <StatCard
                title="Cost per Conversion"
                value={formatCurrency(summary!.costPerConversionCents)}
                icon={DollarSign}
                color="bg-cyan-50 text-cyan-600 border-cyan-200"
              />
            </div>

            {/* Platform Comparison */}
            <section className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Platform Comparison</h2>
              </div>
              <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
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
                        <th className="px-6 py-3 font-medium text-slate-500 text-right">CPL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                      {platforms.map((p) => (
                        <tr key={p.platform} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full ${PLATFORM_COLORS[p.platform] || 'bg-slate-400'}`}></span>
                              <span className="text-sm font-medium text-slate-900 dark:text-white capitalize">
                                {p.platform.replace('_', ' ')}
                              </span>
                            </div>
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
                          <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                            {formatCurrency(p.cplCents)}
                          </td>
                        </tr>
                      ))}
                      {platforms.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                            No platform data yet. Connect social & ads accounts and run metrics sync.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* Best Performing Topics */}
            <section className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Best Performing Topics</h2>
              </div>
              <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/50">
                      <tr>
                        <th className="px-6 py-3 font-medium text-slate-500">Topic</th>
                        <th className="px-6 py-3 font-medium text-slate-500 text-right">Category</th>
                        <th className="px-6 py-3 font-medium text-slate-500 text-right">Content</th>
                        <th className="px-6 py-3 font-medium text-slate-500 text-right">Published</th>
                        <th className="px-6 py-3 font-medium text-slate-500 text-right">Views</th>
                        <th className="px-6 py-3 font-medium text-slate-500 text-right">Engagement</th>
                        <th className="px-6 py-3 font-medium text-slate-500 text-right">Avg CTR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                      {topics.map((t) => (
                        <tr key={t.topicId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                          <td className="px-6 py-4 text-slate-900 dark:text-white font-medium">
                            {t.topicTitle}
                          </td>
                          <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right capitalize">
                            {t.category.replace(/_/g, ' ')}
                          </td>
                          <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                            {t.contentCount}
                          </td>
                          <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                            {t.publishedCount}
                          </td>
                          <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                            {formatNumber(t.totalViews)}
                          </td>
                          <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                            {formatNumber(t.totalEngagement)}
                          </td>
                          <td className="px-6 py-4 text-slate-600 dark:text-slate-400 text-right">
                            {t.avgCtr.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                      {topics.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-6 py-8 text-center text-slate-500">
                            No topic data yet. Publish content and collect metrics.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* Weekly Report Card */}
            <section className="mb-8">
              <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Clock className="w-5 h-5" />
                    Weekly Report
                  </h2>
                  <button
                    onClick={() => router.push('/analytics/weekly-report')}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-md transition"
                  >
                    View Full Report <ChevronRight className="w-4 h-4 ml-1" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Period</p>
                    <p className="text-lg font-semibold text-slate-900 dark:text-white">
                      {weeklyReport?.period.startDate.slice(0, 10)} to{' '}
                      {weeklyReport?.period.endDate.slice(0, 10)}
                    </p>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Published This Week</p>
                    <p className="text-lg font-semibold text-slate-900 dark:text-white">
                      {weeklyReport?.publishedThisWeek}
                    </p>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium">Weekly Ad Spend</p>
                    <p className="text-lg font-semibold text-slate-900 dark:text-white">
                      {formatCurrency(weeklyReport?.totalAdSpendCents || 0)}
                    </p>
                  </div>
                </div>
                <div className="mt-6">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Best performing topic this week:{' '}
                    {weeklyReport?.bestPerformingTopics[0]?.topicTitle || '—'}
                  </p>
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  color,
}: {
  title: string;
  value: number | string;
  icon: any;
  color: string;
}) {
  return (
    <div className={`bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 ${color}`}>
      <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-medium mb-2">
        {title}
      </p>
      <p className="text-2xl font-bold text-slate-900 dark:text-white">{value}</p>
      <div className="mt-2 flex items-center justify-end">
        <Icon className="w-5 h-5 text-slate-400 dark:text-slate-600" />
      </div>
    </div>
  );
}
