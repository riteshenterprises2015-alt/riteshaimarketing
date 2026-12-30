'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import Modal from '@/components/ui/Modal';
import LineItemsEditor, {
  emptyLine,
  lineToPayload,
  loadProductPicks,
  type LineDraft,
  type ProductPick,
} from '@/components/deals/LineItemsEditor';
import {
  DEAL_PRIORITIES,
  DEAL_PRIORITY_LABELS,
  DEAL_STATUSES,
  dealStatusBadgeClass,
  dealStatusLabel,
  formatDate,
  formatINR,
  type DealListResponse,
  type DealRow,
  type OutletOption,
  type StaffRow,
} from '@/lib/deals';

interface OrderDraft {
  outletId: string;
  dueDate: string;
  priority: string;
  assignedToId: string;
  description: string;
}

const EMPTY_DRAFT: OrderDraft = { outletId: '', dueDate: '', priority: 'MEDIUM', assignedToId: '', description: '' };

export default function DealOrdersPage() {
  const [products, setProducts] = useState<ProductPick[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [data, setData] = useState<DealListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState<OrderDraft>(EMPTY_DRAFT);
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [viewOrder, setViewOrder] = useState<DealRow | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ type: 'ORDER', limit: '100', page: '1' });
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('q', search.trim());
      const res = await api.get<DealListResponse>(`/api/deals?${params.toString()}`);
      setData(res);
    } catch (e: any) {
      setError(e?.message || 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    let cancelled = false;
    setProductsLoading(true);
    loadProductPicks()
      .then((list) => {
        if (!cancelled) setProducts(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setProductsLoading(false);
      });
    Promise.all([
      api.get<{ outlets: OutletOption[] }>('/api/outlets/options').catch(() => ({ outlets: [] })),
      api.get<{ staff: StaffRow[] }>('/api/staff?activeOnly=true').catch(() => ({ staff: [] })),
    ])
      .then(([o, s]) => {
        if (cancelled) return;
        setOutlets(Array.isArray(o?.outlets) ? o.outlets : []);
        setStaff(Array.isArray(s?.staff) ? s.staff : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const openCreate = () => {
    setDraft(EMPTY_DRAFT);
    setLines([emptyLine()]);
    setFormError('');
    setCreateOpen(true);
  };

  const submitOrder = async () => {
    const outletId = draft.outletId || outlets[0]?.id || '';
    if (!outletId) {
      setFormError('Select an outlet for this order.');
      return;
    }
    const validLines = lines.filter((l) => l.productIndex !== '' || l.name.trim());
    if (validLines.length === 0) {
      setFormError('Add at least one item to the order.');
      return;
    }
    for (const l of validLines) {
      const qty = Number(l.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        setFormError('Quantity must be greater than 0 for every item.');
        return;
      }
      if (l.productIndex === '' && l.unitPrice.trim() === '') {
        setFormError(`Enter the rate for custom item "${l.name.trim()}".`);
        return;
      }
      if (l.productIndex === '' && l.gstRate.trim() !== '' && Number(l.gstRate) > 0 && l.unitPrice.trim() === '') {
        setFormError('Enter a rate to calculate GST.');
        return;
      }
    }
    setSaving(true);
    setFormError('');
    try {
      const payload: Record<string, any> = {
        type: 'ORDER',
        outletId,
        items: validLines.map(lineToPayload),
        priority: draft.priority,
      };
      if (draft.dueDate) payload.dueDate = draft.dueDate;
      if (draft.description.trim()) payload.description = draft.description.trim();
      if (draft.assignedToId) payload.assignedToId = draft.assignedToId;
      const res = await api.post<{ message: string; deal: DealRow }>('/api/deals', payload);
      setNotice(res.message || 'Order created.');
      setCreateOpen(false);
      await loadOrders();
    } catch (e: any) {
      setFormError(e?.message || 'Could not create the order.');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (deal: DealRow, next: string) => {
    setStatusBusyId(deal.id);
    setError('');
    setNotice('');
    try {
      const res = await api.patch<{ message: string; deal: DealRow }>(`/api/deals/${deal.id}`, { status: next });
      setNotice(res.message || 'Order status updated.');
      await loadOrders();
    } catch (e: any) {
      setError(e?.message || 'Could not change the order status.');
    } finally {
      setStatusBusyId(null);
    }
  };

  const deleteOrderDeal = async (deal: DealRow) => {
    if (!window.confirm('Remove this order entry from Deal → Order? The order itself stays in Catalog Order.')) return;
    setError('');
    try {
      const res = await api.delete<{ message?: string }>(`/api/deals/${deal.id}`);
      setNotice(res?.message || 'Order entry removed.');
      await loadOrders();
    } catch (e: any) {
      setError(e?.message || 'Could not remove this order entry.');
    }
  };

  const orders = data?.deals || [];
  const statusTabs = useMemo(() => ['ALL', ...DEAL_STATUSES.ORDER], []);
  const totals = useMemo(() => {
    let value = 0;
    for (const o of orders) value += Number(o.order?.subtotal ?? o.amount ?? 0);
    return value;
  }, [orders]);

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Deal · Order</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <ShoppingBag className="h-7 w-7 text-indigo-600" /> Deal Order
            </h1>
            <p className="page-subtitle max-w-3xl">
              Create field-sales orders from your bulk items. Search items by name, company, category, MRP, item code
              or barcode, then set quantity, free quantity, rate, discount % and GST. Totals are calculated
              automatically. Catalog storefront orders are under Deal → Catalog Order.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void loadOrders()} disabled={loading} className="btn-secondary h-10">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={openCreate} className="btn-primary h-10" data-order-create-open>
              <Plus className="h-4 w-4" /> New Order
            </button>
          </div>
        </div>

        {error ? (
          <div className="alert-error mb-4" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
          </div>
        ) : null}
        {notice ? (
          <div className="alert-success mb-4" role="status">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{notice}</span>
          </div>
        ) : null}

        <div className="card mb-5 flex flex-wrap items-center gap-3 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {statusTabs.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === st
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                }`}
              >
                {st === 'ALL' ? 'All Orders' : dealStatusLabel(st)}
              </button>
            ))}
          </div>
          <input
            className="input h-9 min-w-[200px] flex-1 !py-1.5 text-sm"
            placeholder="Search order no, outlet, item..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search orders"
          />
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>
              <span className="font-bold text-slate-800">{orders.length}</span> orders
            </span>
            <span>
              Value: <span className="font-bold text-slate-800">{formatINR(totals)}</span>
            </span>
          </div>
        </div>

        {loading && !data ? (
          <div className="card p-10 text-center text-sm text-slate-500">Loading orders...</div>
        ) : orders.length === 0 ? (
          <div className="card flex flex-col items-center justify-center p-10 text-center">
            <ShoppingBag className="mb-3 h-10 w-10 text-indigo-300" />
            <h2 className="font-display text-lg font-bold text-slate-900">No orders yet</h2>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              Click New Order to pick items from your bulk Product Master, set quantity, free qty, rate, discount and
              GST, and save the order against an outlet.
            </p>
            <button type="button" onClick={openCreate} className="btn-primary mt-4 h-10">
              <Plus className="h-4 w-4" /> Create first order
            </button>
          </div>
        ) : (
          <div className="table-shell overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Order</th>
                  <th className="th">Outlet</th>
                  <th className="th">Items</th>
                  <th className="th text-right">Amount</th>
                  <th className="th">Status</th>
                  <th className="th">Due</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {orders.map((o) => {
                  const allowed = o.order?.allowedNextStatuses || [];
                  const nextOptions = allowed.filter((s) => s !== o.status);
                  return (
                    <tr key={o.id} className="align-top hover:bg-slate-50/60" data-order-row={o.id}>
                      <td className="td">
                        <p className="font-semibold text-slate-900">{o.order?.orderNo || o.title}</p>
                        <p className="text-[11px] text-slate-500">{formatDate(o.createdAt)}</p>
                      </td>
                      <td className="td">
                        <p className="font-medium text-slate-800">{o.outlet?.name || '—'}</p>
                        <p className="text-[11px] text-slate-500">{o.outlet?.outletCode || ''}</p>
                      </td>
                      <td className="td max-w-[260px]">
                        {o.order?.items?.length ? (
                          <ul className="space-y-0.5 text-xs text-slate-600">
                            {o.order.items.slice(0, 3).map((it) => (
                              <li key={it.id} className="truncate">
                                {it.name} × {it.quantity}
                                {it.freeQty ? ` + ${it.freeQty} free` : ''}
                                {it.lineTotal !== null ? ` · ${formatINR(it.lineTotal)}` : ''}
                              </li>
                            ))}
                            {o.order.items.length > 3 ? (
                              <li className="text-slate-400">+{o.order.items.length - 3} more</li>
                            ) : null}
                          </ul>
                        ) : (
                          <span className="text-xs text-slate-400">No items</span>
                        )}
                      </td>
                      <td className="td text-right font-bold text-slate-900">
                        {formatINR(o.order?.subtotal ?? o.amount)}
                      </td>
                      <td className="td">
                        <span className={`badge ${dealStatusBadgeClass(o.status)}`}>{dealStatusLabel(o.status)}</span>
                        {nextOptions.length > 0 ? (
                          <select
                            className="input mt-1.5 !py-1 text-xs"
                            value=""
                            disabled={statusBusyId === o.id}
                            onChange={(e) => {
                              if (e.target.value) void changeStatus(o, e.target.value);
                            }}
                            aria-label={`Change status for ${o.order?.orderNo || o.title}`}
                          >
                            <option value="">Change status...</option>
                            {nextOptions.map((s) => (
                              <option key={s} value={s}>
                                {dealStatusLabel(s)}
                              </option>
                            ))}
                          </select>
                        ) : null}
                      </td>
                      <td className="td text-xs text-slate-600">{o.dueDate ? formatDate(o.dueDate) : '—'}</td>
                      <td className="td">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            className="btn-secondary btn-sm h-8"
                            onClick={() => setViewOrder(o)}
                            aria-label="View order details"
                          >
                            <Eye className="h-3.5 w-3.5" /> View
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-sm h-8 px-2 text-slate-400 hover:text-red-600"
                            onClick={() => void deleteOrderDeal(o)}
                            aria-label={`Remove ${o.order?.orderNo || o.title}`}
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
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => {
          if (!saving) setCreateOpen(false);
        }}
        title="New Deal Order"
        subtitle="Pick an outlet, search items from your bulk Product Master, adjust qty / free qty / rate / discount / GST and save."
        icon={<ShoppingBag className="h-4 w-4" />}
        size="2xl"
        testId="order-create-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setCreateOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn-primary h-10" onClick={() => void submitOrder()} disabled={saving} data-order-submit>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Create Order
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <div className="alert-error" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{formError}</span>
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="order-outlet">
                Outlet <span className="text-red-500">*</span>
              </label>
              <select
                id="order-outlet"
                className="input !py-2"
                value={draft.outletId || outlets[0]?.id || ''}
                onChange={(e) => setDraft((d) => ({ ...d, outletId: e.target.value }))}
              >
                {outlets.length === 0 ? <option value="">No outlets in Outlet Master</option> : null}
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.outletCode ? ` (${o.outletCode})` : ''}
                    {o.city ? ` — ${o.city}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="order-due-date">
                Due date (optional)
              </label>
              <input
                id="order-due-date"
                type="date"
                className="input !py-2"
                value={draft.dueDate}
                onChange={(e) => setDraft((d) => ({ ...d, dueDate: e.target.value }))}
              />
            </div>
            <div>
              <label className="label" htmlFor="order-priority">
                Priority
              </label>
              <select
                id="order-priority"
                className="input !py-2"
                value={draft.priority}
                onChange={(e) => setDraft((d) => ({ ...d, priority: e.target.value }))}
              >
                {DEAL_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {DEAL_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="order-assignee">
                Assign to staff (optional)
              </label>
              <select
                id="order-assignee"
                className="input !py-2"
                value={draft.assignedToId}
                onChange={(e) => setDraft((d) => ({ ...d, assignedToId: e.target.value }))}
              >
                <option value="">Outlet salesman / unassigned</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.designation ? ` — ${s.designation}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="order-note">
                Note for the order (optional)
              </label>
              <input
                id="order-note"
                className="input !py-2"
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                maxLength={500}
                placeholder="Delivery instruction or remark"
              />
            </div>
          </div>
          <LineItemsEditor products={products} lines={lines} onChange={setLines} loading={productsLoading} />
        </div>
      </Modal>

      <Modal
        open={!!viewOrder}
        onClose={() => setViewOrder(null)}
        title={viewOrder ? `Order ${viewOrder.order?.orderNo || ''}` : 'Order'}
        subtitle={viewOrder ? `${viewOrder.outlet?.name || ''} · ${formatDate(viewOrder.createdAt)}` : undefined}
        icon={<ShoppingBag className="h-4 w-4" />}
        size="xl"
      >
        {viewOrder ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className={`badge ${dealStatusBadgeClass(viewOrder.status)}`}>{dealStatusLabel(viewOrder.status)}</span>
              <span className="badge border-slate-200 bg-white text-slate-700">
                Total: {formatINR(viewOrder.order?.subtotal ?? viewOrder.amount)}
              </span>
              {viewOrder.dueDate ? <span>Due: {formatDate(viewOrder.dueDate)}</span> : null}
              {viewOrder.assignedTo?.name ? <span>Assigned to: {viewOrder.assignedTo.name}</span> : null}
            </div>
            {viewOrder.description ? <p className="text-sm text-slate-600">{viewOrder.description}</p> : null}
            <div className="table-shell overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Item</th>
                    <th className="th text-right">Qty</th>
                    <th className="th text-right">Free</th>
                    <th className="th text-right">Rate</th>
                    <th className="th text-right">Disc %</th>
                    <th className="th text-right">GST %</th>
                    <th className="th text-right">GST</th>
                    <th className="th text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {(viewOrder.order?.items || []).map((it) => (
                    <tr key={it.id}>
                      <td className="td">
                        <p className="font-semibold text-slate-900">{it.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {[it.company, it.itemCode, it.hsn ? `HSN ${it.hsn}` : ''].filter(Boolean).join(' · ')}
                        </p>
                      </td>
                      <td className="td text-right">{it.quantity}</td>
                      <td className="td text-right">{it.freeQty || 0}</td>
                      <td className="td text-right">{it.unitPrice !== null ? formatINR(it.unitPrice) : '—'}</td>
                      <td className="td text-right">{it.discountPercent ?? 0}</td>
                      <td className="td text-right">{it.gstRate ?? 0}</td>
                      <td className="td text-right">{it.gstAmount !== null && it.gstAmount !== undefined ? formatINR(it.gstAmount) : '—'}</td>
                      <td className="td text-right font-bold">{it.lineTotal !== null ? formatINR(it.lineTotal) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
