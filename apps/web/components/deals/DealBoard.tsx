'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CalendarX2,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import Pagination from '@/components/ui/Pagination';
import Modal from '@/components/ui/Modal';
import DealFormModal from '@/components/deals/DealFormModal';
import OutstandingImportModal from '@/components/deals/OutstandingImportModal';
import {
  DEAL_PRIORITIES,
  DEAL_PRIORITY_LABELS,
  DEAL_TYPE_DESCRIPTIONS,
  DEAL_TYPE_LABELS,
  dealStatusBadgeClass,
  dealStatusLabel,
  formatDate,
  formatINR,
  isExpiredDate,
  outstandingBalance,
  priorityBadgeClass,
  priorityLabel,
  statusOptionsFor,
  type DealListResponse,
  type DealRow,
  type DealType,
  type OutletOption,
  type StaffRow,
} from '@/lib/deals';

export type BoardType = Exclude<DealType, 'ORDER' | 'QUOTATION'>;

const PAGE_SIZE = 20;

interface BoardConfig {
  eyebrow: string;
  title: string;
  addLabel: string;
  emptyTitle: string;
  emptyHint: string;
  icon: any;
}

const BOARD_CONFIG: Record<BoardType, BoardConfig> = {
  COMPLAINT: {
    eyebrow: 'Deal · Complaint',
    title: 'Complaint Deals',
    addLabel: 'Add Complaint',
    emptyTitle: 'No complaints yet',
    emptyHint: 'Log a complaint raised by an outlet. You can also add one from Outlet Master by clicking the outlet name.',
    icon: AlertCircle,
  },
  TASK: {
    eyebrow: 'Deal · Task',
    title: 'Task Deals',
    addLabel: 'Add Task',
    emptyTitle: 'No tasks yet',
    emptyHint: 'Assign a task to an outlet and update its status as the field team completes it.',
    icon: ClipboardList,
  },
  LEAD: {
    eyebrow: 'Deal · Lead',
    title: 'Lead Deals',
    addLabel: 'Add Lead',
    emptyTitle: 'No leads yet',
    emptyHint: 'Track outlet-level leads from first contact to closure.',
    icon: Users,
  },
  OUTSTANDING: {
    eyebrow: 'Deal · Outstanding',
    title: 'Outstanding Deals',
    addLabel: 'Add Outstanding',
    emptyTitle: 'No outstanding payments yet',
    emptyHint: 'Record pending payment from an outlet and update the received amount as money comes in.',
    icon: IndianRupee,
  },
  EXPIRY: {
    eyebrow: 'Deal · Expiry',
    title: 'Expiry Deals',
    addLabel: 'Add Expiry',
    emptyTitle: 'No expiry entries yet',
    emptyHint: 'Record expired or near-expiry stock at an outlet and track its claim status.',
    icon: CalendarX2,
  },
  HIGHLIGHT: {
    eyebrow: 'Deal · Highlight Point',
    title: 'Highlight Points',
    addLabel: 'Add Highlight Point',
    emptyTitle: 'No highlight points yet',
    emptyHint: 'Note important observations about outlets — preferred timing, competition, payment habits and more.',
    icon: Star,
  },
};

const selectCls = 'input !py-2 text-sm';

export default function DealBoard({ type }: { type: BoardType }) {
  const config = BOARD_CONFIG[type];
  const Icon = config.icon;
  const typeLabel = DEAL_TYPE_LABELS[type];

  const [data, setData] = useState<DealListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('ALL');
  const [priority, setPriority] = useState('ALL');
  const [assignedToId, setAssignedToId] = useState('');
  const [outletId, setOutletId] = useState('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);

  const [formState, setFormState] = useState<{ mode: 'create' | 'edit'; deal?: DealRow } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DealRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deletedView, setDeletedView] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkConfirm, setBulkConfirm] = useState<'delete' | 'restore' | null>(null);

  const requestSeq = useRef(0);
  const hasDataRef = useRef(false);
  hasDataRef.current = data !== null;

  // Reset filters when switching between deal boards.
  useEffect(() => {
    setPage(1);
    setStatus('ALL');
    setPriority('ALL');
    setAssignedToId('');
    setOutletId('');
    setQInput('');
    setQ('');
    setData(null);
    setError('');
    setNotice('');
    setFormState(null);
    setDeleteTarget(null);
    setDeletedView(false);
    setSelected(new Set());
    setImportOpen(false);
    setBulkConfirm(null);
  }, [type]);

  useEffect(() => {
    setSelected(new Set());
  }, [deletedView, page, status, q, reloadTick]);

  // Reference data for filters / form helpers.
  useEffect(() => {
    let cancelled = false;
    const loadRefs = async () => {
      const [staffRes, outletRes] = await Promise.allSettled([
        api.get<{ staff: StaffRow[] }>('/api/staff?activeOnly=true'),
        api.get<{ outlets: OutletOption[] }>('/api/outlets/options'),
      ]);
      if (cancelled) return;
      if (staffRes.status === 'fulfilled') setStaff(staffRes.value?.staff || []);
      if (outletRes.status === 'fulfilled') setOutlets(outletRes.value?.outlets || []);
    };
    void loadRefs();
    return () => {
      cancelled = true;
    };
  }, [type]);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    if (hasDataRef.current) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('type', type);
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      if (status !== 'ALL') params.set('status', status);
      if (priority !== 'ALL') params.set('priority', priority);
      if (assignedToId) params.set('assignedToId', assignedToId);
      if (outletId) params.set('outletId', outletId);
      if (q.trim()) params.set('q', q.trim());
      if (type === 'OUTSTANDING' && deletedView) params.set('deleted', 'true');
      const res = await api.get<DealListResponse>(`/api/deals?${params.toString()}`);
      if (seq !== requestSeq.current) return;
      // If the current page became empty (e.g. after delete/filter), jump to the last valid page.
      if ((res.deals || []).length === 0 && res.total > 0 && page > 1) {
        setPage(Math.max(1, res.totalPages || 1));
        return;
      }
      setData(res);
    } catch (err: any) {
      if (seq !== requestSeq.current) return;
      setError(err?.message || `Could not load ${typeLabel.toLowerCase()} deals. Please try again.`);
    } finally {
      if (seq === requestSeq.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [type, page, status, priority, assignedToId, outletId, q, typeLabel, deletedView]);

  useEffect(() => {
    void load();
  }, [load, reloadTick]);

  const hasActiveFilters = status !== 'ALL' || priority !== 'ALL' || !!assignedToId || !!outletId || !!q.trim();

  const resetToFirstPage = () => setPage(1);
  const clearFilters = () => {
    setStatus('ALL');
    setPriority('ALL');
    setAssignedToId('');
    setOutletId('');
    setQInput('');
    setQ('');
    setPage(1);
  };

  const closeForm = () => setFormState(null);

  const handleSaved = (deal: DealRow, message: string, mode: 'create' | 'edit') => {
    setFormState(null);
    setNotice(message);
    setError('');
    if (mode === 'create') {
      // Make sure the newly created deal is visible on the first page.
      setStatus('ALL');
      setPriority('ALL');
      setAssignedToId('');
      setOutletId('');
      setQInput('');
      setQ('');
      setPage(1);
    }
    setReloadTick((n) => n + 1);
  };

  const updateStatus = async (deal: DealRow, nextStatus: string) => {
    if (nextStatus === deal.status) return;
    setBusyId(deal.id);
    setError('');
    setNotice('');
    try {
      const res = await api.patch<{ deal: DealRow; message: string }>(`/api/deals/${deal.id}`, {
        status: nextStatus,
      });
      setNotice(res.message || `Status changed to ${dealStatusLabel(nextStatus)}.`);
      setReloadTick((n) => n + 1);
    } catch (err: any) {
      setError(err?.message || 'Could not update the status. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await api.delete<{ message: string }>(`/api/deals/${deleteTarget.id}`);
      const wasLastOnPage = (data?.deals || []).length === 1;
      setNotice(res.message || `${typeLabel} deleted.`);
      setDeleteTarget(null);
      if (wasLastOnPage && page > 1) setPage(page - 1);
      setReloadTick((n) => n + 1);
    } catch (err: any) {
      setDeleteError(err?.message || 'Could not delete this deal. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const visibleDeals = (data?.deals || []).filter((d) => (deletedView ? !!d.deletedAt : !d.deletedAt));
  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleSelectAll = () => {
    setSelected((prev) => {
      if (prev.size >= visibleDeals.length && visibleDeals.length > 0) return new Set();
      return new Set(visibleDeals.map((d) => d.id));
    });
  };
  const runBulkAction = async () => {
    if (!bulkConfirm) return;
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    setBulkBusy(true);
    setError('');
    setNotice('');
    try {
      const path = bulkConfirm === 'delete' ? '/api/deals/outstanding/bulk-delete' : '/api/deals/outstanding/restore';
      const res = await api.post<{ message: string }>(path, { ids });
      setNotice(res.message || 'Done.');
      setBulkConfirm(null);
      setSelected(new Set());
      setReloadTick((n) => n + 1);
    } catch (err: any) {
      setError(err?.message || 'Could not complete the bulk action.');
      setBulkConfirm(null);
    } finally {
      setBulkBusy(false);
    }
  };
  const restoreOne = async (deal: DealRow) => {
    setBusyId(deal.id);
    setError('');
    try {
      const res = await api.post<{ message: string }>('/api/deals/outstanding/restore', { ids: [deal.id] });
      setNotice(res.message || 'Outstanding record restored.');
      setReloadTick((n) => n + 1);
    } catch (err: any) {
      setError(err?.message || 'Could not restore this record.');
    } finally {
      setBusyId(null);
    }
  };

  const statusTabs = useMemo(
    () => [{ value: 'ALL', label: 'All' }, ...statusOptionsFor(type)],
    [type]
  );
  const byStatus = data?.summary?.byStatus || {};
  const totalForType = deletedView ? data?.total ?? 0 : data?.summary?.total ?? 0;
  const outstandingTotal = data?.summary?.outstandingAmount ?? 0;

  const deletingOrderDeal = deleteTarget?.type === 'ORDER';

  return (
    <div className="app-page">
      <div className="container-app">
        {/* Header */}
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="eyebrow">{config.eyebrow}</span>
            <h1 className="page-title mt-1">{config.title}</h1>
            <p className="page-subtitle max-w-3xl">{DEAL_TYPE_DESCRIPTIONS[type] || ''}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {type === 'OUTSTANDING' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDeletedView((v) => !v);
                    setStatus('ALL');
                    setPage(1);
                    setSelected(new Set());
                  }}
                  className={deletedView ? 'btn-primary h-10' : 'btn-secondary h-10'}
                  data-outstanding-deleted-toggle
                >
                  {deletedView ? 'Back to Outstanding' : 'Deleted Records'}
                </button>
                {!deletedView ? (
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="btn-secondary h-10"
                    data-outstanding-import-open
                  >
                    <Upload className="h-4 w-4" /> Import Excel
                  </button>
                ) : null}
              </>
            ) : null}
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              disabled={loading || refreshing}
              className="btn-secondary h-10"
              aria-label={`Refresh ${config.title}`}
            >
              <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={() => setFormState({ mode: 'create' })}
              className="btn-primary h-10"
              data-deal-add
            >
              <Plus className="h-4 w-4" /> {config.addLabel}
            </button>
          </div>
        </div>

        {/* Notices */}
        {notice ? (
          <div className="alert-success mb-4" role="status" data-deal-notice>
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice('')}
              className="text-xs font-semibold underline"
              aria-label="Dismiss message"
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {error ? (
          <div className="alert-error mb-4" role="alert" data-deal-error>
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={() => {
                setError('');
                setReloadTick((n) => n + 1);
              }}
              className="text-xs font-semibold underline"
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* Summary strip */}
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <div className="card px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              {deletedView ? 'Deleted Records' : `Total ${typeLabel}`}
            </p>
            <p className="mt-0.5 text-2xl font-extrabold text-slate-900" data-deal-total>
              {data ? totalForType : '—'}
            </p>
          </div>
          <div className="card px-3.5 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
              {type === 'OUTSTANDING' ? 'Pending Recovery' : 'Open / Active'}
            </p>
            <p
              className={`mt-0.5 text-2xl font-extrabold ${
                type === 'OUTSTANDING' ? 'text-amber-700' : 'text-slate-900'
              }`}
              data-deal-open-count
            >
              {data
                ? type === 'OUTSTANDING'
                  ? formatINR(outstandingTotal)
                  : type === 'EXPIRY'
                    ? (byStatus.OPEN || 0) + (byStatus.CLAIMED || 0)
                    : type === 'HIGHLIGHT'
                      ? byStatus.ACTIVE || 0
                      : type === 'TASK'
                        ? (byStatus.OPEN || 0) + (byStatus.IN_PROGRESS || 0)
                        : type === 'LEAD'
                          ? totalForType - (byStatus.CLOSED_WON || 0) - (byStatus.CLOSED_LOST || 0)
                          : (byStatus.OPEN || 0) + (byStatus.IN_PROGRESS || 0)
                : '—'}
            </p>
          </div>
          <div className="card col-span-2 px-3.5 py-3 sm:col-span-1 lg:col-span-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">By Status</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {statusOptionsFor(type).map((s) => (
                <span key={s.value} className={`badge ${dealStatusBadgeClass(s.value)}`}>
                  {s.label}: {byStatus[s.value] || 0}
                </span>
              ))}
              {!data ? <span className="text-xs text-slate-400">Loading summary...</span> : null}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="card mb-4 p-3.5">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={`Filter ${typeLabel} by status`}>
            {statusTabs.map((t) => {
              const active = status === t.value;
              const count = t.value === 'ALL' ? totalForType : byStatus[t.value] || 0;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setStatus(t.value);
                    resetToFirstPage();
                  }}
                  data-deal-status-tab={t.value}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                  <span
                    className={`rounded-full px-1.5 text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {data ? count : '…'}
                  </span>
                </button>
              );
            })}
          </div>

          <form
            className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput.trim());
              resetToFirstPage();
            }}
          >
            <div className="lg:col-span-4">
              <label className="sr-only" htmlFor={`deal-search-${type}`}>
                Search {typeLabel}
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id={`deal-search-${type}`}
                  className={`${selectCls} !pl-9`}
                  placeholder="Search outlet, title, product, batch..."
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  maxLength={120}
                />
              </div>
            </div>
            <div className="lg:col-span-2">
              <label className="sr-only" htmlFor={`deal-filter-outlet-${type}`}>
                Filter by outlet
              </label>
              <select
                id={`deal-filter-outlet-${type}`}
                className={selectCls}
                value={outletId}
                onChange={(e) => {
                  setOutletId(e.target.value);
                  resetToFirstPage();
                }}
              >
                <option value="">All outlets</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.outletCode ? ` (${o.outletCode})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="sr-only" htmlFor={`deal-filter-priority-${type}`}>
                Filter by priority
              </label>
              <select
                id={`deal-filter-priority-${type}`}
                className={selectCls}
                value={priority}
                onChange={(e) => {
                  setPriority(e.target.value);
                  resetToFirstPage();
                }}
              >
                <option value="ALL">All priorities</option>
                {DEAL_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {DEAL_PRIORITY_LABELS[p]} priority
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="sr-only" htmlFor={`deal-filter-assignee-${type}`}>
                Filter by assigned staff
              </label>
              <select
                id={`deal-filter-assignee-${type}`}
                className={selectCls}
                value={assignedToId}
                onChange={(e) => {
                  setAssignedToId(e.target.value);
                  resetToFirstPage();
                }}
              >
                <option value="">All assignees</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 lg:col-span-2">
              <button type="submit" className="btn-secondary h-10 flex-1 px-3 text-xs" data-deal-search-submit>
                <Search className="h-3.5 w-3.5" /> Search
              </button>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="btn-ghost h-10 px-2.5 text-xs"
                  data-deal-clear-filters
                >
                  <X className="h-3.5 w-3.5" /> Clear
                </button>
              ) : null}
            </div>
          </form>
        </div>

        {type === 'OUTSTANDING' && deletedView ? (
          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            Deleted outstanding records are kept here. They are hidden from Outstanding totals and lists. Restore a record to bring it back.
          </div>
        ) : null}

        {type === 'OUTSTANDING' && selected.size > 0 ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm shadow-sm">
            <span className="font-semibold text-slate-800">{selected.size} selected</span>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-ghost h-9 text-xs" onClick={() => setSelected(new Set())}>
                Clear selection
              </button>
              {deletedView ? (
                <button type="button" className="btn-primary h-9" onClick={() => setBulkConfirm('restore')} data-outstanding-bulk-restore>
                  <RotateCcw className="h-4 w-4" /> Restore Selected
                </button>
              ) : (
                <button type="button" className="btn-danger h-9" onClick={() => setBulkConfirm('delete')} data-outstanding-bulk-delete>
                  <Trash2 className="h-4 w-4" /> Delete Selected
                </button>
              )}
            </div>
          </div>
        ) : null}

        {/* List */}
        {loading && !data ? (
          <div className="card flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading {config.title.toLowerCase()}...
          </div>
        ) : !data || data.deals.length === 0 ? (
          <div className="card p-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-brand-600">
              <Icon className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              {hasActiveFilters ? 'No matching deals' : config.emptyTitle}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              {hasActiveFilters
                ? 'Try clearing the filters or searching with a different keyword.'
                : config.emptyHint}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {hasActiveFilters ? (
                <button type="button" onClick={clearFilters} className="btn-secondary h-10">
                  <X className="h-4 w-4" /> Clear Filters
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setFormState({ mode: 'create' })}
                className="btn-primary h-10"
                data-deal-empty-add
              >
                <Plus className="h-4 w-4" /> {config.addLabel}
              </button>
              <Link href="/master/outlets" className="btn-ghost h-10">
                Open Outlet Master
              </Link>
            </div>
          </div>
        ) : (
          <div className={`table-shell transition ${refreshing ? 'opacity-70' : ''}`} data-deal-list={type}>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    {type === 'OUTSTANDING' ? (
                      <th className="th w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all outstanding records on this page"
                          checked={visibleDeals.length > 0 && selected.size >= visibleDeals.length}
                          onChange={toggleSelectAll}
                        />
                      </th>
                    ) : null}
                    <th className="th">Outlet</th>
                    <th className="th">
                      {type === 'OUTSTANDING' ? 'Bill No, Date & Remark' : type === 'EXPIRY' ? 'Product & Details' : 'Title & Details'}
                    </th>
                    <th className="th">Status</th>
                    <th className="th">
                      {type === 'OUTSTANDING'
                        ? 'Bill Value / Recd / Due'
                        : type === 'EXPIRY'
                          ? 'Stock & Expiry'
                          : 'Due & Priority'}
                    </th>
                    <th className="th">Assigned To</th>
                    <th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {visibleDeals.map((deal) => {
                    const busy = busyId === deal.id;
                    const balance = type === 'OUTSTANDING' ? outstandingBalance(deal.amount, deal.paidAmount) : null;
                    const expired = type === 'EXPIRY' && isExpiredDate(deal.expiryDate);
                    return (
                      <tr
                        key={deal.id}
                        className={`align-top hover:bg-slate-50/60 ${type === 'HIGHLIGHT' && deal.outlet?.color ? 'bg-amber-50/30' : ''}`}
                        style={type === 'HIGHLIGHT' && deal.outlet?.color ? { boxShadow: `inset 4px 0 0 ${deal.outlet.color}` } : undefined}
                        data-deal-row={deal.id}
                      >
                        {type === 'OUTSTANDING' ? (
                          <td className="td">
                            <input
                              type="checkbox"
                              aria-label={`Select ${deal.billNo ? 'bill ' + deal.billNo : deal.title}`}
                              checked={selected.has(deal.id)}
                              onChange={() => toggleSelected(deal.id)}
                            />
                          </td>
                        ) : null}
                        <td className="td">
                          <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                            {type === 'HIGHLIGHT' && deal.outlet?.color ? (
                              <span
                                className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-black/10"
                                style={{ backgroundColor: deal.outlet.color }}
                                title="Outlet colour"
                              />
                            ) : null}
                            {deal.outlet?.name || '—'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {[deal.outlet?.outletCode, deal.outlet?.area, deal.outlet?.route]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </p>
                        </td>
                        <td className="td max-w-[300px]">
                          {type === 'OUTSTANDING' ? (
                            <>
                              <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
                                <span>{deal.billNo || '—'}</span>
                                {deal.deletedAt ? (
                                  <span className="badge border-red-200 bg-red-50 text-red-700">Deleted</span>
                                ) : null}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500">Bill date: {formatDate(deal.billDate)}</p>
                              {deal.remark ? (
                                <p className="mt-0.5 break-words text-xs text-slate-600">{deal.remark}</p>
                              ) : (
                                <p className="mt-0.5 text-[11px] text-slate-400">No remark</p>
                              )}
                            </>
                          ) : type === 'HIGHLIGHT' ? (
                            <>
                              <p className="flex items-start gap-1.5 text-sm font-semibold text-slate-900">
                                <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />
                                <span className="break-words">{deal.title}</span>
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Highlighted by <span className="font-semibold text-slate-700">{deal.highlightedBy || '—'}</span>
                                {deal.highlightedAt ? ` · ${formatDate(deal.highlightedAt)}` : ''}
                              </p>
                            </>
                          ) : (
                            <p className="break-words text-sm font-semibold text-slate-900">{deal.title}</p>
                          )}
                          {type === 'EXPIRY' ? (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {[deal.productName, deal.batchNo ? `Batch ${deal.batchNo}` : '']
                                .filter(Boolean)
                                .join(' · ') || 'No product specified'}
                            </p>
                          ) : null}
                          {deal.description && type !== 'HIGHLIGHT' ? (
                            <p className="mt-0.5 line-clamp-2 break-words text-xs text-slate-500" title={deal.description}>
                              {deal.description}
                            </p>
                          ) : null}
                          {type === 'LEAD' && deal.amount !== null ? (
                            <p className="mt-0.5 text-[11px] font-medium text-slate-600">Value: {formatINR(deal.amount)}</p>
                          ) : null}
                        </td>
                        <td className="td">
                          <span className={`badge ${dealStatusBadgeClass(deal.status)}`}>
                            {dealStatusLabel(deal.status)}
                          </span>
                          {type === 'OUTSTANDING' ? (
                            <p className="mt-1.5 text-[10px] text-slate-400">Auto from received amount</p>
                          ) : (
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <select
                                className="input !w-auto !py-1 text-[11px]"
                                value={deal.status}
                                disabled={busy}
                                onChange={(e) => void updateStatus(deal, e.target.value)}
                                aria-label={`Change status for ${deal.title}`}
                                data-deal-row-status={deal.id}
                              >
                                {statusOptionsFor(type).map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" /> : null}
                            </div>
                          )}
                        </td>
                        <td className="td">
                          {type === 'OUTSTANDING' ? (
                            <div className="space-y-0.5 text-xs">
                              <p className="text-slate-600">
                                Bill Value: <span className="font-semibold text-slate-900">{formatINR(deal.billValue ?? deal.amount)}</span>
                              </p>
                              <p className="text-slate-600">
                                Recd: <span className="font-semibold text-slate-900">{formatINR(deal.recd ?? deal.paidAmount ?? 0)}</span>
                              </p>
                              <p className="text-slate-600">
                                Due: <span className="font-bold text-amber-700">{formatINR(deal.due ?? balance)}</span>
                              </p>
                              {deal.dueDate ? (
                                <p className="text-[11px] text-slate-500">Due {formatDate(deal.dueDate)}</p>
                              ) : null}
                            </div>
                          ) : type === 'EXPIRY' ? (
                            <div className="space-y-0.5 text-xs">
                              <p className="text-slate-600">
                                Qty: <span className="font-semibold text-slate-900">{deal.quantity ?? '—'}</span>
                                {deal.amount !== null ? (
                                  <>
                                    {' · '}Value:{' '}
                                    <span className="font-semibold text-slate-900">{formatINR(deal.amount)}</span>
                                  </>
                                ) : null}
                              </p>
                              <p className="text-slate-600">
                                Expiry: <span className="font-semibold text-slate-900">{formatDate(deal.expiryDate)}</span>
                                {expired ? (
                                  <span className="badge ml-1.5 border-red-200 bg-red-50 text-red-700">Expired</span>
                                ) : null}
                              </p>
                              {deal.priority ? (
                                <span className={`badge ${priorityBadgeClass(deal.priority)}`}>
                                  {priorityLabel(deal.priority)} priority
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <div className="space-y-1 text-xs">
                              <p className="text-slate-600">
                                Due: <span className="font-semibold text-slate-900">{formatDate(deal.dueDate)}</span>
                              </p>
                              {deal.priority ? (
                                <span className={`badge ${priorityBadgeClass(deal.priority)}`}>
                                  {priorityLabel(deal.priority)} priority
                                </span>
                              ) : null}
                              <p className="text-[11px] text-slate-400">Added {formatDate(deal.createdAt)}</p>
                            </div>
                          )}
                        </td>
                        <td className="td">
                          {deal.assignedTo ? (
                            <span className="text-xs font-medium text-slate-700">{deal.assignedTo.name}</span>
                          ) : (
                            <span className="text-xs text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="td">
                          <div className="flex items-center justify-end gap-1.5">
                            {deletedView ? (
                              <button
                                type="button"
                                onClick={() => void restoreOne(deal)}
                                disabled={busyId === deal.id}
                                className="btn-secondary btn-sm h-8"
                                data-deal-restore={deal.id}
                              >
                                {busyId === deal.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                                Restore
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setFormState({ mode: 'edit', deal })}
                                  className="btn-secondary btn-sm h-8"
                                  aria-label={`Edit ${deal.title}`}
                                  data-deal-edit={deal.id}
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError('');
                                    setDeleteTarget(deal);
                                  }}
                                  className="btn-ghost btn-sm h-8 px-2.5 text-slate-500 hover:text-red-700"
                                  aria-label={`Delete ${deal.title}`}
                                  data-deal-delete={deal.id}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-200 px-4 py-3">
              <Pagination
                page={data.page}
                totalPages={data.totalPages}
                total={data.total}
                limit={data.limit}
                itemLabel={typeLabel.toLowerCase() === 'expiry' ? 'expiry entries' : `${typeLabel.toLowerCase()} deals`}
                onPageChange={(next) => setPage(next)}
                disabled={refreshing}
              />
            </div>
          </div>
        )}

        {/* Create / edit modal */}
        {formState ? (
          <DealFormModal
            open={!!formState}
            mode={formState.mode}
            type={type}
            deal={formState.deal}
            onClose={closeForm}
            onSaved={handleSaved}
          />
        ) : null}

        {/* Delete confirm */}
        <Modal
          open={!!deleteTarget}
          onClose={() => {
            if (deleting) return;
            setDeleteTarget(null);
            setDeleteError('');
          }}
          title={`Delete ${typeLabel}?`}
          subtitle={deleteTarget ? `${deleteTarget.title} — ${deleteTarget.outlet?.name || 'Outlet'}` : undefined}
          icon={<Trash2 className="h-4 w-4" />}
          size="sm"
          testId="deal-delete-modal"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn-secondary h-10"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError('');
                }}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger h-10"
                onClick={() => void confirmDelete()}
                disabled={deleting}
                data-deal-delete-confirm
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {deleting ? 'Deleting...' : `Delete ${typeLabel}`}
              </button>
            </div>
          }
        >
          {deleteError ? (
            <div className="alert-error mb-3" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{deleteError}</span>
            </div>
          ) : null}
          <p className="text-sm leading-relaxed text-slate-600">
            {deletingOrderDeal
              ? 'This removes the deal entry linked to the order. The order itself stays in Orders.'
              : type === 'OUTSTANDING'
                ? 'This moves the outstanding record to Deleted Records. It is hidden from Outstanding and totals, and you can restore it any time.'
                : `This permanently removes this ${typeLabel.toLowerCase()} from Deal → ${typeLabel}. This action cannot be undone.`}
          </p>
        </Modal>

        {type === 'OUTSTANDING' ? (
          <OutstandingImportModal
            open={importOpen}
            onClose={() => setImportOpen(false)}
            onImported={(message) => {
              setNotice(message);
              setImportOpen(false);
              setDeletedView(false);
              setPage(1);
              setReloadTick((n) => n + 1);
            }}
          />
        ) : null}

        <Modal
          open={!!bulkConfirm}
          onClose={() => {
            if (!bulkBusy) setBulkConfirm(null);
          }}
          title={bulkConfirm === 'restore' ? 'Restore outstanding records?' : 'Delete outstanding records?'}
          icon={bulkConfirm === 'restore' ? <RotateCcw className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
          size="sm"
          testId="outstanding-bulk-modal"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button type="button" className="btn-secondary h-10" onClick={() => setBulkConfirm(null)} disabled={bulkBusy}>
                Cancel
              </button>
              <button
                type="button"
                className={bulkConfirm === 'restore' ? 'btn-primary h-10' : 'btn-danger h-10'}
                onClick={() => void runBulkAction()}
                disabled={bulkBusy}
                data-outstanding-bulk-confirm
              >
                {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : bulkConfirm === 'restore' ? <RotateCcw className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                {bulkConfirm === 'restore' ? 'Restore' : 'Delete'} {selected.size} record{selected.size === 1 ? '' : 's'}
              </button>
            </div>
          }
        >
          <p className="text-sm leading-relaxed text-slate-600">
            {bulkConfirm === 'restore'
              ? `${selected.size} deleted outstanding record(s) will be restored to Outstanding.`
              : `${selected.size} outstanding record(s) will be moved to Deleted Records. You can restore them later.`}
          </p>
        </Modal>
      </div>
    </div>
  );
}
