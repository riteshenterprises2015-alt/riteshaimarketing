'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CalendarX2,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  ShoppingBag,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import DealFormModal from '@/components/deals/DealFormModal';
import {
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
  type OutletRow,
} from '@/lib/deals';

export type PanelTab = 'ORDER' | 'COMPLAINT' | 'EXPIRY' | 'HIGHLIGHT' | 'OUTSTANDING';

const TABS: Array<{ id: PanelTab; label: string; icon: any; hint: string }> = [
  { id: 'ORDER', label: 'Order', icon: ShoppingBag, hint: 'Orders placed for this outlet appear in Deal → Order as well.' },
  { id: 'COMPLAINT', label: 'Complaint', icon: AlertCircle, hint: 'Log what the outlet reported and update its status as it gets resolved.' },
  { id: 'EXPIRY', label: 'Expiry', icon: CalendarX2, hint: 'Track expired or near-expiry stock and its claim status.' },
  { id: 'HIGHLIGHT', label: 'Highlight Point', icon: Star, hint: 'Important observations about this outlet.' },
  { id: 'OUTSTANDING', label: 'Outstanding', icon: IndianRupee, hint: 'Pending payment from this outlet and recovery progress.' },
];

const TAB_EMPTY: Record<PanelTab, string> = {
  ORDER: 'No orders for this outlet yet.',
  COMPLAINT: 'No complaints recorded for this outlet.',
  EXPIRY: 'No expiry entries for this outlet.',
  HIGHLIGHT: 'No highlight points yet.',
  OUTSTANDING: 'No outstanding amount recorded for this outlet.',
};

/**
 * Slide-over opened by clicking an outlet name in Outlet Master.
 * Offers Order, Complaint, Expiry, Highlight Point and Outstanding tabs;
 * every create / update / delete here writes directly to the Deal tables so
 * the Deal pages reflect it immediately.
 */
export default function OutletPanel({
  outlet,
  initialTab = 'ORDER',
  onClose,
  onChanged,
}: {
  outlet: OutletRow | null;
  initialTab?: PanelTab;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [tab, setTab] = useState<PanelTab>(initialTab);
  const [deals, setDeals] = useState<Partial<Record<PanelTab, DealRow[]>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [formState, setFormState] = useState<{ mode: 'create' | 'edit'; type: PanelTab; deal?: DealRow } | null>(null);

  const outletId = outlet?.id || '';

  const loadAll = useCallback(async () => {
    if (!outletId) return;
    setLoading(true);
    setError('');
    try {
      const results = await Promise.all(
        TABS.map((t) =>
          api
            .get<DealListResponse>(`/api/deals?outletId=${encodeURIComponent(outletId)}&type=${t.id}&limit=50`)
            .then((res) => ({ type: t.id, deals: res.deals || [] }))
            .catch(() => ({ type: t.id, deals: null as DealRow[] | null }))
        )
      );
      const next: Partial<Record<PanelTab, DealRow[]>> = {};
      let failed = 0;
      for (const r of results) {
        if (r.deals === null) failed += 1;
        else next[r.type] = r.deals;
      }
      setDeals(next);
      if (failed === TABS.length) setError('Could not load deals for this outlet. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [outletId]);

  // Reset only when the panel switches to a different outlet or tab — a
  // summary refresh for the same outlet must keep the open tab and loaded list.
  useEffect(() => {
    if (!outletId) return;
    setTab(initialTab);
    setDeals({});
    setError('');
    setNotice('');
    setDeleteTarget(null);
    setFormState(null);
    void loadAll();
  }, [outletId, initialTab, loadAll]);

  useEffect(() => {
    if (!outletId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !formState) onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [outletId, formState, onClose]);

  if (!outlet) return null;

  const listFor = (t: PanelTab): DealRow[] => deals[t] || [];

  const patchDeal = async (deal: DealRow, payload: Record<string, any>, successText: string) => {
    setBusyId(deal.id);
    setError('');
    setNotice('');
    try {
      const res = await api.patch<{ deal: DealRow; message: string }>(`/api/deals/${deal.id}`, payload);
      const updated = res.deal;
      setDeals((prev) => ({
        ...prev,
        [deal.type]: (prev[deal.type as PanelTab] || []).map((d) => (d.id === deal.id ? updated : d)),
      }));
      setNotice(res.message || successText);
      onChanged();
    } catch (e: any) {
      setError(e?.message || 'Could not update this deal.');
    } finally {
      setBusyId(null);
    }
  };

  const removeDeal = async (deal: DealRow) => {
    setBusyId(deal.id);
    setError('');
    setNotice('');
    try {
      const res = await api.delete<{ message: string }>(`/api/deals/${deal.id}`);
      setDeals((prev) => ({
        ...prev,
        [deal.type]: (prev[deal.type as PanelTab] || []).filter((d) => d.id !== deal.id),
      }));
      setDeleteTarget(null);
      setNotice(res.message || 'Deal deleted.');
      onChanged();
    } catch (e: any) {
      setError(e?.message || 'Could not delete this deal.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaved = (deal: DealRow, message: string, mode: 'create' | 'edit') => {
    const type = deal.type as PanelTab;
    setDeals((prev) => {
      const list = prev[type] || [];
      const exists = list.some((d) => d.id === deal.id);
      return {
        ...prev,
        [type]: exists ? list.map((d) => (d.id === deal.id ? deal : d)) : [deal, ...list],
      };
    });
    setTab(type);
    setNotice(message);
    setFormState(null);
    onChanged();
  };

  const summary = outlet.summary;
  const renderStatusControl = (deal: DealRow) => {
    if (deal.type === 'ORDER') {
      const allowed = deal.order?.allowedNextStatuses || [];
      if (allowed.length === 0) return null;
      return (
        <select
          className="input !w-auto !py-1.5 text-xs"
          value=""
          disabled={busyId === deal.id}
          onChange={(e) => {
            const next = e.target.value;
            if (!next) return;
            void patchDeal(deal, { status: next }, `Order status changed to ${dealStatusLabel(next)}.`);
          }}
          aria-label={`Update order status for ${deal.title}`}
          data-deal-status-select={deal.id}
        >
          <option value="">Change status...</option>
          {allowed.map((s) => (
            <option key={s} value={s}>
              {dealStatusLabel(s)}
            </option>
          ))}
        </select>
      );
    }
    return (
      <select
        className="input !w-auto !py-1.5 text-xs"
        value={deal.status}
        disabled={busyId === deal.id || deal.type === 'OUTSTANDING'}
        onChange={(e) => {
          const next = e.target.value;
          if (next === deal.status) return;
          void patchDeal(deal, { status: next }, `Status changed to ${dealStatusLabel(next)}.`);
        }}
        aria-label={`Update status for ${deal.title}`}
        title={deal.type === 'OUTSTANDING' ? 'Outstanding status follows the received amount' : 'Update status'}
        data-deal-status-select={deal.id}
      >
        {statusOptionsFor(deal.type).map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  };

  const renderCard = (deal: DealRow) => {
    const busy = busyId === deal.id;
    const confirming = deleteTarget === deal.id;
    const balance = deal.type === 'OUTSTANDING' ? outstandingBalance(deal.amount, deal.paidAmount) : null;
    const canMarkPaid = deal.type === 'OUTSTANDING' && deal.status !== 'PAID' && !!deal.amount;
    return (
      <li key={deal.id} className="card p-4" data-outlet-deal-card={deal.id} data-deal-type={deal.type}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-semibold text-slate-900">
              {deal.type === 'HIGHLIGHT' ? (
                <span className="flex items-start gap-1.5">
                  <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />
                  <span>{deal.title}</span>
                </span>
              ) : (
                deal.title
              )}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className={`badge ${dealStatusBadgeClass(deal.status)}`}>{dealStatusLabel(deal.status)}</span>
              {deal.priority ? (
                <span className={`badge ${priorityBadgeClass(deal.priority)}`}>{priorityLabel(deal.priority)}</span>
              ) : null}
              {deal.type === 'EXPIRY' && isExpiredDate(deal.expiryDate) ? (
                <span className="badge border-red-200 bg-red-50 text-red-700">Expired</span>
              ) : null}
              {deal.assignedTo ? (
                <span className="text-[11px] font-medium text-slate-500">Assigned: {deal.assignedTo.name}</span>
              ) : null}
            </div>
          </div>
          {renderStatusControl(deal)}
        </div>

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {deal.type === 'ORDER' ? (
            <>
              <span>Order No: <span className="font-semibold text-slate-800">{deal.order?.orderNo || '—'}</span></span>
              {deal.order?.subtotal !== null && deal.order?.subtotal !== undefined ? (
                <span>Value: <span className="font-semibold text-slate-800">{formatINR(deal.order.subtotal)}</span></span>
              ) : (
                <span>Value: <span className="font-semibold text-slate-800">To be confirmed</span></span>
              )}
              {deal.dueDate ? <span>Delivery by: {formatDate(deal.dueDate)}</span> : null}
            </>
          ) : null}
          {deal.type === 'EXPIRY' ? (
            <>
              {deal.productName ? <span>Product: <span className="font-semibold text-slate-800">{deal.productName}</span></span> : null}
              {deal.batchNo ? <span>Batch: <span className="font-semibold text-slate-800">{deal.batchNo}</span></span> : null}
              {deal.quantity !== null ? <span>Qty: <span className="font-semibold text-slate-800">{deal.quantity}</span></span> : null}
              {deal.expiryDate ? <span>Expiry: {formatDate(deal.expiryDate)}</span> : null}
              {deal.amount !== null ? <span>Value: <span className="font-semibold text-slate-800">{formatINR(deal.amount)}</span></span> : null}
            </>
          ) : null}
          {deal.type === 'OUTSTANDING' ? (
            <>
              <span>Amount: <span className="font-semibold text-slate-800">{formatINR(deal.amount)}</span></span>
              <span>Received: <span className="font-semibold text-slate-800">{formatINR(deal.paidAmount || 0)}</span></span>
              <span>Balance: <span className="font-bold text-amber-700">{formatINR(balance)}</span></span>
              {deal.dueDate ? <span>Due: {formatDate(deal.dueDate)}</span> : null}
            </>
          ) : null}
          {deal.dueDate && (deal.type === 'COMPLAINT' || deal.type === 'TASK') ? (
            <span>Due: {formatDate(deal.dueDate)}</span>
          ) : null}
          {deal.createdAt ? <span className="text-slate-400">Added {formatDate(deal.createdAt)}</span> : null}
        </div>

        {deal.order?.items?.length ? (
          <ul className="mt-2 space-y-0.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            {deal.order.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-2">
                <span className="truncate">
                  {i.name} × {i.quantity}
                </span>
                <span className="shrink-0 font-medium text-slate-700">
                  {i.lineTotal !== null ? formatINR(i.lineTotal) : '—'}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {deal.description && deal.type !== 'HIGHLIGHT' ? (
          <p className="mt-2 whitespace-pre-line break-words rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
            {deal.description}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {canMarkPaid ? (
            <button
              type="button"
              className="btn-secondary btn-sm h-8 text-emerald-700"
              disabled={busy}
              onClick={() =>
                void patchDeal(
                  deal,
                  { paidAmount: deal.amount },
                  `Payment received. Status changed to ${dealStatusLabel('PAID')}.`
                )
              }
              data-deal-mark-paid={deal.id}
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
            </button>
          ) : null}
          {deal.type !== 'EXPIRY' ? (
            <button
              type="button"
              className="btn-secondary btn-sm h-8"
              disabled={busy}
              onClick={() => setFormState({ mode: 'edit', type: deal.type as PanelTab, deal })}
              data-deal-edit={deal.id}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
          ) : (
            <button
              type="button"
              className="btn-secondary btn-sm h-8"
              disabled={busy}
              onClick={() => setFormState({ mode: 'edit', type: 'EXPIRY', deal })}
              data-deal-edit={deal.id}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
          )}
          {confirming ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700">
              Delete this {DEAL_TYPE_LABELS[deal.type as DealType]?.toLowerCase() || 'deal'}?
              <button
                type="button"
                className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                disabled={busy}
                onClick={() => void removeDeal(deal)}
                data-deal-delete-confirm={deal.id}
              >
                {busy ? 'Deleting...' : 'Delete'}
              </button>
              <button
                type="button"
                className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-white"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="btn-ghost btn-sm h-8 text-slate-500 hover:text-red-700"
              disabled={busy}
              onClick={() => setDeleteTarget(deal.id)}
              data-deal-delete={deal.id}
              aria-label={`Delete ${deal.title}`}
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Delete
            </button>
          )}
          {deal.type === 'ORDER' ? (
            <Link href="/orders" className="ml-auto text-xs font-semibold text-brand-600 hover:text-brand-700">
              Open Orders
            </Link>
          ) : null}
        </div>
      </li>
    );
  };

  const activeTab = TABS.find((t) => t.id === tab) || TABS[0];
  const currentList = listFor(tab);

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" data-outlet-panel={outlet.id}>
      <button
        type="button"
        className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Close outlet panel"
      />
      <aside className="relative flex h-full w-full max-w-2xl flex-col bg-slate-50 shadow-2xl" role="dialog" aria-modal="true" aria-label={`Deals for ${outlet.name}`}>
        {/* Header */}
        <div className="border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="eyebrow">Outlet Deals</span>
              <h2 className="mt-0.5 truncate font-display text-lg font-bold text-slate-900" data-outlet-panel-title>
                {outlet.name}
              </h2>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {outlet.outletCode}
                {outlet.area ? ` · ${outlet.area}` : ''}
                {outlet.route ? ` · ${outlet.route}` : ''}
                {outlet.city ? ` · ${outlet.city}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close outlet panel"
              data-outlet-panel-close
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            {outlet.salesman ? (
              <span>
                Salesman: <span className="font-semibold text-slate-800">{outlet.salesman.name}</span>
              </span>
            ) : (
              <span className="text-slate-400">No salesman assigned</span>
            )}
            {outlet.phone ? (
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3 w-3" /> {outlet.phone}
              </span>
            ) : null}
            {outlet.address ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" /> {outlet.address}
              </span>
            ) : null}
          </div>
          {summary ? (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Orders</p>
                <p className="text-base font-extrabold text-slate-900">{summary.orders}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Open Complaints</p>
                <p className="text-base font-extrabold text-slate-900">{summary.openComplaints}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Outstanding</p>
                <p className="truncate text-base font-extrabold text-amber-700">{formatINR(summary.outstandingAmount)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Open Expiry / Tasks</p>
                <p className="text-base font-extrabold text-slate-900">
                  {summary.openExpiry} <span className="text-xs font-semibold text-slate-400">/ {summary.openTasks}</span>
                </p>
              </div>
            </div>
          ) : null}
          {summary?.highlights?.length ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {summary.highlights.map((h) => (
                <span
                  key={h.id}
                  className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900"
                >
                  <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" />
                  <span className="truncate">{h.text}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {/* Tabs */}
        <div className="border-b border-slate-200 bg-white px-3" role="tablist" aria-label="Outlet deal options">
          <div className="flex gap-1 overflow-x-auto py-2">
            {TABS.map((t) => {
              const active = t.id === tab;
              const count = listFor(t.id).length;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  data-outlet-tab={t.id}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <t.icon className="h-3.5 w-3.5" /> {t.label}
                  {deals[t.id] ? (
                    <span className={`rounded-full px-1.5 text-[10px] font-bold ${active ? 'bg-white/20' : 'bg-slate-100 text-slate-600'}`}>
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {error ? (
            <div className="alert-error mb-3" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" onClick={() => setError('')} className="text-xs font-semibold underline">
                Dismiss
              </button>
            </div>
          ) : null}
          {notice ? (
            <div className="alert-success mb-3" role="status" data-outlet-panel-notice>
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{notice}</span>
            </div>
          ) : null}

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <activeTab.icon className="h-4 w-4 text-brand-600" /> {activeTab.label}
                {deals[tab] ? <span className="text-xs font-semibold text-slate-400">({currentList.length})</span> : null}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">{activeTab.hint}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void loadAll()}
                disabled={loading}
                className="btn-secondary h-9 px-3 text-xs"
                aria-label="Refresh outlet deals"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </button>
              <button
                type="button"
                onClick={() => setFormState({ mode: 'create', type: tab })}
                className="btn-primary h-9 px-3.5 text-xs"
                data-outlet-add={tab}
              >
                <Plus className="h-3.5 w-3.5" /> Add {activeTab.label}
              </button>
            </div>
          </div>

          {loading && !deals[tab] ? (
            <div className="card flex items-center justify-center gap-2 p-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading {activeTab.label.toLowerCase()} deals...
            </div>
          ) : currentList.length === 0 ? (
            <div className="card p-8 text-center">
              <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl border border-brand-100 bg-brand-50 text-brand-600">
                <activeTab.icon className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800">{TAB_EMPTY[tab]}</p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                Use “Add {activeTab.label}” above. It saves straight into Deal → {activeTab.label}.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5" data-outlet-deal-list={tab}>
              {currentList.map((deal) => renderCard(deal))}
            </ul>
          )}

          {tab === 'HIGHLIGHT' ? (
            <p className="mt-3 flex items-start gap-1.5 text-[11px] text-slate-500">
              <ClipboardList className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Highlight points also appear as chips on the outlet row in Outlet Master.
            </p>
          ) : null}
        </div>

        {/* Create / edit modal (kept above the panel) */}
        {formState ? (
          <DealFormModal
            open={!!formState}
            mode={formState.mode}
            type={formState.type}
            deal={formState.deal}
            fixedOutletId={outlet.id}
            fixedOutletName={outlet.name}
            onClose={() => setFormState(null)}
            onSaved={handleSaved}
          />
        ) : null}
      </aside>
    </div>
  );
}
