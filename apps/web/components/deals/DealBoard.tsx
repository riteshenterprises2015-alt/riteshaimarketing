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
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import Pagination from '@/components/ui/Pagination';
import Modal from '@/components/ui/Modal';
import DealFormModal from '@/components/deals/DealFormModal';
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

export type BoardType = Exclude<DealType, 'ORDER'>;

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
  }, [type]);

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
  }, [type, page, status, priority, assignedToId, outletId, q, typeLabel]);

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

  const statusTabs = useMemo(
    () => [{ value: 'ALL', label: 'All' }, ...statusOptionsFor(type)],
    [type]
  );
  const byStatus = data?.summary?.byStatus || {};
  const totalForType = data?.summary?.total ?? 0;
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
          <div className="flex items-center gap-2">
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
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Total {typeLabel}</p>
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
                    <th className="th">Outlet</th>
                    <th className="th">{type === 'EXPIRY' ? 'Product & Details' : 'Title & Details'}</th>
                    <th className="th">Status</th>
                    <th className="th">
                      {type === 'OUTSTANDING'
                        ? 'Amount & Balance'
                        : type === 'EXPIRY'
                          ? 'Stock & Expiry'
                          : 'Due & Priority'}
                    </th>
                    <th className="th">Assigned To</th>
                    <th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {data.deals.map((deal) => {
                    const busy = busyId === deal.id;
                    const balance = type === 'OUTSTANDING' ? outstandingBalance(deal.amount, deal.paidAmount) : null;
                    const expired = type === 'EXPIRY' && isExpiredDate(deal.expiryDate);
                    return (
                      <tr key={deal.id} className="align-top hover:bg-slate-50/60" data-deal-row={deal.id}>
                        <td className="td">
                          <p className="font-semibold text-slate-900">{deal.outlet?.name || '—'}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {[deal.outlet?.outletCode, deal.outlet?.area, deal.outlet?.route]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </p>
                        </td>
                        <td className="td max-w-[300px]">
                          {type === 'HIGHLIGHT' ? (
                            <p className="flex items-start gap-1.5 text-sm font-semibold text-slate-900">
                              <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />
                              <span className="break-words">{deal.title}</span>
                            </p>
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
                                Amount: <span className="font-semibold text-slate-900">{formatINR(deal.amount)}</span>
                              </p>
                              <p className="text-slate-600">
                                Received: <span className="font-semibold text-slate-900">{formatINR(deal.paidAmount || 0)}</span>
                              </p>
                              <p className="text-slate-600">
                                Balance: <span className="font-bold text-amber-700">{formatINR(balance)}</span>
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
              : `This permanently removes this ${typeLabel.toLowerCase()} from Deal → ${typeLabel}. This action cannot be undone.`}
          </p>
        </Modal>
      </div>
    </div>
  );
}
