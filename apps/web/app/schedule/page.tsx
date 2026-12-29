'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Film,
  History,
  Image as ImageIcon,
  Pencil,
  RefreshCw,
  Send,
  BarChart3,
  AlertTriangle,
  FileEdit,
  ArrowRight,
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatLabel, statusInfo } from '@/lib/content-options';
import PublishPanel from '@/components/schedule/PublishPanel';
import HistoryPanel from '@/components/schedule/HistoryPanel';
import {
  formatDateTime,
  formatTime,
  getPrimaryMedia,
  latestVersionOf,
  orderedPlatforms,
  previewStatusFor,
  toLocalDateKey,
  type PreviewItem,
  type PreviewMedia,
} from '@/lib/content-preview';
import ContentMedia from '@/components/content/ContentMedia';
import PlatformPreviewGrid, { PlatformBadge, StatusPill } from '@/components/content/PlatformPreview';

interface ScheduleSummary {
  live: number;
  upcoming: number;
  duePending: number;
  livePosts?: number;
  failedPosts?: number;
  unscheduled?: number;
}

interface ScheduleResponse {
  items: PreviewItem[];
  unscheduled: PreviewItem[];
  summary?: ScheduleSummary;
  generatedAt?: string;
}

const EMPTY_SUMMARY: ScheduleSummary = { live: 0, upcoming: 0, duePending: 0 };

type ScheduleTabKey = 'schedule' | 'publish' | 'history';

const SCHEDULE_TABS: Array<{ key: ScheduleTabKey; label: string; icon: any }> = [
  { key: 'schedule', label: 'Schedule', icon: CalendarClock },
  { key: 'publish', label: 'Publish', icon: Send },
  { key: 'history', label: 'History', icon: History },
];

/** Normalise URL ?tab= / legacy hashes (#publish, #history) into a tab key. */
function tabFromLocation(search: string, hash: string): { tab: ScheduleTabKey; hash: string } {
  const params = new URLSearchParams(search);
  const raw = (params.get('tab') || '').toLowerCase();
  const cleanHash = hash.replace(/^#/, '').toLowerCase();
  if (raw === 'publish' || cleanHash === 'publish') return { tab: 'publish', hash: '' };
  if (raw === 'history' || cleanHash === 'history') return { tab: 'history', hash: '' };
  // Approvals were removed: old links now open the Schedule tab.
  if (raw === 'approvals' || cleanHash === 'approvals') return { tab: 'schedule', hash: '' };
  if (raw === 'schedule') return { tab: 'schedule', hash: cleanHash };
  // Legacy links from Social: /social#history or /social#publish redirect here as /schedule?tab=...
  return { tab: 'schedule', hash: cleanHash };
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** The day a post belongs to on the calendar (actual live day for published posts). */
function primaryDateOf(item: PreviewItem): Date | null {
  const iso =
    item.status === 'PUBLISHED' && item.publishedAt
      ? item.publishedAt
      : item.scheduledFor || item.publishedAt;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function chipClassFor(item: PreviewItem): string {
  const keys = orderedPlatforms(item).map((p) => previewStatusFor(item, p).key);
  if (keys.length > 0 && keys.every((k) => k === 'live')) return 'bg-green-50 border-green-300 text-green-900';
  if (keys.includes('live')) return 'bg-emerald-50 border-emerald-300 text-emerald-900';
  if (keys.includes('failed') || keys.includes('rejected')) return 'bg-red-50 border-red-200 text-red-800';
  if (keys.includes('pending')) return 'bg-amber-50 border-amber-200 text-amber-900';
  if (keys.includes('approved') || keys.includes('approved_scheduled') || keys.includes('approved_due')) {
    return 'bg-blue-50 border-blue-200 text-blue-800';
  }
  if (keys.includes('scheduled_draft')) return 'bg-sky-50 border-sky-200 text-sky-800';
  return 'bg-white border-slate-200 text-slate-600';
}

function MediaTile({ media }: { media: PreviewMedia | null }) {
  return (
    <div className="w-16 h-16 shrink-0 rounded-md overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center">
      {media ? (
        <ContentMedia media={media} variant="fill" />
      ) : (
        <ImageIcon className="w-5 h-5 text-slate-300" />
      )}
    </div>
  );
}

export default function SchedulePage() {
  const router = useRouter();
  const [items, setItems] = useState<PreviewItem[]>([]);
  const [unscheduled, setUnscheduled] = useState<PreviewItem[]>([]);
  const [summary, setSummary] = useState<ScheduleSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<ScheduleTabKey>('schedule');
  const [historyReloadKey, setHistoryReloadKey] = useState(0);

  const [monthCursor, setMonthCursor] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedKey, setSelectedKey] = useState<string>(() => toLocalDateKey(new Date()));
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const data = await api.get<ScheduleResponse>('/api/content/schedule');
      setItems(data.items || []);
      setUnscheduled(data.unscheduled || []);
      setSummary(
        data.summary
          ? { ...EMPTY_SUMMARY, ...data.summary, unscheduled: data.summary.unscheduled ?? (data.unscheduled || []).length }
          : { ...EMPTY_SUMMARY, unscheduled: (data.unscheduled || []).length }
      );
    } catch (err: any) {
      setError(err.message || 'Failed to load the schedule');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Open the tab requested via ?tab= or legacy hash (#publish / #history).
  useEffect(() => {
    const applyLocation = () => {
      const { tab: nextTab } = tabFromLocation(window.location.search, window.location.hash);
      setTab(nextTab);
    };
    applyLocation();
    window.addEventListener('hashchange', applyLocation);
    window.addEventListener('popstate', applyLocation);
    return () => {
      window.removeEventListener('hashchange', applyLocation);
      window.removeEventListener('popstate', applyLocation);
    };
  }, []);

  const selectTab = (next: ScheduleTabKey) => {
    setTab(next);
    if (next === 'history') setHistoryReloadKey((k) => k + 1);
    try {
      const url = next === 'schedule' ? '/schedule' : `/schedule?tab=${next}`;
      window.history.replaceState({}, '', url);
    } catch {
      /* history API unavailable — keep local state */
    }
  };

  // Item lists keyed by local calendar day.
  const itemsByDay = useMemo(() => {
    const map = new Map<string, PreviewItem[]>();
    const sorted = [...items].sort((a, b) => {
      const da = primaryDateOf(a)?.getTime() ?? 0;
      const db = primaryDateOf(b)?.getTime() ?? 0;
      return da - db;
    });
    for (const item of sorted) {
      const d = primaryDateOf(item);
      if (!d) continue;
      const key = toLocalDateKey(d);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return map;
  }, [items]);

  // Calendar grid cells for the visible month (full weeks, Sunday first).
  const cells = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((first.getDay() + daysInMonth) / 7) * 7;
    const gridStart = new Date(year, month, 1 - first.getDay());
    return Array.from({ length: totalCells }, (_, i) => {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      return { date: d, key: toLocalDateKey(d), inMonth: d.getMonth() === month };
    });
  }, [monthCursor]);

  const todayKey = toLocalDateKey(new Date());
  const selectedItems = itemsByDay.get(selectedKey) || [];

  const nextScheduledKey = useMemo(() => {
    const keys = Array.from(itemsByDay.keys()).filter((k) => k >= todayKey).sort();
    return keys[0] || null;
  }, [itemsByDay, todayKey]);

  // Fallback counts if an older API response without `summary` is returned.
  const localSummary = useMemo<ScheduleSummary>(() => {
    const now = Date.now();
    const counts: ScheduleSummary = { ...EMPTY_SUMMARY, unscheduled: unscheduled.length };
    for (const item of items) {
      if (item.status === 'PUBLISHED') counts.live += 1;
      else if (item.scheduledFor) {
        const t = new Date(item.scheduledFor).getTime();
        if (!Number.isNaN(t)) {
          if (t > now) counts.upcoming += 1;
          else counts.duePending += 1;
        }
      }
    }
    return counts;
  }, [items, unscheduled.length]);

  const stats = summary;
  const summaryCards: Array<{
    key: string;
    label: string;
    hint: string;
    value: number;
    tone: string;
    valueTone: string;
    icon: any;
  }> = [
    {
      key: 'live',
      label: 'Live posts',
      hint: 'Published posts',
      value: stats.live ?? localSummary.live,
      tone: 'hover:border-emerald-300 hover:bg-emerald-50/60',
      valueTone: 'text-emerald-700',
      icon: CheckCircle2,
    },
    {
      key: 'upcoming',
      label: 'Upcoming',
      hint: 'Scheduled — publishes automatically',
      value: stats.upcoming ?? localSummary.upcoming,
      tone: 'hover:border-brand-300 hover:bg-brand-50/60',
      valueTone: 'text-brand-700',
      icon: Clock,
    },
    {
      key: 'due',
      label: 'Due pending',
      hint: 'Past due — auto-publishing or needs attention',
      value: stats.duePending ?? localSummary.duePending,
      tone: 'hover:border-amber-300 hover:bg-amber-50/60',
      valueTone: 'text-amber-700',
      icon: AlertTriangle,
    },
    {
      key: 'unscheduled',
      label: 'Unscheduled drafts',
      hint: 'Drafts without a time or channel',
      value: stats.unscheduled ?? unscheduled.length,
      tone: 'hover:border-slate-300 hover:bg-slate-50',
      valueTone: 'text-slate-700',
      icon: FileEdit,
    },
  ];

  const changeMonth = (delta: number) => {
    setMonthCursor((prev) => {
      const next = new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
      setSelectedKey(toLocalDateKey(next));
      return next;
    });
  };

  const goToToday = () => {
    const today = new Date();
    setMonthCursor(startOfMonth(today));
    setSelectedKey(toLocalDateKey(today));
  };

  const selectDay = (date: Date) => {
    setSelectedKey(toLocalDateKey(date));
    if (date.getMonth() !== monthCursor.getMonth() || date.getFullYear() !== monthCursor.getFullYear()) {
      setMonthCursor(startOfMonth(date));
    }
  };

  const toggleExpanded = (itemId: string) => {
    setExpandedId((prev) => (prev === itemId ? null : itemId));
  };

  /**
   * Inline correction from a platform preview. Saves via the edit endpoint
   * (which resets the item to DRAFT and, for live posts, starts a new DRAFT revision
   * revision) and refreshes the board. Errors bubble up to the inline editor.
   */
  const quickEdit = async (itemId: string, patch: Record<string, any>) => {
    setError('');
    setNotice('');
    const res = await api.patch<any>(`/api/content/items/${itemId}/edit`, patch);
    setNotice(res.message || 'Correction saved.');
    await load();
  };

  const quickSchedule = async (item: PreviewItem) => {
    setError('');
    setNotice('');
    const value = scheduleInputs[item.id];
    if (!value) {
      setError('Pick a date and time first.');
      return;
    }
    const when = new Date(value);
    if (Number.isNaN(when.getTime())) {
      setError('Scheduled date/time is invalid.');
      return;
    }
    if (when.getTime() <= Date.now()) {
      setError('Scheduled time must be in the future.');
      return;
    }
    setBusy(`schedule:${item.id}`);
    try {
      const res = await api.post<any>(`/api/content/items/${item.id}/schedule`, {
        scheduled_for: when.toISOString(),
      });
      setNotice(res.message || 'Schedule saved.');
      setScheduleInputs((prev) => ({ ...prev, [item.id]: '' }));
      await load();
      setMonthCursor(startOfMonth(when));
      setSelectedKey(toLocalDateKey(when));
      setExpandedId(item.id);
    } catch (err: any) {
      setError(err.message || 'Failed to schedule post');
    } finally {
      setBusy(null);
    }
  };

  // Day-wise upload counts for the days of the currently visible month.
  const monthUploads = useMemo(() => {
    const entries: Array<{
      key: string;
      date: Date;
      count: number;
      scheduled: number;
      published: number;
    }> = [];
    for (const cell of cells) {
      if (!cell.inMonth) continue;
      const dayItems = itemsByDay.get(cell.key) || [];
      if (dayItems.length === 0) continue;
      const published = dayItems.filter((it) => it.status === 'PUBLISHED' && Boolean(it.publishedAt)).length;
      entries.push({
        key: cell.key,
        date: cell.date,
        count: dayItems.length,
        scheduled: dayItems.length - published,
        published,
      });
    }
    return entries;
  }, [cells, itemsByDay]);
  const monthUploadTotal = useMemo(
    () => monthUploads.reduce((sum, entry) => sum + entry.count, 0),
    [monthUploads]
  );

  const selectedDate = new Date(`${selectedKey}T00:00:00`);

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-sm text-slate-500">
              <Link href="/content" className="hover:text-brand-700">Content</Link>
              <span>/</span>
              <span className="text-slate-700">Schedule</span>
            </div>
            <h1 className="page-title flex items-center gap-2">
              <CalendarClock className="w-6 h-6 text-brand-600" /> Schedule &amp; Publishing
            </h1>
            <p className="page-subtitle max-w-2xl">
              Plan posts on the calendar, see how many uploads are scheduled each day, publish on demand and review
              publishing history. Scheduled posts publish automatically at their scheduled time — no approval needed.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (tab === 'history') setHistoryReloadKey((k) => k + 1);
                load();
              }}
              disabled={loading}
              className="btn-secondary btn-sm"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <Link href="/schedule/report" className="btn-primary btn-sm">
              <BarChart3 className="w-4 h-4" /> View report
            </Link>
            <Link href="/content/items" className="btn-secondary btn-sm">
              All content
            </Link>
          </div>
        </div>

        {notice && (
          <div className="alert-success mb-4" role="status">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="alert-error mb-4" role="alert">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {/* Section tabs: Schedule (calendar) · Publish · History */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm"
            role="tablist"
            aria-label="Schedule sections"
          >
            {SCHEDULE_TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-schedule-tab={t.key}
                  onClick={() => selectTab(t.key)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                    active ? 'bg-brand-gradient text-white shadow-brand' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" /> {t.label}
                </button>
              );
            })}
          </div>
          {tab === 'publish' && (
            <Link
              href="/social"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-brand-700"
            >
              Manage connected accounts <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {tab === 'publish' && (
          <PublishPanel onPublished={() => setHistoryReloadKey((k) => k + 1)} />
        )}
        {tab === 'history' && <HistoryPanel reloadKey={historyReloadKey} />}

        {tab === 'schedule' && (
          <>
        {/* Clickable summary — click any number to open the day-wise report */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Schedule summary — click a number to see the day-wise report
          </p>
          <Link href="/schedule/report" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
            Full report <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {summaryCards.map((c) => {
            const Icon = c.icon;
            return (
              <Link
                key={c.key}
                href={`/schedule/report?bucket=${c.key}`}
                data-schedule-summary={c.key}
                className={`card group p-4 transition ${c.tone}`}
                title={`${c.label} — open report`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{c.label}</p>
                  <Icon className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-slate-600" />
                </div>
                <p className={`mt-0.5 font-display text-2xl font-extrabold ${c.valueTone}`}>
                  {loading ? '—' : c.value}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">{c.hint}</p>
                <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 group-hover:underline">
                  View report <ArrowRight className="h-3 w-3" />
                </p>
              </Link>
            );
          })}
        </div>

        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* Calendar */}
          <div className="card overflow-hidden" data-schedule-calendar>
            <div className="flex items-center justify-between gap-2 p-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => changeMonth(-1)}
                  aria-label="Previous month"
                  className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-600"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => changeMonth(1)}
                  aria-label="Next month"
                  className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-600"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <h2 className="text-base font-semibold text-slate-900 ml-1" data-calendar-month>
                  {MONTH_NAMES[monthCursor.getMonth()]} {monthCursor.getFullYear()}
                </h2>
              </div>
              <button
                type="button"
                onClick={goToToday}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                Today
              </button>
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[720px]">
                <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
                  {WEEKDAYS.map((d) => (
                    <div key={d} className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 text-center">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {cells.map(({ date, key, inMonth }) => {
                    const dayItems = itemsByDay.get(key) || [];
                    const isSelected = key === selectedKey;
                    const isToday = key === todayKey;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => selectDay(date)}
                        data-calendar-day={key}
                        className={`text-left align-top min-h-[104px] p-1.5 border-b border-r border-slate-100 transition relative ${
                          isSelected ? 'bg-blue-50 ring-2 ring-inset ring-blue-500 z-10' : 'hover:bg-slate-50'
                        } ${inMonth ? 'bg-white' : 'bg-slate-50/70'}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold ${
                              isToday
                                ? 'bg-blue-600 text-white'
                                : inMonth
                                ? 'text-slate-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {date.getDate()}
                          </span>
                          {dayItems.length > 0 && (
                            <span
                              data-calendar-count={key}
                              className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-700 border border-brand-200"
                              title={`${dayItems.length} ${dayItems.length === 1 ? 'upload' : 'uploads'} on this day`}
                            >
                              {dayItems.length} {dayItems.length === 1 ? 'upload' : 'uploads'}
                            </span>
                          )}
                          {dayItems.length > 3 && (
                            <span className="text-[10px] font-semibold text-slate-500">+{dayItems.length - 3} more</span>
                          )}
                        </div>
                        <div className="space-y-1">
                          {dayItems.slice(0, 3).map((item) => {
                            const d = primaryDateOf(item);
                            return (
                              <div
                                key={item.id}
                                data-calendar-item={item.id}
                                className={`rounded border px-1.5 py-1 text-[10px] leading-tight ${chipClassFor(item)}`}
                              >
                                <div className="flex items-center gap-1">
                                  <span className="font-semibold shrink-0">
                                    {d ? formatTime(d.toISOString()) : ''}
                                  </span>
                                  <span className="truncate font-medium">{item.title}</span>
                                </div>
                                <div className="flex items-center gap-0.5 mt-0.5">
                                  {orderedPlatforms(item).slice(0, 4).map((p) => (
                                    <PlatformBadge key={p} platform={p} size="sm" />
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 text-[11px] text-slate-600 border-t border-slate-200 bg-slate-50/60">
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-green-400 border border-green-500" /> Live</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-blue-300 border border-blue-400" /> Scheduled — auto-publishes</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-sky-300 border border-sky-400" /> Draft scheduled</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-300 border border-amber-400" /> Due — publishing</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-red-300 border border-red-400" /> Failed / rejected</span>
            </div>

            {/* Day-wise upload counts for the visible month */}
            <div className="border-t border-slate-200 p-4" data-daywise-counts>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Uploads by day — {MONTH_NAMES[monthCursor.getMonth()]} {monthCursor.getFullYear()}
                </p>
                <p className="text-[11px] text-slate-500">
                  {monthUploads.length} {monthUploads.length === 1 ? 'day' : 'days'} with uploads · {monthUploadTotal}{' '}
                  {monthUploadTotal === 1 ? 'post' : 'posts'} in total
                </p>
              </div>
              {monthUploads.length === 0 ? (
                <p className="text-xs text-slate-500">No posts scheduled or published this month yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {monthUploads.map((entry) => (
                    <button
                      key={entry.key}
                      type="button"
                      data-daywise-count={entry.key}
                      onClick={() => selectDay(entry.date)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        entry.key === selectedKey
                          ? 'border-brand-400 bg-brand-50 text-brand-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/60'
                      }`}
                    >
                      {entry.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                      <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {entry.count}
                      </span>
                      {entry.scheduled > 0 && (
                        <span className="text-[10px] font-medium text-slate-500">
                          {entry.scheduled} scheduled{entry.published > 0 ? ` · ${entry.published} live` : ''}
                        </span>
                      )}
                      {entry.scheduled === 0 && entry.published > 0 && (
                        <span className="text-[10px] font-medium text-emerald-600">live</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Selected day agenda */}
          <div className="space-y-4" data-schedule-agenda={selectedKey}>
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
              <div className="p-4 border-b border-slate-200 flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Day agenda</p>
                  <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                    {Number.isNaN(selectedDate.getTime())
                      ? selectedKey
                      : selectedDate.toLocaleDateString('en-IN', {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                  </h2>
                </div>
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                  {selectedItems.length} {selectedItems.length === 1 ? 'post' : 'posts'}
                </span>
              </div>

              {loading ? (
                <div className="p-8 text-center text-sm text-slate-500">Loading schedule...</div>
              ) : selectedItems.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <CalendarClock className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm text-slate-500">No posts scheduled or published on this day.</p>
                  {nextScheduledKey && (
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date(`${nextScheduledKey}T00:00:00`);
                        selectDay(d);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                    >
                      Jump to next scheduled day ({nextScheduledKey})
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {selectedItems.map((item) => {
                    const expanded = expandedId === item.id;
                    const platforms = orderedPlatforms(item);
                    const version = latestVersionOf(item);
                    const media = getPrimaryMedia(item);
                    const st = statusInfo(item.status);
                    const shownDate = primaryDateOf(item);
                    return (
                      <div key={item.id} data-schedule-row={item.id} className="bg-white">
                        <div className="p-4 space-y-3">
                          <div className="flex items-start gap-3">
                            <MediaTile media={media} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2 flex-wrap">
                                <Link
                                  href={`/content/items/${item.id}`}
                                  className="text-sm font-semibold text-slate-900 hover:text-blue-600 break-words"
                                >
                                  {item.title}
                                </Link>
                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${st.color}`}>
                                  {st.label}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {formatLabel(item.format)}
                                {version ? ` · v${version.versionNumber}` : ' · No version yet'}
                                {item.topic?.title ? ` · ${item.topic.title}` : ''}
                              </p>
                              <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                                {item.scheduledFor && (
                                  <p className="flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    {item.status === 'PUBLISHED' ? 'Scheduled' : 'Goes live'}{' '}
                                    <strong>{formatDateTime(item.scheduledFor)}</strong>
                                  </p>
                                )}
                                {item.scheduledFor && item.status !== 'PUBLISHED' && (
                                  <p className="text-[11px] text-blue-700">
                                    Auto-publishes at the scheduled time — no approval needed.
                                  </p>
                                )}
                                {item.publishedAt && (
                                  <p className="flex items-center gap-1.5 text-green-700">
                                    <Send className="w-3.5 h-3.5 shrink-0" />
                                    Published <strong>{formatDateTime(item.publishedAt)}</strong>
                                  </p>
                                )}
                                {!item.scheduledFor && !item.publishedAt && shownDate && (
                                  <p>{formatDateTime(shownDate.toISOString())}</p>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Per-platform status at a glance */}
                          {platforms.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {platforms.map((p) => (
                                <span
                                  key={p}
                                  className="inline-flex items-center gap-1.5 pl-1 pr-1.5 py-0.5 rounded-full border border-slate-200 bg-slate-50"
                                >
                                  <PlatformBadge platform={p} size="sm" />
                                  <StatusPill status={previewStatusFor(item, p)} />
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleExpanded(item.id)}
                              data-preview-toggle={item.id}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-md border inline-flex items-center gap-1.5 ${
                                expanded
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                              }`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              {expanded ? 'Hide live look' : 'See how it will look live'}
                            </button>
                            <Link
                              href={`/content/items/${item.id}?tab=edit`}
                              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                            >
                              <Pencil className="w-3.5 h-3.5" /> Full edit
                            </Link>
                            <Link
                              href={`/content/items/${item.id}`}
                              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            >
                              Open content
                            </Link>
                          </div>
                        </div>

                        {expanded && (
                          <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3" data-schedule-previews={item.id}>
                            <p className="text-xs text-slate-600">
                              Live look for every target platform. Use <strong>Correct here</strong> on a card to fix the
                              text inline — saving updates the post (and on a live post creates a new DRAFT version). The
                              corrected post will publish automatically at its scheduled time.
                            </p>
                            <PlatformPreviewGrid
                              item={item}
                              onQuickEdit={(patch) => quickEdit(item.id, patch)}
                              onEditAll={() => router.push(`/content/items/${item.id}?tab=edit`)}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Unscheduled drafts */}
        <div className="card mt-6 overflow-hidden" data-unscheduled-list>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Unscheduled drafts ({unscheduled.length})</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Pick a date and time to put a draft on the calendar. The post publishes automatically at the
                scheduled date and time — no approval is needed.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading...</div>
          ) : unscheduled.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No unscheduled drafts. Everything is on the calendar.</div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[520px] overflow-y-auto">
              {unscheduled.map((item) => {
                const media = getPrimaryMedia(item);
                const version = latestVersionOf(item);
                const st = statusInfo(item.status);
                const inputId = `schedule-input-${item.id}`;
                return (
                  <div key={item.id} className="p-4 flex flex-col lg:flex-row lg:items-center gap-3" data-unscheduled-row={item.id}>
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {media ? (
                        <MediaTile media={media} />
                      ) : (
                        <div className="w-12 h-12 shrink-0 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-300">
                          {item.format === 'reel' || item.format === 'short_video' || item.format === 'youtube_video' ? (
                            <Film className="w-5 h-5" />
                          ) : (
                            <ImageIcon className="w-5 h-5" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link href={`/content/items/${item.id}`} className="text-sm font-medium text-slate-900 hover:text-blue-600 break-words">
                            {item.title}
                          </Link>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${st.color}`}>{st.label}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {formatLabel(item.format)}
                          {version ? ` · v${version.versionNumber}` : ' · No version yet'}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {orderedPlatforms(item).map((p) => (
                            <PlatformBadge key={p} platform={p} size="sm" />
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor={inputId} className="sr-only">Schedule date and time</label>
                      <input
                        id={inputId}
                        type="datetime-local"
                        value={scheduleInputs[item.id] || ''}
                        onChange={(e) =>
                          setScheduleInputs((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => quickSchedule(item)}
                        disabled={busy !== null || !scheduleInputs[item.id]}
                        data-schedule-btn={item.id}
                        className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-md disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        {busy === `schedule:${item.id}` ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CalendarClock className="w-3.5 h-3.5" />
                        )}
                        Schedule post
                      </button>
                      <Link
                        href={`/content/items/${item.id}`}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      >
                        Preview
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
}
