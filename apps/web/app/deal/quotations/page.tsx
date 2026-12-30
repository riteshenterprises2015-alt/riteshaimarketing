'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Layers,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Search,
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

interface QuoteDraft {
  outletId: string;
  title: string;
  validUntil: string;
  priority: string;
  assignedToId: string;
  description: string;
}

const EMPTY_QUOTE: QuoteDraft = { outletId: '', title: '', validUntil: '', priority: 'MEDIUM', assignedToId: '', description: '' };

function quoteNoOf(q: DealRow): string {
  return q.quoteNo || q.title || 'Quotation';
}

function printQuotation(q: DealRow, businessName: string) {
  const items = q.items || [];
  const totals = q.totals;
  const rowsHtml = items
    .map(
      (it, i) => `<tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(it.name)}<div class="muted">${escapeHtml([it.company, it.itemCode].filter(Boolean).join(' · '))}</div></td>
        <td class="r">${it.quantity}${it.freeQty ? ` + ${it.freeQty} free` : ''}</td>
        <td class="r">${it.unitPrice !== null && it.unitPrice !== undefined ? it.unitPrice.toFixed(2) : '-'}</td>
        <td class="r">${it.discountPercent ?? 0}%</td>
        <td class="r">${it.gstRate ?? 0}%</td>
        <td class="r">${it.gstAmount !== null && it.gstAmount !== undefined ? it.gstAmount.toFixed(2) : '-'}</td>
        <td class="r b">${it.lineTotal !== null && it.lineTotal !== undefined ? it.lineTotal.toFixed(2) : '-'}</td>
      </tr>`
    )
    .join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(quoteNoOf(q))}</title>
  <style>
    body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;margin:28px;}
    h1{font-size:20px;margin:0;} .muted{color:#64748b;font-size:11px;}
    .head{display:flex;justify-content:space-between;border-bottom:2px solid #4f46e5;padding-bottom:10px;margin-bottom:14px;}
    .meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;font-size:13px;margin-bottom:16px;}
    table{width:100%;border-collapse:collapse;font-size:12px;} th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top;}
    th{background:#eef2ff;} .r{text-align:right;} .b{font-weight:700;}
    .totals{margin-top:14px;margin-left:auto;width:280px;font-size:13px;}
    .totals div{display:flex;justify-content:space-between;padding:4px 0;} .grand{border-top:2px solid #0f172a;font-weight:800;font-size:15px;}
    .notes{margin-top:18px;font-size:12px;color:#334155;white-space:pre-wrap;}
    @media print{body{margin:12mm;}}
  </style></head><body>
    <div class="head"><div><h1>${escapeHtml(businessName || 'Quotation')}</h1><div class="muted">Price Quotation</div></div>
      <div style="text-align:right"><div style="font-weight:700">${escapeHtml(quoteNoOf(q))}</div><div class="muted">Date: ${escapeHtml(formatDate(q.createdAt))}</div><div class="muted">Status: ${escapeHtml(dealStatusLabel(q.status))}</div></div></div>
    <div class="meta">
      <div><strong>Customer:</strong> ${escapeHtml(q.outlet?.name || '-')}${q.outlet?.outletCode ? ` (${escapeHtml(q.outlet.outletCode)})` : ''}</div>
      <div><strong>Valid until:</strong> ${escapeHtml(q.validUntil ? formatDate(q.validUntil) : '-')}</div>
      <div><strong>Phone:</strong> ${escapeHtml(q.outlet?.phone || '-')}</div>
      <div><strong>City / Area:</strong> ${escapeHtml([q.outlet?.city, q.outlet?.area].filter(Boolean).join(', ') || '-')}</div>
    </div>
    <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Disc</th><th class="r">GST</th><th class="r">GST Amt</th><th class="r">Total</th></tr></thead>
    <tbody>${rowsHtml || '<tr><td colspan="8">No items</td></tr>'}</tbody></table>
    <div class="totals">
      <div><span>Subtotal (taxable)</span><span>${formatINR(totals?.subtotal ?? 0)}</span></div>
      <div><span>GST</span><span>${formatINR(totals?.gstTotal ?? 0)}</span></div>
      <div class="grand"><span>Grand Total</span><span>${formatINR(totals?.grandTotal ?? q.amount ?? 0)}</span></div>
    </div>
    ${q.description ? `<div class="notes"><strong>Notes:</strong> ${escapeHtml(q.description)}</div>` : ''}
    <script>window.onload = function(){ window.print(); };</script>
  </body></html>`;
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    window.alert('Please allow pop-ups to print the quotation.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function QuotationsPage() {
  const [products, setProducts] = useState<ProductPick[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [businessName, setBusinessName] = useState('');
  const [data, setData] = useState<DealListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [singleOpen, setSingleOpen] = useState(false);
  const [draft, setDraft] = useState<QuoteDraft>(EMPTY_QUOTE);
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkOutletIds, setBulkOutletIds] = useState<Set<string>>(new Set());
  const [bulkOutletSearch, setBulkOutletSearch] = useState('');
  const [bulkLines, setBulkLines] = useState<LineDraft[]>([emptyLine()]);
  const [bulkDraft, setBulkDraft] = useState<QuoteDraft>(EMPTY_QUOTE);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkResult, setBulkResult] = useState<{ message: string; errors?: string[] } | null>(null);

  const [viewQuote, setViewQuote] = useState<DealRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadQuotes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ type: 'QUOTATION', limit: '100', page: '1' });
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('q', search.trim());
      const res = await api.get<DealListResponse>(`/api/deals?${params.toString()}`);
      setData(res);
    } catch (e: any) {
      setError(e?.message || 'Could not load quotations.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadQuotes();
  }, [loadQuotes]);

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
      api.get<{ profile?: { businessName?: string } }>('/api/settings/business-profile').catch(() => ({ profile: undefined })),
    ])
      .then(([o, s, p]) => {
        if (cancelled) return;
        setOutlets(Array.isArray(o?.outlets) ? o.outlets : []);
        setStaff(Array.isArray(s?.staff) ? s.staff : []);
        setBusinessName(String(p?.profile?.businessName || ''));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const quotes = data?.deals || [];

  const openSingle = () => {
    setDraft(EMPTY_QUOTE);
    setLines([emptyLine()]);
    setFormError('');
    setSingleOpen(true);
  };

  const openBulk = () => {
    setBulkOutletIds(new Set());
    setBulkOutletSearch('');
    setBulkLines([emptyLine()]);
    setBulkDraft(EMPTY_QUOTE);
    setBulkError('');
    setBulkResult(null);
    setBulkOpen(true);
  };

  const validateLines = (list: LineDraft[]): string => {
    const valid = list.filter((l) => l.productIndex !== '' || l.name.trim());
    if (valid.length === 0) return 'Add at least one item.';
    for (const l of valid) {
      const qty = Number(l.quantity);
      if (!Number.isFinite(qty) || qty <= 0) return 'Quantity must be greater than 0 for every item.';
      if (l.productIndex === '' && l.unitPrice.trim() === '') return `Enter the rate for custom item "${l.name.trim()}".`;
    }
    return '';
  };

  const submitSingle = async () => {
    const outletId = draft.outletId || outlets[0]?.id || '';
    if (!outletId) {
      setFormError('Add an outlet in Outlet Master first.');
      return;
    }
    const lineError = validateLines(lines);
    if (lineError) {
      setFormError(lineError);
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const validLines = lines.filter((l) => l.productIndex !== '' || l.name.trim());
      const payload: Record<string, any> = {
        type: 'QUOTATION',
        outletId,
        items: validLines.map(lineToPayload),
        priority: draft.priority,
      };
      if (draft.title.trim()) payload.title = draft.title.trim();
      if (draft.validUntil) payload.validUntil = draft.validUntil;
      if (draft.description.trim()) payload.notes = draft.description.trim();
      if (draft.assignedToId) payload.assignedToId = draft.assignedToId;
      const res = await api.post<{ message: string; deal: DealRow }>('/api/deals', payload);
      setNotice(res.message || 'Quotation created.');
      setSingleOpen(false);
      await loadQuotes();
    } catch (e: any) {
      setFormError(e?.message || 'Could not create the quotation.');
    } finally {
      setSaving(false);
    }
  };

  const submitBulk = async () => {
    if (bulkOutletIds.size === 0) {
      setBulkError('Select at least one outlet.');
      return;
    }
    const lineError = validateLines(bulkLines);
    if (lineError) {
      setBulkError(lineError);
      return;
    }
    setBulkSaving(true);
    setBulkError('');
    setBulkResult(null);
    try {
      const validLines = bulkLines.filter((l) => l.productIndex !== '' || l.name.trim());
      const payload: Record<string, any> = {
        outletIds: Array.from(bulkOutletIds),
        items: validLines.map(lineToPayload),
        priority: bulkDraft.priority,
      };
      if (bulkDraft.title.trim()) payload.title = bulkDraft.title.trim();
      if (bulkDraft.validUntil) payload.validUntil = bulkDraft.validUntil;
      if (bulkDraft.description.trim()) payload.notes = bulkDraft.description.trim();
      const res = await api.post<{ message: string; created: number; failed: number; errors?: string[] }>(
        '/api/deals/quotations/bulk',
        payload
      );
      setBulkResult({ message: res.message, errors: res.errors || [] });
      setNotice(res.message || 'Bulk quotations created.');
      await loadQuotes();
    } catch (e: any) {
      setBulkError(e?.message || 'Could not create the bulk quotations.');
    } finally {
      setBulkSaving(false);
    }
  };

  const changeStatus = async (q: DealRow, next: string) => {
    setBusyId(q.id);
    setError('');
    setNotice('');
    try {
      const res = await api.patch<{ message: string }>(`/api/deals/${q.id}`, { status: next });
      setNotice(res.message || 'Quotation status updated.');
      await loadQuotes();
    } catch (e: any) {
      setError(e?.message || 'Could not change the quotation status.');
    } finally {
      setBusyId(null);
    }
  };

  const removeQuote = async (q: DealRow) => {
    if (!window.confirm(`Delete quotation ${quoteNoOf(q)}?`)) return;
    setBusyId(q.id);
    setError('');
    try {
      const res = await api.delete<{ message?: string }>(`/api/deals/${q.id}`);
      setNotice(res?.message || 'Quotation deleted.');
      await loadQuotes();
    } catch (e: any) {
      setError(e?.message || 'Could not delete the quotation.');
    } finally {
      setBusyId(null);
    }
  };

  const filteredOutlets = useMemo(() => {
    const q = bulkOutletSearch.trim().toLowerCase();
    if (!q) return outlets;
    return outlets.filter((o) =>
      [o.name, o.outletCode, o.city, o.area, o.route].filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
    );
  }, [outlets, bulkOutletSearch]);

  const statusTabs = useMemo(() => ['ALL', ...DEAL_STATUSES.QUOTATION], []);

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Deal · Quotation</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <FileText className="h-7 w-7 text-indigo-600" /> Quotations
            </h1>
            <p className="page-subtitle max-w-3xl">
              Create quotations with your bulk items, the same way as orders — item search, qty, free qty, rate,
              discount % and GST — and print them. Use Bulk Quotation to create the same quotation for many outlets at
              once.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={openBulk} className="btn-secondary h-10" data-quote-bulk-open>
              <Layers className="h-4 w-4" /> Bulk Quotation
            </button>
            <button type="button" onClick={() => void loadQuotes()} disabled={loading} className="btn-secondary h-10">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={openSingle} className="btn-primary h-10" data-quote-create-open>
              <Plus className="h-4 w-4" /> New Quotation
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
                {st === 'ALL' ? 'All Quotations' : dealStatusLabel(st)}
              </button>
            ))}
          </div>
          <input
            className="input h-9 min-w-[200px] flex-1 !py-1.5 text-sm"
            placeholder="Search quote no, outlet, title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search quotations"
          />
          <span className="text-xs text-slate-500">
            <span className="font-bold text-slate-800">{quotes.length}</span> quotations
          </span>
        </div>

        {loading && !data ? (
          <div className="card p-10 text-center text-sm text-slate-500">Loading quotations...</div>
        ) : quotes.length === 0 ? (
          <div className="card flex flex-col items-center justify-center p-10 text-center">
            <FileText className="mb-3 h-10 w-10 text-indigo-300" />
            <h2 className="font-display text-lg font-bold text-slate-900">No quotations yet</h2>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              Create a single quotation for one outlet, or use Bulk Quotation to give the same price quote to many
              outlets. Every quotation can be printed.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={openSingle} className="btn-primary h-10">
                <Plus className="h-4 w-4" /> New Quotation
              </button>
              <button type="button" onClick={openBulk} className="btn-secondary h-10">
                <Layers className="h-4 w-4" /> Bulk Quotation
              </button>
            </div>
          </div>
        ) : (
          <div className="table-shell overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Quote No</th>
                  <th className="th">Outlet</th>
                  <th className="th">Items</th>
                  <th className="th text-right">Grand Total</th>
                  <th className="th">Status</th>
                  <th className="th">Valid Until</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {quotes.map((q) => (
                  <tr key={q.id} className="align-top hover:bg-slate-50/60" data-quote-row={q.id}>
                    <td className="td">
                      <p className="font-semibold text-slate-900">{quoteNoOf(q)}</p>
                      <p className="text-[11px] text-slate-500">{formatDate(q.createdAt)}</p>
                    </td>
                    <td className="td">
                      <p className="font-medium text-slate-800">{q.outlet?.name || '—'}</p>
                      <p className="text-[11px] text-slate-500">{q.outlet?.outletCode || ''}</p>
                    </td>
                    <td className="td max-w-[240px]">
                      {q.items?.length ? (
                        <ul className="space-y-0.5 text-xs text-slate-600">
                          {q.items.slice(0, 3).map((it) => (
                            <li key={it.id} className="truncate">
                              {it.name} × {it.quantity}
                              {it.freeQty ? ` + ${it.freeQty} free` : ''}
                            </li>
                          ))}
                          {q.items.length > 3 ? <li className="text-slate-400">+{q.items.length - 3} more</li> : null}
                        </ul>
                      ) : (
                        <span className="text-xs text-slate-400">No items</span>
                      )}
                    </td>
                    <td className="td text-right font-bold text-slate-900">{formatINR(q.totals?.grandTotal ?? q.amount)}</td>
                    <td className="td">
                      <span className={`badge ${dealStatusBadgeClass(q.status)}`}>{dealStatusLabel(q.status)}</span>
                      <select
                        className="input mt-1.5 !py-1 text-xs"
                        value=""
                        disabled={busyId === q.id}
                        onChange={(e) => {
                          if (e.target.value) void changeStatus(q, e.target.value);
                        }}
                        aria-label={`Change status for ${quoteNoOf(q)}`}
                      >
                        <option value="">Change status...</option>
                        {DEAL_STATUSES.QUOTATION.filter((s) => s !== q.status).map((s) => (
                          <option key={s} value={s}>
                            {dealStatusLabel(s)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="td text-xs text-slate-600">{q.validUntil ? formatDate(q.validUntil) : '—'}</td>
                    <td className="td">
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" className="btn-secondary btn-sm h-8" onClick={() => setViewQuote(q)}>
                          <Eye className="h-3.5 w-3.5" /> View
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm h-8"
                          onClick={() => printQuotation(q, businessName)}
                          data-quote-print={q.id}
                        >
                          <Printer className="h-3.5 w-3.5" /> Print
                        </button>
                        <button
                          type="button"
                          className="btn-ghost btn-sm h-8 px-2 text-slate-400 hover:text-red-600"
                          onClick={() => void removeQuote(q)}
                          disabled={busyId === q.id}
                          aria-label={`Delete ${quoteNoOf(q)}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Single quotation modal */}
      <Modal
        open={singleOpen}
        onClose={() => {
          if (!saving) setSingleOpen(false);
        }}
        title="New Quotation"
        subtitle="Pick an outlet and add bulk items with qty, free qty, rate, discount % and GST. Use Bulk Quotation to send the same quote to many outlets."
        icon={<FileText className="h-4 w-4" />}
        size="2xl"
        testId="quote-create-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setSingleOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn-primary h-10" onClick={() => void submitSingle()} disabled={saving} data-quote-submit>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Create Quotation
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
              <label className="label" htmlFor="quote-outlet">
                Outlet
              </label>
              <select
                id="quote-outlet"
                className="input !py-2"
                value={draft.outletId || outlets[0]?.id || ''}
                onChange={(e) => setDraft((d) => ({ ...d, outletId: e.target.value }))}
              >
                {outlets.length === 0 ? <option value="">No outlets in Outlet Master</option> : null}
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.outletCode ? ` (${o.outletCode})` : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">For multiple outlets use Bulk Quotation.</p>
            </div>
            <div>
              <label className="label" htmlFor="quote-valid">
                Valid until (optional)
              </label>
              <input
                id="quote-valid"
                type="date"
                className="input !py-2"
                value={draft.validUntil}
                onChange={(e) => setDraft((d) => ({ ...d, validUntil: e.target.value }))}
              />
            </div>
            <div>
              <label className="label" htmlFor="quote-title">
                Title (optional)
              </label>
              <input
                id="quote-title"
                className="input !py-2"
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="Auto: Quotation QTN-..."
                maxLength={160}
              />
            </div>
            <div>
              <label className="label" htmlFor="quote-priority">
                Priority
              </label>
              <select
                id="quote-priority"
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
            <div className="sm:col-span-2">
              <label className="label" htmlFor="quote-notes">
                Notes (optional)
              </label>
              <input
                id="quote-notes"
                className="input !py-2"
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                maxLength={500}
                placeholder="Terms, delivery time, payment note"
              />
            </div>
          </div>
          <LineItemsEditor products={products} lines={lines} onChange={setLines} loading={productsLoading} />
        </div>
      </Modal>

      {/* Bulk quotation modal */}
      <Modal
        open={bulkOpen}
        onClose={() => {
          if (!bulkSaving) setBulkOpen(false);
        }}
        title="Bulk Quotation"
        subtitle="Select outlets (up to 100) and share the same item list quotation with all of them."
        icon={<Layers className="h-4 w-4" />}
        size="2xl"
        testId="quote-bulk-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setBulkOpen(false)} disabled={bulkSaving}>
              Close
            </button>
            <button type="button" className="btn-primary h-10" onClick={() => void submitBulk()} disabled={bulkSaving} data-quote-bulk-submit>
              {bulkSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
              Create for {bulkOutletIds.size} Outlet{bulkOutletIds.size === 1 ? '' : 's'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {bulkError ? (
            <div className="alert-error" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{bulkError}</span>
            </div>
          ) : null}
          {bulkResult ? (
            <div className="alert-success" role="status">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {bulkResult.message}
                {bulkResult.errors?.length ? ` Issues: ${bulkResult.errors.slice(0, 3).join(' | ')}` : ''}
              </span>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Select Outlets ({bulkOutletIds.size} selected)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost h-8 text-xs"
                  onClick={() => setBulkOutletIds(new Set(filteredOutlets.slice(0, 100).map((o) => o.id)))}
                >
                  Select all showing
                </button>
                <button type="button" className="btn-ghost h-8 text-xs" onClick={() => setBulkOutletIds(new Set())}>
                  Clear
                </button>
              </div>
            </div>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input !py-2 !pl-9 text-sm"
                placeholder="Search outlets by name, code, city, area, route..."
                value={bulkOutletSearch}
                onChange={(e) => setBulkOutletSearch(e.target.value)}
                aria-label="Search outlets for bulk quotation"
              />
            </div>
            <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white">
              {filteredOutlets.length === 0 ? (
                <p className="px-3 py-2 text-xs text-slate-500">
                  {outlets.length === 0 ? 'No outlets in Outlet Master yet.' : 'No outlet matched this search.'}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {filteredOutlets.map((o) => (
                    <li key={o.id}>
                      <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs hover:bg-indigo-50/60">
                        <input
                          type="checkbox"
                          checked={bulkOutletIds.has(o.id)}
                          onChange={() =>
                            setBulkOutletIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(o.id)) next.delete(o.id);
                              else next.add(o.id);
                              return next;
                            })
                          }
                        />
                        <span className="font-semibold text-slate-800">{o.name}</span>
                        <span className="text-slate-500">
                          {[o.outletCode, o.city, o.area, o.route].filter(Boolean).join(' · ')}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="bulk-quote-valid">
                Valid until (optional)
              </label>
              <input
                id="bulk-quote-valid"
                type="date"
                className="input !py-2"
                value={bulkDraft.validUntil}
                onChange={(e) => setBulkDraft((d) => ({ ...d, validUntil: e.target.value }))}
              />
            </div>
            <div>
              <label className="label" htmlFor="bulk-quote-title">
                Title (optional)
              </label>
              <input
                id="bulk-quote-title"
                className="input !py-2"
                value={bulkDraft.title}
                onChange={(e) => setBulkDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="Auto: Quotation QTN-..."
                maxLength={160}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="bulk-quote-notes">
                Notes (optional)
              </label>
              <input
                id="bulk-quote-notes"
                className="input !py-2"
                value={bulkDraft.description}
                onChange={(e) => setBulkDraft((d) => ({ ...d, description: e.target.value }))}
                maxLength={500}
              />
            </div>
          </div>
          <LineItemsEditor products={products} lines={bulkLines} onChange={setBulkLines} loading={productsLoading} />
        </div>
      </Modal>

      {/* View quotation modal */}
      <Modal
        open={!!viewQuote}
        onClose={() => setViewQuote(null)}
        title={viewQuote ? quoteNoOf(viewQuote) : 'Quotation'}
        subtitle={viewQuote ? `${viewQuote.outlet?.name || ''} · ${formatDate(viewQuote.createdAt)}` : undefined}
        icon={<FileText className="h-4 w-4" />}
        size="xl"
        footer={
          viewQuote ? (
            <div className="flex items-center justify-end gap-2">
              <button type="button" className="btn-secondary h-10" onClick={() => setViewQuote(null)}>
                Close
              </button>
              <button type="button" className="btn-primary h-10" onClick={() => printQuotation(viewQuote, businessName)}>
                <Printer className="h-4 w-4" /> Print
              </button>
            </div>
          ) : undefined
        }
      >
        {viewQuote ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className={`badge ${dealStatusBadgeClass(viewQuote.status)}`}>{dealStatusLabel(viewQuote.status)}</span>
              {viewQuote.validUntil ? <span>Valid until: {formatDate(viewQuote.validUntil)}</span> : null}
              {viewQuote.assignedTo?.name ? <span>Assigned to: {viewQuote.assignedTo.name}</span> : null}
            </div>
            {viewQuote.description ? <p className="text-sm text-slate-600">{viewQuote.description}</p> : null}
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
                  {(viewQuote.items || []).map((it) => (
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
            <div className="ml-auto max-w-xs space-y-1 text-sm text-slate-700">
              <div className="flex justify-between">
                <span>Taxable subtotal</span>
                <span>{formatINR(viewQuote.totals?.subtotal ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>GST</span>
                <span>{formatINR(viewQuote.totals?.gstTotal ?? 0)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-1 text-base font-extrabold text-slate-900">
                <span>Grand Total</span>
                <span>{formatINR(viewQuote.totals?.grandTotal ?? viewQuote.amount)}</span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
