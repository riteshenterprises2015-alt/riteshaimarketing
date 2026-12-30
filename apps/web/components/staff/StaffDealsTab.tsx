'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { staffApi } from '@/lib/staff-api';
import {
  DEAL_PRIORITIES,
  DEAL_PRIORITY_LABELS,
  DEAL_STATUSES,
  DEAL_TYPE_LABELS,
  dealStatusBadgeClass,
  dealStatusLabel,
  formatDate,
  formatINR,
  type DealListResponse,
  type DealRow,
  type DealType,
} from '@/lib/deals';
import {
  computeLine,
  computeTotals,
  emptyLine,
  lineToPayload,
  type LineDraft,
} from '@/components/deals/LineItemsEditor';

export interface StaffPortalOutlet {
  id: string;
  name: string;
  outletCode: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  area: string;
  route: string;
  city: string;
  state: string;
  category: string;
  color: string;
  notes: string;
  isActive: boolean;
}

export interface StaffMe {
  staff: {
    id: string;
    name: string;
    loginId: string;
    email: string;
    phone: string;
    designation: string;
    area: string;
    route: string;
  };
  businessName: string;
  permissions: Record<string, string>;
  menuKeys: string[];
  menuLabels: Record<string, string>;
  levelLabels: Record<string, string>;
  can: { view: string[]; create: string[]; delete: string[]; print: string[] };
}

function esc(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printDeal(deal: DealRow, businessName: string) {
  const items = deal.items || deal.order?.items || [];
  const rows = items
    .map(
      (it, i) => `<tr><td>${i + 1}</td><td>${esc(it.name)}${it.itemCode ? `<div class="muted">${esc(it.itemCode)}</div>` : ''}</td>
      <td class="r">${it.quantity}${it.freeQty ? ` + ${it.freeQty} free` : ''}</td>
      <td class="r">${it.unitPrice !== null && it.unitPrice !== undefined ? it.unitPrice.toFixed(2) : '-'}</td>
      <td class="r">${it.discountPercent ?? 0}%</td><td class="r">${it.gstRate ?? 0}%</td>
      <td class="r b">${it.lineTotal !== null && it.lineTotal !== undefined ? it.lineTotal.toFixed(2) : '-'}</td></tr>`
    )
    .join('');
  const title =
    deal.type === 'QUOTATION'
      ? deal.quoteNo || deal.title || 'Quotation'
      : deal.type === 'ORDER'
        ? deal.order?.orderNo || deal.title || 'Order'
        : deal.title || DEAL_TYPE_LABELS[deal.type];
  const rowsBlock = rows
    ? `<table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Disc</th><th class="r">GST</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>`
    : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;margin:28px;}
    h1{font-size:20px;margin:0;} .muted{color:#64748b;font-size:11px;}
    .head{display:flex;justify-content:space-between;border-bottom:2px solid #4f46e5;padding-bottom:10px;margin-bottom:14px;}
    .meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;font-size:13px;margin-bottom:14px;}
    table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px;} th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top;}
    th{background:#eef2ff;} .r{text-align:right;} .b{font-weight:700;}
    .notes{margin-top:16px;font-size:12px;color:#334155;white-space:pre-wrap;}
    @media print{body{margin:12mm;}}
  </style></head><body>
    <div class="head"><div><h1>${esc(businessName || '')}</h1><div class="muted">${esc(DEAL_TYPE_LABELS[deal.type])}</div></div>
    <div style="text-align:right"><div style="font-weight:700">${esc(title)}</div><div class="muted">Date: ${esc(formatDate(deal.createdAt))}</div><div class="muted">Status: ${esc(dealStatusLabel(deal.status))}</div></div></div>
    <div class="meta">
      <div><strong>Outlet:</strong> ${esc(deal.outlet?.name || '-')}${deal.outlet?.outletCode ? ` (${esc(deal.outlet.outletCode)})` : ''}</div>
      <div><strong>Phone:</strong> ${esc(deal.outlet?.phone || '-')}</div>
      <div><strong>City / Area:</strong> ${esc([deal.outlet?.city, deal.outlet?.area].filter(Boolean).join(', ') || '-')}</div>
      ${deal.type === 'OUTSTANDING' ? `<div><strong>Bill No:</strong> ${esc(deal.billNo || '-')}</div><div><strong>Bill Date:</strong> ${esc(deal.billDate ? formatDate(deal.billDate) : '-')}</div><div><strong>Bill Value:</strong> ${formatINR(deal.billValue ?? deal.amount ?? 0)}</div><div><strong>Received:</strong> ${formatINR(deal.recd ?? deal.paidAmount ?? 0)}</div><div><strong>Due:</strong> ${formatINR(deal.due ?? deal.outstandingAmount ?? 0)}</div>${deal.remark ? `<div><strong>Remark:</strong> ${esc(deal.remark)}</div>` : ''}` : ''}
      ${deal.type === 'EXPIRY' ? `<div><strong>Product:</strong> ${esc(deal.productName || '-')}</div><div><strong>Batch:</strong> ${esc(deal.batchNo || '-')}</div><div><strong>Expiry:</strong> ${esc(deal.expiryDate ? formatDate(deal.expiryDate) : '-')}</div><div><strong>Quantity:</strong> ${deal.quantity ?? '-'}</div>` : ''}
      ${deal.type === 'HIGHLIGHT' ? `<div><strong>Highlighted by:</strong> ${esc(deal.highlightedBy || '-')}</div><div><strong>Highlighted at:</strong> ${esc(deal.highlightedAt ? formatDate(deal.highlightedAt) : '-')}</div>` : ''}
      ${deal.validUntil ? `<div><strong>Valid until:</strong> ${esc(formatDate(deal.validUntil))}</div>` : ''}
      ${deal.dueDate ? `<div><strong>Due date:</strong> ${esc(formatDate(deal.dueDate))}</div>` : ''}
      ${deal.type !== 'OUTSTANDING' && deal.amount ? `<div><strong>Amount:</strong> ${formatINR(deal.amount)}</div>` : ''}
    </div>
    ${rowsBlock}
    ${deal.description ? `<div class="notes"><strong>Notes:</strong> ${esc(deal.description)}</div>` : ''}
    <script>window.onload=function(){window.print();};</script></body></html>`;
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    window.alert('Please allow pop-ups to print.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

interface CreateForm {
  outletId: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  dueDate: string;
  validUntil: string;
  amount: string;
  paidAmount: string;
  quantity: string;
  productName: string;
  batchNo: string;
  expiryDate: string;
  billNo: string;
  billDate: string;
  remark: string;
}

function emptyForm(type: DealType, outletId: string): CreateForm {
  return {
    outletId,
    title: '',
    description: '',
    status: DEAL_STATUSES[type][0],
    priority: type === 'ORDER' ? 'MEDIUM' : 'MEDIUM',
    dueDate: '',
    validUntil: '',
    amount: '',
    paidAmount: '',
    quantity: '',
    productName: '',
    batchNo: '',
    expiryDate: '',
    billNo: '',
    billDate: '',
    remark: '',
  };
}

export default function StaffDealsTab({
  type,
  me,
  outlets,
  onChanged,
}: {
  type: DealType;
  me: StaffMe;
  outlets: StaffPortalOutlet[];
  onChanged?: () => void;
}) {
  const menuKey = ({
    ORDER: 'orders',
    QUOTATION: 'quotations',
    COMPLAINT: 'complaints',
    TASK: 'tasks',
    LEAD: 'leads',
    OUTSTANDING: 'outstanding',
    EXPIRY: 'expiry',
    HIGHLIGHT: 'highlights',
  } as Record<DealType, string>)[type];
  const canCreate = me.can.create.includes(menuKey);
  const canDelete = me.can.delete.includes(menuKey);
  const canPrint = me.can.print.includes(menuKey);

  const [data, setData] = useState<DealListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<CreateForm>(() => emptyForm(type, outlets[0]?.id || ''));
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewDeal, setViewDeal] = useState<DealRow | null>(null);

  const [editDeal, setEditDeal] = useState<DealRow | null>(null);
  const [editForm, setEditForm] = useState<{ status: string; description: string; paidAmount: string; remark: string; priority: string }>({
    status: '',
    description: '',
    paidAmount: '',
    remark: '',
    priority: '',
  });
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ type, limit: '100', page: '1' });
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('q', search.trim());
      const res = await staffApi.get<DealListResponse>(`/api/staff-portal/deals?${params.toString()}`);
      setData(res);
    } catch (e: any) {
      setError(e?.message || 'Could not load records.');
    } finally {
      setLoading(false);
    }
  }, [type, statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setData(null);
    setStatusFilter('ALL');
    setSearch('');
    setNotice('');
    setError('');
  }, [type]);

  const deals = data?.deals || [];

  const openCreate = () => {
    setForm(emptyForm(type, outlets[0]?.id || ''));
    setLines([emptyLine()]);
    setFormError('');
    setCreateOpen(true);
  };

  const totals = useMemo(() => computeTotals(lines), [lines]);

  const patchLine = (key: string, patch: Partial<LineDraft>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const submitCreate = async () => {
    const outletId = form.outletId || outlets[0]?.id || '';
    if (!outletId) {
      setFormError('No outlet is assigned to you. Ask your owner to assign an outlet in Outlet Master.');
      return;
    }
    setFormError('');
    const payload: Record<string, any> = { type, outletId, priority: form.priority };
    if (form.description.trim()) payload.description = form.description.trim();
    if (type === 'ORDER' || type === 'QUOTATION') {
      const valid = lines.filter((l) => l.name.trim() !== '');
      if (valid.length === 0) {
        setFormError('Add at least one item with an item name.');
        return;
      }
      for (const l of valid) {
        const qty = Number(l.quantity);
        if (!Number.isFinite(qty) || qty < 1) {
          setFormError('Quantity must be at least 1 for every item.');
          return;
        }
        if (l.unitPrice.trim() === '') {
          setFormError(`Enter the rate for "${l.name.trim()}".`);
          return;
        }
      }
      payload.items = valid.map(lineToPayload);
      if (type === 'ORDER' && form.dueDate) payload.dueDate = form.dueDate;
      if (type === 'QUOTATION') {
        if (form.title.trim()) payload.title = form.title.trim();
        if (form.validUntil) payload.validUntil = form.validUntil;
        if (form.status) payload.status = form.status;
      }
    } else if (type === 'OUTSTANDING') {
      const billValue = Number(form.amount);
      if (!form.billNo.trim()) {
        setFormError('Enter the bill number.');
        return;
      }
      if (!Number.isFinite(billValue) || billValue <= 0) {
        setFormError('Enter a bill value greater than 0.');
        return;
      }
      const recd = form.paidAmount.trim() === '' ? 0 : Number(form.paidAmount);
      if (!Number.isFinite(recd) || recd < 0) {
        setFormError('Received amount must be 0 or more.');
        return;
      }
      if (recd > billValue) {
        setFormError('Received amount cannot be more than the bill value.');
        return;
      }
      payload.billNo = form.billNo.trim();
      if (form.billDate) payload.billDate = form.billDate;
      payload.amount = billValue;
      payload.paidAmount = recd;
      if (form.remark.trim()) payload.remark = form.remark.trim();
      if (form.status) payload.status = form.status;
      payload.title = 'Bill ' + form.billNo.trim();
    } else if (type === 'EXPIRY') {
      if (!form.productName.trim()) {
        setFormError('Enter the product name.');
        return;
      }
      const qty = Number(form.quantity);
      if (!Number.isFinite(qty) || qty < 1) {
        setFormError('Enter the quantity (whole number of at least 1).');
        return;
      }
      payload.productName = form.productName.trim();
      if (form.batchNo.trim()) payload.batchNo = form.batchNo.trim();
      if (form.expiryDate) payload.expiryDate = form.expiryDate;
      payload.quantity = Math.floor(qty);
      if (form.amount.trim() !== '') payload.amount = Number(form.amount);
      if (!form.title.trim()) payload.title = form.productName.trim();
      if (form.status) payload.status = form.status;
    } else {
      if (!form.title.trim()) {
        setFormError(type === 'HIGHLIGHT' ? 'Write the highlight point.' : 'Enter the title.');
        return;
      }
      payload.title = form.title.trim();
      if (form.status) payload.status = form.status;
      if (form.dueDate) payload.dueDate = form.dueDate;
      if (form.amount.trim() !== '') payload.amount = Number(form.amount);
    }
    setSaving(true);
    try {
      const res = await staffApi.post<{ message: string }>('/api/staff-portal/deals', payload);
      setNotice(res.message || `${DEAL_TYPE_LABELS[type]} created.`);
      setCreateOpen(false);
      await load();
      onChanged?.();
    } catch (e: any) {
      setFormError(e?.message || 'Could not save this record.');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (deal: DealRow) => {
    setEditDeal(deal);
    setEditError('');
    setEditForm({
      status: deal.status,
      description: deal.description || '',
      paidAmount: deal.recd !== null && deal.recd !== undefined ? String(deal.recd) : deal.paidAmount !== null && deal.paidAmount !== undefined ? String(deal.paidAmount) : '',
      remark: deal.remark || '',
      priority: deal.priority || 'MEDIUM',
    });
  };

  const submitEdit = async () => {
    if (!editDeal) return;
    setEditBusy(true);
    setEditError('');
    try {
      const payload: Record<string, any> = {};
      if (editForm.status && editForm.status !== editDeal.status) payload.status = editForm.status;
      if ((editDeal.description || '') !== editForm.description) payload.description = editForm.description;
      if (editDeal.type === 'OUTSTANDING') {
        if (editForm.remark !== (editDeal.remark || '')) payload.remark = editForm.remark;
        if (editForm.paidAmount.trim() !== '') {
          const recd = Number(editForm.paidAmount);
          if (!Number.isFinite(recd) || recd < 0) {
            setEditError('Received amount must be 0 or more.');
            setEditBusy(false);
            return;
          }
          payload.paidAmount = recd;
        }
      }
      if (editDeal.type === 'ORDER' && editForm.status !== editDeal.status && editForm.remark.trim()) {
        payload.remark = editForm.remark.trim();
      }
      if (Object.keys(payload).length === 0) {
        setEditError('No changes were made.');
        setEditBusy(false);
        return;
      }
      const res = await staffApi.patch<{ message: string }>(`/api/staff-portal/deals/${editDeal.id}`, payload);
      setNotice(res.message || 'Record updated.');
      setEditDeal(null);
      await load();
      onChanged?.();
    } catch (e: any) {
      setEditError(e?.message || 'Could not update this record.');
    } finally {
      setEditBusy(false);
    }
  };

  const removeDeal = async (deal: DealRow) => {
    if (!window.confirm(`Delete "${deal.title || DEAL_TYPE_LABELS[type]}"?`)) return;
    setBusyId(deal.id);
    setError('');
    setNotice('');
    try {
      const res = await staffApi.delete<{ message?: string }>(`/api/staff-portal/deals/${deal.id}`);
      setNotice(res?.message || 'Record deleted.');
      await load();
      onChanged?.();
    } catch (e: any) {
      setError(e?.message || 'Could not delete this record.');
    } finally {
      setBusyId(null);
    }
  };

  const statusTabs = useMemo(() => ['ALL', ...DEAL_STATUSES[type]], [type]);
  const lineTypes = type === 'ORDER' || type === 'QUOTATION';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="eyebrow">My Work</span>
          <h2 className="font-display text-xl font-extrabold text-slate-900">{DEAL_TYPE_LABELS[type]}s</h2>
          <p className="text-sm text-slate-500">
            {type === 'ORDER'
              ? 'Orders assigned to you for your outlets. Creating an order here places a real order.'
              : type === 'QUOTATION'
                ? 'Prepare quotations for your outlets and print them. Accepted quotations can be converted to orders by your owner.'
                : `Records assigned to you for ${DEAL_TYPE_LABELS[type]}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load()} disabled={loading} className="btn-secondary h-10">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {canCreate ? (
            <button type="button" onClick={openCreate} className="btn-primary h-10" data-staff-deal-create>
              <Plus className="h-4 w-4" /> New {DEAL_TYPE_LABELS[type]}
            </button>
          ) : null}
        </div>
      </div>

      {!canCreate ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          You have {canPrint ? 'print-only' : 'view-only'} access to {DEAL_TYPE_LABELS[type]}s. Ask your owner for
          &quot;New&quot; permission to add or change records.
        </div>
      ) : null}

      {error ? (
        <div className="alert-error" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
        </div>
      ) : null}
      {notice ? (
        <div className="alert-success" role="status">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{notice}</span>
        </div>
      ) : null}

      <div className="card flex flex-wrap items-center gap-3 p-3.5">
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
              {st === 'ALL' ? 'All' : dealStatusLabel(st)}
            </button>
          ))}
        </div>
        <input
          className="input h-9 min-w-[180px] flex-1 !py-1.5 text-sm"
          placeholder="Search title, outlet, bill no, product..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search records"
        />
      </div>

      {loading && !data ? (
        <div className="card p-10 text-center text-sm text-slate-500">Loading...</div>
      ) : deals.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          No {DEAL_TYPE_LABELS[type].toLowerCase()} records yet for your outlets.
        </div>
      ) : (
        <div className="table-shell overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">Record</th>
                <th className="th">Outlet</th>
                <th className="th">Details</th>
                <th className="th">Status</th>
                <th className="th">Due / Expiry</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {deals.map((d) => (
                <tr key={d.id} className="align-top hover:bg-slate-50/60" data-staff-deal-row={d.id}>
                  <td className="td">
                    <p className="font-semibold text-slate-900">
                      {d.type === 'ORDER'
                        ? d.order?.orderNo || d.title
                        : d.type === 'QUOTATION'
                          ? d.quoteNo || d.title
                          : d.type === 'OUTSTANDING'
                            ? `Bill ${d.billNo || ''}`
                            : d.title || DEAL_TYPE_LABELS[type]}
                    </p>
                    <p className="text-[11px] text-slate-500">{formatDate(d.createdAt)}</p>
                    <span className={`badge mt-1 ${dealStatusBadgeClass(d.status)}`}>{dealStatusLabel(d.status)}</span>
                  </td>
                  <td className="td">
                    <p className="font-medium text-slate-800">{d.outlet?.name || '—'}</p>
                    <p className="text-[11px] text-slate-500">{d.outlet?.outletCode || ''}</p>
                  </td>
                  <td className="td max-w-[280px] text-xs text-slate-600">
                    {d.type === 'OUTSTANDING' ? (
                      <ul className="space-y-0.5">
                        <li>
                          Bill date: {d.billDate ? formatDate(d.billDate) : '—'}
                        </li>
                        <li>
                          Bill value: <b>{formatINR(d.billValue ?? d.amount)}</b> · Received:{' '}
                          <b>{formatINR(d.recd ?? d.paidAmount ?? 0)}</b> · Due:{' '}
                          <b className="text-red-700">{formatINR(d.due ?? d.outstandingAmount ?? 0)}</b>
                        </li>
                        {d.remark ? <li>Remark: {d.remark}</li> : null}
                      </ul>
                    ) : d.type === 'EXPIRY' ? (
                      <ul className="space-y-0.5">
                        <li>
                          {d.productName || '—'} · Qty {d.quantity ?? '—'}
                        </li>
                        <li>
                          Batch {d.batchNo || '—'} · Expiry {d.expiryDate ? formatDate(d.expiryDate) : '—'}
                        </li>
                      </ul>
                    ) : d.type === 'ORDER' || d.type === 'QUOTATION' ? (
                      <>
                        {(d.items || d.order?.items || []).slice(0, 3).map((it, i) => (
                          <p key={i} className="truncate">
                            {it.name} × {it.quantity}
                            {it.freeQty ? ` + ${it.freeQty} free` : ''}
                          </p>
                        ))}
                        {(d.items || d.order?.items || []).length > 3 ? (
                          <p className="text-slate-400">+{(d.items || d.order?.items || []).length - 3} more</p>
                        ) : null}
                        <p className="mt-0.5 font-bold text-slate-900">
                          Total: {formatINR(d.totals?.grandTotal ?? d.order?.subtotal ?? d.amount)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="line-clamp-2">{d.description || '—'}</p>
                        {d.type === 'HIGHLIGHT' && (d.highlightedBy || d.highlightedAt) ? (
                          <p className="mt-1 text-[11px] font-medium text-amber-700">
                            ★ {d.highlightedBy ? `Highlighted by ${d.highlightedBy}` : 'Highlighted'}
                            {d.highlightedAt ? ` · ${formatDate(d.highlightedAt)}` : ''}
                          </p>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td className="td">
                    <span className={`badge ${dealStatusBadgeClass(d.status)}`}>{dealStatusLabel(d.status)}</span>
                  </td>
                  <td className="td text-xs text-slate-600">
                    {d.dueDate ? formatDate(d.dueDate) : d.expiryDate ? formatDate(d.expiryDate) : d.validUntil ? formatDate(d.validUntil) : '—'}
                  </td>
                  <td className="td">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <button type="button" className="btn-secondary btn-sm h-8" onClick={() => setViewDeal(d)}>
                        <Eye className="h-3.5 w-3.5" /> View
                      </button>
                      {canPrint ? (
                        <button
                          type="button"
                          className="btn-secondary btn-sm h-8"
                          onClick={() => printDeal(d, me.businessName)}
                          data-staff-deal-print={d.id}
                        >
                          <Printer className="h-3.5 w-3.5" /> Print
                        </button>
                      ) : null}
                      {canCreate ? (
                        <button
                          type="button"
                          className="btn-secondary btn-sm h-8"
                          onClick={() => openEdit(d)}
                          data-staff-deal-edit={d.id}
                        >
                          <Pencil className="h-3.5 w-3.5" /> Update
                        </button>
                      ) : null}
                      {canDelete ? (
                        <button
                          type="button"
                          className="btn-ghost btn-sm h-8 px-2 text-slate-400 hover:text-red-600"
                          onClick={() => void removeDeal(d)}
                          disabled={busyId === d.id}
                          aria-label="Delete record"
                          data-staff-deal-delete={d.id}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          if (!saving) setCreateOpen(false);
        }}
        title={`New ${DEAL_TYPE_LABELS[type]}`}
        subtitle={
          type === 'ORDER'
            ? 'Enter items with qty, free qty, rate, discount % and GST. The order is created for the selected outlet.'
            : type === 'QUOTATION'
              ? 'Enter items with qty, free qty, rate, discount % and GST, then print the quotation.'
              : `Add a ${DEAL_TYPE_LABELS[type].toLowerCase()} record for one of your outlets.`
        }
        icon={<Plus className="h-4 w-4" />}
        size="2xl"
        testId="staff-deal-create-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setCreateOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn-primary h-10" onClick={() => void submitCreate()} disabled={saving} data-staff-deal-submit>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Save {DEAL_TYPE_LABELS[type]}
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
              <label className="label" htmlFor="staff-outlet">
                Outlet <span className="text-red-500">*</span>
              </label>
              <select
                id="staff-outlet"
                className="input !py-2"
                value={form.outletId || outlets[0]?.id || ''}
                onChange={(e) => setForm((f) => ({ ...f, outletId: e.target.value }))}
              >
                {outlets.length === 0 ? <option value="">No outlet assigned to you</option> : null}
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
              <label className="label" htmlFor="staff-status">
                Status
              </label>
              <select
                id="staff-status"
                className="input !py-2"
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              >
                {DEAL_STATUSES[type].map((s) => (
                  <option key={s} value={s}>
                    {dealStatusLabel(s)}
                  </option>
                ))}
              </select>
            </div>

            {lineTypes ? (
              <>
                {type === 'QUOTATION' ? (
                  <div>
                    <label className="label" htmlFor="staff-title">
                      Title (optional)
                    </label>
                    <input
                      id="staff-title"
                      className="input !py-2"
                      value={form.title}
                      onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder="Auto: Quotation QTN-..."
                    />
                  </div>
                ) : null}
                {type === 'ORDER' ? (
                  <div>
                    <label className="label" htmlFor="staff-due">
                      Due date (optional)
                    </label>
                    <input
                      id="staff-due"
                      type="date"
                      className="input !py-2"
                      value={form.dueDate}
                      onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                    />
                  </div>
                ) : (
                  <div>
                    <label className="label" htmlFor="staff-valid">
                      Valid until (optional)
                    </label>
                    <input
                      id="staff-valid"
                      type="date"
                      className="input !py-2"
                      value={form.validUntil}
                      onChange={(e) => setForm((f) => ({ ...f, validUntil: e.target.value }))}
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="staff-desc">
                    Note (optional)
                  </label>
                  <input
                    id="staff-desc"
                    className="input !py-2"
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    maxLength={500}
                  />
                </div>
              </>
            ) : null}

            {type === 'OUTSTANDING' ? (
              <>
                <div>
                  <label className="label" htmlFor="staff-bill-no">
                    Bill No <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="staff-bill-no"
                    className="input !py-2"
                    value={form.billNo}
                    onChange={(e) => setForm((f) => ({ ...f, billNo: e.target.value }))}
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-bill-date">
                    Bill Date
                  </label>
                  <input
                    id="staff-bill-date"
                    type="date"
                    className="input !py-2"
                    value={form.billDate}
                    onChange={(e) => setForm((f) => ({ ...f, billDate: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-bill-value">
                    Bill Value <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="staff-bill-value"
                    type="number"
                    min={0}
                    step="0.01"
                    className="input !py-2"
                    value={form.amount}
                    onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-recd">
                    Received
                  </label>
                  <input
                    id="staff-recd"
                    type="number"
                    min={0}
                    step="0.01"
                    className="input !py-2"
                    value={form.paidAmount}
                    onChange={(e) => setForm((f) => ({ ...f, paidAmount: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-due-amt">
                    Due (auto)
                  </label>
                  <input
                    id="staff-due-amt"
                    className="input !py-2 bg-slate-50"
                    readOnly
                    value={String(
                      Math.max(0, Math.round(((Number(form.amount) || 0) - (Number(form.paidAmount) || 0)) * 100) / 100)
                    )}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-remark">
                    Remark
                  </label>
                  <input
                    id="staff-remark"
                    className="input !py-2"
                    value={form.remark}
                    onChange={(e) => setForm((f) => ({ ...f, remark: e.target.value }))}
                    maxLength={500}
                  />
                </div>
              </>
            ) : null}

            {type === 'EXPIRY' ? (
              <>
                <div>
                  <label className="label" htmlFor="staff-product">
                    Product Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="staff-product"
                    className="input !py-2"
                    value={form.productName}
                    onChange={(e) => setForm((f) => ({ ...f, productName: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-qty">
                    Quantity <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="staff-qty"
                    type="number"
                    min={1}
                    step="1"
                    className="input !py-2"
                    value={form.quantity}
                    onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-batch">
                    Batch No
                  </label>
                  <input
                    id="staff-batch"
                    className="input !py-2"
                    value={form.batchNo}
                    onChange={(e) => setForm((f) => ({ ...f, batchNo: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-expiry">
                    Expiry Date
                  </label>
                  <input
                    id="staff-expiry"
                    type="date"
                    className="input !py-2"
                    value={form.expiryDate}
                    onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-exp-amount">
                    Amount (optional)
                  </label>
                  <input
                    id="staff-exp-amount"
                    type="number"
                    min={0}
                    step="0.01"
                    className="input !py-2"
                    value={form.amount}
                    onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-exp-desc">
                    Note (optional)
                  </label>
                  <input
                    id="staff-exp-desc"
                    className="input !py-2"
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  />
                </div>
              </>
            ) : null}

            {!lineTypes && type !== 'OUTSTANDING' && type !== 'EXPIRY' ? (
              <>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="staff-title-req">
                    {type === 'HIGHLIGHT' ? 'Highlight Point' : 'Title'} <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="staff-title-req"
                    className="input !py-2"
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    maxLength={160}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="staff-priority">
                    Priority
                  </label>
                  <select
                    id="staff-priority"
                    className="input !py-2"
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                  >
                    {DEAL_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {DEAL_PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="staff-due2">
                    Due date (optional)
                  </label>
                  <input
                    id="staff-due2"
                    type="date"
                    className="input !py-2"
                    value={form.dueDate}
                    onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="staff-desc2">
                    Description (optional)
                  </label>
                  <textarea
                    id="staff-desc2"
                    className="input min-h-[70px] !py-2"
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    maxLength={2000}
                  />
                </div>
              </>
            ) : null}
          </div>

          {lineTypes ? (
            <div className="rounded-xl border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Items</p>
                <button
                  type="button"
                  className="btn-secondary btn-sm h-8"
                  onClick={() => setLines((prev) => [...prev, emptyLine()])}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Item
                </button>
              </div>
              <div className="space-y-2 p-3">
                {lines.map((l, idx) => {
                  const c = computeLine(l);
                  return (
                    <div key={l.key} className="rounded-lg border border-slate-200 bg-white p-2.5" data-staff-line>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-8">
                        <div className="col-span-2 sm:col-span-2">
                          <label className="text-[10px] font-semibold uppercase text-slate-500">Item name</label>
                          <input
                            className="input !py-1.5 text-sm"
                            value={l.name}
                            onChange={(e) => patchLine(l.key, { name: e.target.value })}
                            placeholder="Item name"
                            aria-label={`Item ${idx + 1} name`}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-slate-500">Item code</label>
                          <input
                            className="input !py-1.5 text-sm"
                            value={l.itemCode}
                            onChange={(e) => patchLine(l.key, { itemCode: e.target.value })}
                            placeholder="Optional"
                            aria-label={`Item ${idx + 1} code`}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-slate-500">Qty</label>
                          <input
                            type="number"
                            min={1}
                            step="1"
                            className="input !py-1.5 text-sm"
                            value={l.quantity}
                            onChange={(e) => patchLine(l.key, { quantity: e.target.value })}
                            aria-label={`Item ${idx + 1} quantity`}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-slate-500">Free</label>
                          <input
                            type="number"
                            min={0}
                            step="1"
                            className="input !py-1.5 text-sm"
                            value={l.freeQty}
                            onChange={(e) => patchLine(l.key, { freeQty: e.target.value })}
                            placeholder="0"
                            aria-label={`Item ${idx + 1} free qty`}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-slate-500">Rate</label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="input !py-1.5 text-sm"
                            value={l.unitPrice}
                            onChange={(e) => patchLine(l.key, { unitPrice: e.target.value })}
                            placeholder="0.00"
                            aria-label={`Item ${idx + 1} rate`}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-slate-500">Disc %</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            className="input !py-1.5 text-sm"
                            value={l.discountPercent}
                            onChange={(e) => patchLine(l.key, { discountPercent: e.target.value })}
                            placeholder="0"
                            aria-label={`Item ${idx + 1} discount`}
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold uppercase text-slate-500">GST %</label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="input !py-1.5 text-sm"
                            value={l.gstRate}
                            onChange={(e) => patchLine(l.key, { gstRate: e.target.value })}
                            placeholder="0"
                            aria-label={`Item ${idx + 1} GST`}
                          />
                        </div>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          {c
                            ? `Taxable ${formatINR(c.taxable)} · GST ${formatINR(c.gstAmount)} · Line total ${formatINR(c.total)}`
                            : 'Enter quantity and rate to calculate'}
                        </span>
                        {lines.length > 1 ? (
                          <button
                            type="button"
                            className="text-slate-400 hover:text-red-600"
                            onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                            aria-label={`Remove item ${idx + 1}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-4 border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span>
                  Taxable: <b>{formatINR(totals.taxableTotal)}</b>
                </span>
                <span>
                  GST: <b>{formatINR(totals.gstTotal)}</b>
                </span>
                <span className="text-sm">
                  Grand Total: <b>{formatINR(totals.grandTotal)}</b>
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      {/* View modal */}
      <Modal
        open={!!viewDeal}
        onClose={() => setViewDeal(null)}
        title={viewDeal ? viewDeal.title || DEAL_TYPE_LABELS[viewDeal.type] : 'Record'}
        subtitle={viewDeal ? `${viewDeal.outlet?.name || ''} · ${formatDate(viewDeal.createdAt)}` : undefined}
        icon={<Eye className="h-4 w-4" />}
        size="xl"
        footer={
          viewDeal ? (
            <div className="flex items-center justify-end gap-2">
              <button type="button" className="btn-secondary h-10" onClick={() => setViewDeal(null)}>
                Close
              </button>
              {canPrint ? (
                <button type="button" className="btn-primary h-10" onClick={() => printDeal(viewDeal, me.businessName)}>
                  <Printer className="h-4 w-4" /> Print
                </button>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {viewDeal ? (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className={`badge ${dealStatusBadgeClass(viewDeal.status)}`}>{dealStatusLabel(viewDeal.status)}</span>
              {viewDeal.priority ? <span className="badge border-slate-200 bg-white text-slate-700">{DEAL_PRIORITY_LABELS[viewDeal.priority] || viewDeal.priority}</span> : null}
              {viewDeal.dueDate ? <span>Due: {formatDate(viewDeal.dueDate)}</span> : null}
              {viewDeal.validUntil ? <span>Valid until: {formatDate(viewDeal.validUntil)}</span> : null}
            </div>
            {viewDeal.type === 'OUTSTANDING' ? (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-5">
                <div>
                  <p className="text-slate-500">Bill No</p>
                  <p className="font-semibold text-slate-900">{viewDeal.billNo || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Bill Date</p>
                  <p className="font-semibold text-slate-900">{viewDeal.billDate ? formatDate(viewDeal.billDate) : '—'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Bill Value</p>
                  <p className="font-semibold text-slate-900">{formatINR(viewDeal.billValue ?? viewDeal.amount)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Received</p>
                  <p className="font-semibold text-slate-900">{formatINR(viewDeal.recd ?? viewDeal.paidAmount ?? 0)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Due</p>
                  <p className="font-semibold text-red-700">{formatINR(viewDeal.due ?? viewDeal.outstandingAmount ?? 0)}</p>
                </div>
                {viewDeal.remark ? <p className="col-span-full text-slate-600">Remark: {viewDeal.remark}</p> : null}
              </div>
            ) : null}
            {viewDeal.type === 'EXPIRY' ? (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-4">
                <div>
                  <p className="text-slate-500">Product</p>
                  <p className="font-semibold text-slate-900">{viewDeal.productName || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Batch</p>
                  <p className="font-semibold text-slate-900">{viewDeal.batchNo || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Expiry</p>
                  <p className="font-semibold text-slate-900">{viewDeal.expiryDate ? formatDate(viewDeal.expiryDate) : '—'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Quantity</p>
                  <p className="font-semibold text-slate-900">{viewDeal.quantity ?? '—'}</p>
                </div>
              </div>
            ) : null}
            {viewDeal.type === 'HIGHLIGHT' ? (
              <p className="text-xs font-medium text-amber-700">
                ★ {viewDeal.highlightedBy ? `Highlighted by ${viewDeal.highlightedBy}` : 'Highlighted'}
                {viewDeal.highlightedAt ? ` · ${formatDate(viewDeal.highlightedAt)}` : ''}
              </p>
            ) : null}
            {(viewDeal.items || viewDeal.order?.items || []).length ? (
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
                      <th className="th text-right">GST Amt</th>
                      <th className="th text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {(viewDeal.items || viewDeal.order?.items || []).map((it: any, i: number) => (
                      <tr key={it.id || i}>
                        <td className="td">
                          <p className="font-semibold text-slate-900">{it.name}</p>
                          {it.itemCode ? <p className="text-[11px] text-slate-500">{it.itemCode}</p> : null}
                        </td>
                        <td className="td text-right">{it.quantity}</td>
                        <td className="td text-right">{it.freeQty || 0}</td>
                        <td className="td text-right">{it.unitPrice !== null && it.unitPrice !== undefined ? formatINR(it.unitPrice) : '—'}</td>
                        <td className="td text-right">{it.discountPercent ?? 0}</td>
                        <td className="td text-right">{it.gstRate ?? 0}</td>
                        <td className="td text-right">{it.gstAmount !== null && it.gstAmount !== undefined ? formatINR(it.gstAmount) : '—'}</td>
                        <td className="td text-right font-bold">{it.lineTotal !== null && it.lineTotal !== undefined ? formatINR(it.lineTotal) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {viewDeal.description ? <p className="whitespace-pre-wrap text-slate-600">{viewDeal.description}</p> : null}
          </div>
        ) : null}
      </Modal>

      {/* Edit modal */}
      <Modal
        open={!!editDeal}
        onClose={() => {
          if (!editBusy) setEditDeal(null);
        }}
        title={editDeal ? `Update ${DEAL_TYPE_LABELS[editDeal.type]}` : 'Update'}
        subtitle={editDeal ? `${editDeal.outlet?.name || ''} · ${editDeal.title || ''}` : undefined}
        icon={<Pencil className="h-4 w-4" />}
        size="lg"
        testId="staff-deal-edit-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setEditDeal(null)} disabled={editBusy}>
              Cancel
            </button>
            <button type="button" className="btn-primary h-10" onClick={() => void submitEdit()} disabled={editBusy} data-staff-deal-edit-submit>
              {editBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Save Changes
            </button>
          </div>
        }
      >
        {editDeal ? (
          <div className="space-y-3">
            {editError ? (
              <div className="alert-error" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{editError}</span>
              </div>
            ) : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="staff-edit-status">
                  Status
                </label>
                <select
                  id="staff-edit-status"
                  className="input !py-2"
                  value={editForm.status}
                  onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
                >
                  {DEAL_STATUSES[editDeal.type].map((s) => (
                    <option key={s} value={s}>
                      {dealStatusLabel(s)}
                    </option>
                  ))}
                </select>
                {editDeal.type === 'ORDER' && editDeal.order?.allowedNextStatuses?.length ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Allowed next: {editDeal.order.allowedNextStatuses.map((s) => dealStatusLabel(s)).join(', ')}
                  </p>
                ) : null}
              </div>
              {editDeal.type === 'OUTSTANDING' ? (
                <>
                  <div>
                    <label className="label" htmlFor="staff-edit-recd">
                      Received amount
                    </label>
                    <input
                      id="staff-edit-recd"
                      type="number"
                      min={0}
                      step="0.01"
                      className="input !py-2"
                      value={editForm.paidAmount}
                      onChange={(e) => setEditForm((f) => ({ ...f, paidAmount: e.target.value }))}
                    />
                    <p className="mt-1 text-[11px] text-slate-500">Bill value: {formatINR(editDeal.billValue ?? editDeal.amount)}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label" htmlFor="staff-edit-remark">
                      Remark
                    </label>
                    <input
                      id="staff-edit-remark"
                      className="input !py-2"
                      value={editForm.remark}
                      onChange={(e) => setEditForm((f) => ({ ...f, remark: e.target.value }))}
                      maxLength={500}
                    />
                  </div>
                </>
              ) : null}
              <div className="sm:col-span-2">
                <label className="label" htmlFor="staff-edit-desc">
                  Note / remark
                </label>
                <textarea
                  id="staff-edit-desc"
                  className="input min-h-[70px] !py-2"
                  value={editForm.description}
                  onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                  maxLength={1000}
                />
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
