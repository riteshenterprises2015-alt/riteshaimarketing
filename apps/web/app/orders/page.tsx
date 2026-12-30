'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  IndianRupee,
  Loader2,
  Mail,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShoppingBag,
  StickyNote,
  X,
  XCircle,
} from 'lucide-react';
import { api, apiRequest } from '@/lib/api';
import Pagination from '@/components/ui/Pagination';

const PAGE_SIZE = 20;

type OrderStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'SALE';

interface OrderItem {
  id: string;
  productIndex: number;
  name: string;
  company: string;
  category: string;
  details: string;
  priceLabel: string;
  mrpLabel: string;
  unitPrice: number | null;
  quantity: number;
  lineTotal: number | null;
  photoUrl: string;
}

interface StatusHistoryEntry {
  from?: string;
  status?: string;
  at?: string;
  remark?: string;
  by?: string;
  byEmail?: string;
  recordedAt?: string;
}

interface Order {
  id: string;
  orderNo: string;
  status: OrderStatus;
  statusLabel: string;
  statusDate: string | null;
  remark: string;
  orderDate: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  note: string;
  subtotal: number | null;
  totalItems: number;
  totalQuantity: number;
  profileSlug: string;
  items: OrderItem[];
  statusHistory: StatusHistoryEntry[];
  allowedNextStatuses: OrderStatus[];
}

interface OrdersResponse {
  orders: Order[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    total: number;
    byStatus: Record<OrderStatus, number>;
    pending: number;
    accepted: number;
    rejected: number;
    cancelled: number;
    sale: number;
  };
}

interface OrderQuery {
  status: 'ALL' | OrderStatus;
  q: string;
  from: string;
  to: string;
}

const EMPTY_QUERY: OrderQuery = { status: 'ALL', q: '', from: '', to: '' };

const STATUS_TABS: Array<{ id: 'ALL' | OrderStatus; label: string; icon: any; activeClass: string }> = [
  { id: 'ALL', label: 'All Orders', icon: ShoppingBag, activeClass: 'bg-slate-900 text-white border-slate-900' },
  { id: 'PENDING', label: 'Pending', icon: Clock, activeClass: 'bg-amber-500 text-white border-amber-500' },
  { id: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2, activeClass: 'bg-sky-600 text-white border-sky-600' },
  { id: 'SALE', label: 'Converted to Sale', icon: IndianRupee, activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  { id: 'REJECTED', label: 'Rejected', icon: XCircle, activeClass: 'bg-red-600 text-white border-red-600' },
  { id: 'CANCELLED', label: 'Cancelled', icon: Ban, activeClass: 'bg-slate-600 text-white border-slate-600' },
];

const STATUS_BADGE: Record<OrderStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  ACCEPTED: 'bg-sky-50 text-sky-800 border-sky-200',
  SALE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
  CANCELLED: 'bg-slate-100 text-slate-700 border-slate-200',
};

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  SALE: 'Converted to Sale',
};

const ACTION_META: Record<
  OrderStatus,
  { label: string; buttonClass: string; hint: string }
> = {
  ACCEPTED: {
    label: 'Accept',
    buttonClass: 'bg-sky-600 hover:bg-sky-700 text-white',
    hint: 'Confirm the order so the customer knows it is being processed.',
  },
  SALE: {
    label: 'Convert to Sale',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    hint: 'Mark the order as a completed sale.',
  },
  REJECTED: {
    label: 'Reject',
    buttonClass: 'bg-white hover:bg-red-50 text-red-700 border border-red-300',
    hint: 'Decline the order. Rejected orders cannot be changed later.',
  },
  CANCELLED: {
    label: 'Cancel',
    buttonClass: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300',
    hint: 'Cancel the order. Cancelled orders cannot be changed later.',
  },
  PENDING: {
    label: 'Pending',
    buttonClass: 'bg-white text-slate-700 border border-slate-300',
    hint: '',
  },
};

const ACTION_ORDER: OrderStatus[] = ['ACCEPTED', 'SALE', 'REJECTED', 'CANCELLED'];

function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'To be confirmed';
  return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

function statusLabelOf(status?: string | null): string {
  const key = String(status || '').toUpperCase() as OrderStatus;
  return ORDER_STATUS_LABELS[key] || String(status || '—');
}

export default function OrdersPage() {
  const [query, setQuery] = useState<OrderQuery>({ ...EMPTY_QUERY });
  const [searchDraft, setSearchDraft] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Detail modal
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Order | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [actionTarget, setActionTarget] = useState<OrderStatus | ''>('');
  const [actionDate, setActionDate] = useState('');
  const [actionRemark, setActionRemark] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSaving, setActionSaving] = useState(false);
  const [actionSuccess, setActionSuccess] = useState('');

  // Export
  const [exporting, setExporting] = useState<'' | 'xlsx' | 'csv'>('');
  const [exportError, setExportError] = useState('');
  const [exportOk, setExportOk] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(PAGE_SIZE));
      if (query.status !== 'ALL') params.set('status', query.status);
      if (query.q.trim()) params.set('q', query.q.trim());
      if (query.from) params.set('from', query.from);
      if (query.to) params.set('to', query.to);
      const res = await api.get<OrdersResponse>(`/api/orders?${params.toString()}`);
      setData(res);
    } catch (e: any) {
      setError(e?.message || 'Could not load your orders.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [page, query, reloadTick]);

  useEffect(() => {
    void load();
  }, [load]);

  const setFilter = (changes: Partial<OrderQuery>) => {
    setQuery((prev) => ({ ...prev, ...changes }));
    setPage(1);
  };

  const applySearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    setFilter({ q: searchDraft.trim() });
  };

  const clearFilters = () => {
    setSearchDraft('');
    setQuery({ ...EMPTY_QUERY });
    setPage(1);
  };

  const filtersActive = Boolean(query.status !== 'ALL' || query.q || query.from || query.to);
  const summary = data?.summary;
  const orders = data?.orders || [];

  const openDetail = async (order: Order) => {
    setDetailId(order.id);
    setDetail(order);
    setDetailError('');
    setActionTarget('');
    setActionError('');
    setActionSuccess('');
    setActionRemark('');
    setDetailLoading(true);
    try {
      const res = await api.get<{ order: Order }>(`/api/orders/${order.id}`);
      setDetail(res.order);
    } catch (e: any) {
      setDetailError(e?.message || 'Could not load the order details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    if (actionSaving) return;
    setDetailId(null);
    setDetail(null);
    setDetailError('');
    setActionTarget('');
    setActionError('');
    setActionSuccess('');
  };

  const beginAction = (status: OrderStatus) => {
    setActionTarget(status);
    setActionDate(toLocalDateTimeInput(new Date()));
    setActionRemark('');
    setActionError('');
    setActionSuccess('');
  };

  const submitAction = async () => {
    if (!detail || !actionTarget) return;
    if (!actionDate) {
      setActionError('Choose the action date and time.');
      return;
    }
    const parsedDate = new Date(actionDate);
    if (Number.isNaN(parsedDate.getTime())) {
      setActionError('Enter a valid action date and time.');
      return;
    }
    if (actionRemark.length > 500) {
      setActionError('Remark is too long (maximum 500 characters).');
      return;
    }
    setActionSaving(true);
    setActionError('');
    setActionSuccess('');
    try {
      const res = await api.patch<{ message: string; order: Order }>(`/api/orders/${detail.id}/status`, {
        status: actionTarget,
        statusDate: parsedDate.toISOString(),
        remark: actionRemark.trim(),
      });
      setDetail(res.order);
      setActionSuccess(res.message || `Order marked as ${ORDER_STATUS_LABELS[actionTarget]}.`);
      setActionTarget('');
      setActionRemark('');
      setReloadTick((n) => n + 1);
    } catch (e: any) {
      setActionError(e?.message || 'Could not update the order status.');
    } finally {
      setActionSaving(false);
    }
  };

  const downloadExport = async (format: 'xlsx' | 'csv') => {
    setExporting(format);
    setExportError('');
    setExportOk('');
    try {
      const params = new URLSearchParams();
      params.set('format', format);
      if (query.status !== 'ALL') params.set('status', query.status);
      if (query.q.trim()) params.set('q', query.q.trim());
      if (query.from) params.set('from', query.from);
      if (query.to) params.set('to', query.to);
      const res = await apiRequest(`/api/orders/export?${params.toString()}`);
      if (!res.ok) {
        let message = `Export failed (HTTP ${res.status}). Please try again.`;
        try {
          const body = await res.json();
          if (body?.error) message = body.error;
        } catch {
          /* keep generic message */
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match?.[1] || `orders.${format}`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setExportOk(`Downloaded ${filename}`);
    } catch (e: any) {
      setExportError(e?.message || 'Could not export orders.');
    } finally {
      setExporting('');
    }
  };

  const countForTab = useMemo(() => {
    return (tab: 'ALL' | OrderStatus): number => {
      if (!summary) return 0;
      if (tab === 'ALL') return summary.total;
      return summary.byStatus?.[tab] ?? 0;
    };
  }, [summary]);

  return (
    <div className="app-page" data-orders-page>
      <div className="container-app">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Deal · Catalog Order</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <ShoppingBag className="h-7 w-7 text-brand-600" /> Catalog Order
            </h1>
            <p className="page-subtitle max-w-2xl">
              Orders placed on your public catalog storefront. Only orders that belong to your account are shown
              here — accept, reject, cancel or convert them to a sale, and download them in Excel or CSV.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void downloadExport('xlsx')}
              disabled={exporting !== ''}
              data-orders-export="xlsx"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {exporting === 'xlsx' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              {exporting === 'xlsx' ? 'Preparing Excel...' : 'Download Excel'}
            </button>
            <button
              type="button"
              onClick={() => void downloadExport('csv')}
              disabled={exporting !== ''}
              data-orders-export="csv"
              className="btn-secondary h-10"
            >
              {exporting === 'csv' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {exporting === 'csv' ? 'Preparing CSV...' : 'Download CSV'}
            </button>
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              disabled={loading}
              className="btn-secondary h-10"
              aria-label="Refresh orders"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {(exportError || exportOk) && (
          <div
            className={`${exportError ? 'alert-error' : 'alert-success'} mb-4`}
            role={exportError ? 'alert' : 'status'}
            data-orders-export-status
          >
            {exportError ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{exportError || exportOk}</span>
          </div>
        )}

        {/* Summary cards */}
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-order-summary>
          {(
            [
              { key: 'PENDING', label: 'Pending', value: summary?.pending ?? 0, icon: Clock, tone: 'bg-amber-50 text-amber-700 border-amber-100' },
              { key: 'ACCEPTED', label: 'Accepted', value: summary?.accepted ?? 0, icon: CheckCircle2, tone: 'bg-sky-50 text-sky-700 border-sky-100' },
              { key: 'SALE', label: 'Converted to Sale', value: summary?.sale ?? 0, icon: IndianRupee, tone: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
              { key: 'REJECTED', label: 'Rejected', value: summary?.rejected ?? 0, icon: XCircle, tone: 'bg-red-50 text-red-700 border-red-100' },
              { key: 'CANCELLED', label: 'Cancelled', value: summary?.cancelled ?? 0, icon: Ban, tone: 'bg-slate-100 text-slate-700 border-slate-200' },
            ] as Array<{ key: OrderStatus; label: string; value: number; icon: any; tone: string }>
          ).map((card) => (
            <button
              key={card.key}
              type="button"
              onClick={() => setFilter({ status: card.key })}
              data-order-summary-card={card.key}
              className={`card flex items-center gap-3 p-3.5 text-left transition hover:-translate-y-0.5 hover:shadow-card-hover ${
                query.status === card.key ? 'ring-2 ring-brand-500/40' : ''
              }`}
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${card.tone}`}>
                <card.icon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xl font-extrabold leading-none text-slate-900" data-order-summary-value={card.key}>
                  {card.value}
                </span>
                <span className="mt-1 block truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </span>
              </span>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="card mb-5 space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter orders by status">
            {STATUS_TABS.map((tab) => {
              const active = query.status === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-order-status-tab={tab.id}
                  onClick={() => setFilter({ status: tab.id })}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? tab.activeClass
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <tab.icon className="h-3.5 w-3.5" /> {tab.label}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/20 text-current' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {countForTab(tab.id)}
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={applySearch} className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Search by order no, party name or mobile number"
                aria-label="Search orders"
                data-orders-search
                className="input h-10 w-full pl-9 pr-9"
              />
              {searchDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft('');
                    setFilter({ q: '' });
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <span className="shrink-0">From</span>
              <input
                type="date"
                value={query.from}
                onChange={(e) => setFilter({ from: e.target.value })}
                aria-label="Order date from"
                data-orders-from
                className="input h-10 w-full"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <span className="shrink-0">To</span>
              <input
                type="date"
                value={query.to}
                onChange={(e) => setFilter({ to: e.target.value })}
                aria-label="Order date to"
                data-orders-to
                className="input h-10 w-full"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2 lg:col-span-4">
              <button type="submit" className="btn-primary btn-sm h-9" data-orders-search-submit>
                <Search className="h-3.5 w-3.5" /> Search
              </button>
              {filtersActive && (
                <button type="button" onClick={clearFilters} className="btn-secondary btn-sm h-9" data-orders-clear>
                  <X className="h-3.5 w-3.5" /> Clear filters
                </button>
              )}
              <span className="ml-auto text-xs text-slate-500">
                {data ? `${data.total} order${data.total === 1 ? '' : 's'} match` : ' '}
              </span>
            </div>
          </form>
        </div>

        {error && (
          <div role="alert" className="alert-error mb-4">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={() => setReloadTick((n) => n + 1)} className="font-semibold underline">
              Try again
            </button>
          </div>
        )}

        {/* Orders list */}
        <div className="card overflow-hidden">
          {loading && !data ? (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading your orders...
            </div>
          ) : orders.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 text-center sm:p-14" data-orders-empty>
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-amber-50 text-indigo-600">
                <ShoppingBag className="h-7 w-7" />
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {filtersActive ? 'No orders match these filters' : 'No orders yet'}
              </h2>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                {filtersActive
                  ? 'Try a different status, search term or date range.'
                  : 'When customers place orders on your public catalog storefront, they will appear here with full party details and items.'}
              </p>
              {filtersActive ? (
                <button type="button" onClick={clearFilters} className="btn-secondary btn-sm mt-4">
                  Clear filters
                </button>
              ) : (
                <Link href="/settings#business-profile" className="btn-primary btn-sm mt-4">
                  Get your catalog link
                </Link>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm" data-orders-table>
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">Order No</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Party Name &amp; Mobile</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3 text-right">Est. Total</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((order) => (
                      <tr key={order.id} data-order-row={order.id} data-order-no={order.orderNo} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 align-top">
                          <span className="font-mono text-xs font-bold text-slate-900" data-order-no-text>
                            {order.orderNo}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top text-xs text-slate-600">
                          <span className="block font-semibold text-slate-800">{formatDate(order.orderDate)}</span>
                          <span className="text-slate-400">{formatDateTime(order.orderDate)}</span>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span className="block font-semibold text-slate-900" data-order-party>
                            {order.customerName}
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-500" data-order-mobile>
                            {order.customerPhone}
                          </span>
                        </td>
                        <td className="max-w-[300px] px-4 py-3 align-top">
                          <p className="line-clamp-2 text-xs leading-relaxed text-slate-700" title={order.items.map((i) => `${i.name}${i.company ? ` (${i.company})` : ''} × ${i.quantity}`).join(', ')}>
                            {order.items.map((item, idx) => (
                              <span key={item.id || idx}>
                                {idx > 0 ? ', ' : ''}
                                <span className="font-semibold">{item.name}</span>
                                {item.company ? <span className="text-slate-400"> ({item.company})</span> : null} × {item.quantity}
                              </span>
                            ))}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {order.totalItems} product{order.totalItems === 1 ? '' : 's'} · {order.totalQuantity} unit
                            {order.totalQuantity === 1 ? '' : 's'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right align-top text-sm font-bold text-slate-900">
                          {formatINR(order.subtotal)}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_BADGE[order.status] || STATUS_BADGE.PENDING}`}
                            data-order-status-badge={order.status}
                          >
                            {order.statusLabel || ORDER_STATUS_LABELS[order.status] || order.status}
                          </span>
                          {order.statusDate && (
                            <span className="mt-1 block text-[10px] text-slate-400">{formatDateTime(order.statusDate)}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() => void openDetail(order)}
                            data-order-open={order.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                          >
                            <Eye className="h-3.5 w-3.5" /> View / Action
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data && (
                <Pagination
                  page={data.page}
                  totalPages={data.totalPages}
                  total={data.total}
                  limit={data.limit}
                  itemLabel="orders"
                  onPageChange={(next) => setPage(next)}
                  disabled={loading}
                />
              )}
            </>
          )}
        </div>

        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Order status rules: Pending can be accepted, rejected, cancelled or converted to a sale. Accepted can be
          converted to a sale, rejected or cancelled. Rejected, cancelled and converted orders are final.
        </p>
      </div>

      {/* Order detail modal */}
      {detailId && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[2px] sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Order ${detail?.orderNo || ''} details`}
          data-order-detail-modal
        >
          <div className="my-6 w-full max-w-3xl rounded-2xl bg-white shadow-2xl" data-order-detail>
            {!detail ? (
              <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading order...
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">Order details</p>
                    <h2 className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-lg font-extrabold text-slate-900">
                      <span data-order-detail-no>{detail.orderNo}</span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-sans text-[11px] font-semibold ${STATUS_BADGE[detail.status] || STATUS_BADGE.PENDING}`}
                        data-order-detail-status={detail.status}
                      >
                        {detail.statusLabel || ORDER_STATUS_LABELS[detail.status]}
                      </span>
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Placed {formatDateTime(detail.orderDate)}
                      {detail.statusDate ? ` · Status updated ${formatDateTime(detail.statusDate)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeDetail}
                    disabled={actionSaving}
                    aria-label="Close order details"
                    data-order-detail-close
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-5 px-5 py-5 sm:px-6">
                  {detailError && (
                    <div role="alert" className="alert-error">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{detailError}</span>
                    </div>
                  )}
                  {detailLoading && (
                    <p className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Refreshing order details...
                    </p>
                  )}

                  {/* Party */}
                  <section className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Party name</p>
                      <p className="mt-1 text-sm font-bold text-slate-900" data-order-detail-party>
                        {detail.customerName}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Mobile no</p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900" data-order-detail-mobile>
                        <Phone className="h-3.5 w-3.5 text-slate-400" /> {detail.customerPhone}
                      </p>
                    </div>
                    {detail.customerEmail && (
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Email</p>
                        <p className="mt-1 flex items-center gap-1.5 break-all text-sm text-slate-700">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" /> {detail.customerEmail}
                        </p>
                      </div>
                    )}
                    {detail.customerAddress && (
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Address</p>
                        <p className="mt-1 flex items-start gap-1.5 text-sm text-slate-700">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" /> {detail.customerAddress}
                        </p>
                      </div>
                    )}
                    {detail.note && (
                      <div className="sm:col-span-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Customer note</p>
                        <p className="mt-1 flex items-start gap-1.5 whitespace-pre-line text-sm text-slate-700">
                          <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" /> {detail.note}
                        </p>
                      </div>
                    )}
                    {detail.remark && (
                      <div className="sm:col-span-2">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Latest remark</p>
                        <p className="mt-1 whitespace-pre-line text-sm font-medium text-slate-800" data-order-detail-remark>
                          {detail.remark}
                        </p>
                      </div>
                    )}
                  </section>

                  {/* Items */}
                  <section>
                    <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Package className="h-4 w-4 text-slate-500" /> Items ordered
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full min-w-[520px] text-left text-sm" data-order-detail-items>
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            <th className="px-3 py-2">Product</th>
                            <th className="px-3 py-2 text-right">Rate</th>
                            <th className="px-3 py-2 text-right">Qty</th>
                            <th className="px-3 py-2 text-right">Line total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detail.items.map((item) => (
                            <tr key={item.id}>
                              <td className="px-3 py-2.5">
                                <p className="font-semibold text-slate-900">{item.name}</p>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {[item.company, item.category].filter(Boolean).join(' · ') || '—'}
                                </p>
                              </td>
                              <td className="px-3 py-2.5 text-right text-xs text-slate-600">
                                {item.unitPrice !== null ? formatINR(item.unitPrice) : item.priceLabel || 'On request'}
                              </td>
                              <td className="px-3 py-2.5 text-right font-semibold text-slate-900">{item.quantity}</td>
                              <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                                {item.lineTotal !== null ? formatINR(item.lineTotal) : 'To be confirmed'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-slate-200 bg-slate-50">
                            <td colSpan={3} className="px-3 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-slate-500">
                              Estimated total · {detail.totalQuantity} unit{detail.totalQuantity === 1 ? '' : 's'}
                            </td>
                            <td className="px-3 py-2.5 text-right text-base font-extrabold text-slate-900" data-order-detail-total>
                              {formatINR(detail.subtotal)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </section>

                  {/* Actions */}
                  <section className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4" data-order-actions>
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Check className="h-4 w-4 text-indigo-600" /> Order actions
                    </h3>
                    {actionSuccess && (
                      <div className="alert-success mt-3" role="status" data-order-action-success>
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{actionSuccess}</span>
                      </div>
                    )}
                    {detail.allowedNextStatuses.length === 0 ? (
                      <p className="mt-2 text-xs leading-relaxed text-slate-600" data-order-final-state>
                        This order is marked as <strong>{detail.statusLabel || ORDER_STATUS_LABELS[detail.status]}</strong>{' '}
                        and is in a final state. No further status changes are allowed.
                      </p>
                    ) : !actionTarget ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {ACTION_ORDER.filter((status) => detail.allowedNextStatuses.includes(status)).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => beginAction(status)}
                            data-order-action={status}
                            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold shadow-sm transition ${ACTION_META[status].buttonClass}`}
                          >
                            {status === 'ACCEPTED' && <CheckCircle2 className="h-4 w-4" />}
                            {status === 'SALE' && <IndianRupee className="h-4 w-4" />}
                            {status === 'REJECTED' && <XCircle className="h-4 w-4" />}
                            {status === 'CANCELLED' && <Ban className="h-4 w-4" />}
                            {ACTION_META[status].label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void submitAction();
                        }}
                        className="mt-3 space-y-3"
                        data-order-action-form={actionTarget}
                      >
                        <p className="text-xs font-medium text-slate-600">
                          <span className="font-bold text-slate-900">{ACTION_META[actionTarget].label}:</span>{' '}
                          {ACTION_META[actionTarget].hint}
                        </p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="block">
                            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
                              Action date &amp; time <span className="text-red-500">*</span>
                            </span>
                            <input
                              type="datetime-local"
                              value={actionDate}
                              onChange={(e) => setActionDate(e.target.value)}
                              required
                              data-order-action-date
                              className="input h-10 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
                              Remark ({actionRemark.length}/500)
                            </span>
                            <input
                              type="text"
                              value={actionRemark}
                              onChange={(e) => setActionRemark(e.target.value)}
                              maxLength={500}
                              placeholder="e.g. Confirmed on call, delivery by Friday"
                              data-order-action-remark
                              className="input h-10 w-full"
                            />
                          </label>
                        </div>
                        {actionError && (
                          <div className="alert-error" role="alert" data-order-action-error>
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{actionError}</span>
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="submit"
                            disabled={actionSaving}
                            data-order-action-submit
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {actionSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            {actionSaving ? 'Saving...' : `Confirm ${ACTION_META[actionTarget].label}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget('');
                              setActionError('');
                            }}
                            disabled={actionSaving}
                            className="btn-secondary h-10"
                          >
                            Back
                          </button>
                        </div>
                      </form>
                    )}
                  </section>

                  {/* History */}
                  {detail.statusHistory.length > 0 && (
                    <section data-order-history>
                      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        <History className="h-4 w-4 text-slate-500" /> Status history
                      </h3>
                      <ol className="space-y-2">
                        {[...detail.statusHistory].reverse().map((entry, idx) => (
                          <li key={idx} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">
                                {entry.from ? `${statusLabelOf(entry.from)} → ` : ''}
                                {statusLabelOf(entry.status)}
                              </span>
                              <span className="text-[11px] text-slate-500">{formatDateTime(entry.at || entry.recordedAt)}</span>
                            </div>
                            {entry.remark && <p className="mt-1 text-slate-600">{entry.remark}</p>}
                            {entry.byEmail && <p className="mt-0.5 text-[10px] text-slate-400">by {entry.byEmail}</p>}
                          </li>
                        ))}
                      </ol>
                    </section>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
