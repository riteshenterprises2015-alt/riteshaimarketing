'use client';

import { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';

export interface ProductPick {
  index: number;
  name: string;
  company: string;
  category: string;
  itemCode: string;
  barcode: string;
  mrp: string;
  price: string;
  gst: string;
  hsn: string;
}

export interface LineDraft {
  key: string;
  productIndex: string; // '' = custom item
  name: string;
  itemCode: string;
  company: string;
  category: string;
  mrp: string;
  quantity: string;
  freeQty: string;
  unitPrice: string;
  discountPercent: string;
  gstRate: string;
}

export function makeLineKey() {
  return `ln-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyLine(): LineDraft {
  return {
    key: makeLineKey(),
    productIndex: '',
    name: '',
    itemCode: '',
    company: '',
    category: '',
    mrp: '',
    quantity: '1',
    freeQty: '',
    unitPrice: '',
    discountPercent: '',
    gstRate: '',
  };
}

export function parseNum(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const m = String(value).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

export function computeLine(line: LineDraft) {
  const qty = Number(line.quantity);
  const price = Number(line.unitPrice);
  if (!Number.isFinite(qty) || qty <= 0 || line.unitPrice.trim() === '' || !Number.isFinite(price) || price < 0) return null;
  const gross = price * qty;
  const disc = Math.max(0, Math.min(100, Number(line.discountPercent) || 0));
  const gst = Math.max(0, Number(line.gstRate) || 0);
  const discountValue = (gross * disc) / 100;
  const taxable = gross - discountValue;
  const gstAmount = (taxable * gst) / 100;
  return {
    gross: round2(gross),
    discountValue: round2(discountValue),
    taxable: round2(taxable),
    gstAmount: round2(gstAmount),
    total: round2(taxable + gstAmount),
  };
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function computeTotals(lines: LineDraft[]) {
  let subtotal = 0;
  let discountTotal = 0;
  let taxableTotal = 0;
  let gstTotal = 0;
  let grandTotal = 0;
  for (const line of lines) {
    const c = computeLine(line);
    if (!c) continue;
    subtotal += c.gross;
    discountTotal += c.discountValue;
    taxableTotal += c.taxable;
    gstTotal += c.gstAmount;
    grandTotal += c.total;
  }
  return {
    subtotal: round2(subtotal),
    discountTotal: round2(discountTotal),
    taxableTotal: round2(taxableTotal),
    gstTotal: round2(gstTotal),
    grandTotal: round2(grandTotal),
  };
}

export function lineToPayload(line: LineDraft) {
  const base: Record<string, any> = { quantity: Number(line.quantity) };
  if (line.productIndex !== '') {
    base.productIndex = Number(line.productIndex);
    if (line.itemCode) base.itemCode = line.itemCode;
  } else {
    base.name = line.name.trim();
    if (line.itemCode) base.itemCode = line.itemCode.trim();
    if (line.company) base.company = line.company.trim();
  }
  if (line.unitPrice.trim() !== '') base.unitPrice = Number(line.unitPrice);
  if (line.freeQty.trim() !== '' && Number(line.freeQty) > 0) base.freeQty = Math.floor(Number(line.freeQty));
  if (line.discountPercent.trim() !== '') base.discountPercent = Number(line.discountPercent);
  if (line.gstRate.trim() !== '') base.gstRate = Number(line.gstRate);
  return base;
}

export async function loadProductPicks(): Promise<ProductPick[]> {
  const { api } = await import('@/lib/api');
  const res = await api.get<{ items: any[] }>('/api/settings/business-profile/products');
  const list = Array.isArray(res?.items) ? res.items : [];
  const picks: ProductPick[] = [];
  list.forEach((p, idx) => {
    if (!p || !String(p.name || '').trim()) return;
    picks.push({
      index: idx,
      name: String(p.name || ''),
      company: String(p.company || ''),
      category: String(p.category || ''),
      itemCode: String(p.itemCode || ''),
      barcode: String(p.barcode || ''),
      mrp: String(p.mrp || ''),
      price: String(p.price || ''),
      gst: String(p.gst || ''),
      hsn: String(p.hsn || ''),
    });
  });
  return picks;
}

export default function LineItemsEditor({
  products,
  lines,
  onChange,
  loading,
}: {
  products: ProductPick[];
  lines: LineDraft[];
  onChange: (next: LineDraft[]) => void;
  loading?: boolean;
}) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 12);
    return products
      .filter((p) =>
        [p.name, p.company, p.category, p.itemCode, p.barcode, p.mrp, p.hsn]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      )
      .slice(0, 25);
  }, [products, search]);

  const addProduct = (p: ProductPick) => {
    const price = parseNum(p.price);
    const gst = parseNum(p.gst);
    onChange([
      ...lines,
      {
        ...emptyLine(),
        productIndex: String(p.index),
        name: p.name,
        itemCode: p.itemCode,
        company: p.company,
        category: p.category,
        mrp: p.mrp,
        unitPrice: price !== null ? String(price) : '',
        gstRate: gst !== null ? String(gst) : '',
      },
    ]);
  };

  const update = (key: string, patch: Partial<LineDraft>) => {
    onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const totals = computeTotals(lines);

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <label className="label" htmlFor="line-product-search">
          Search Bulk Items (item name, company, category, MRP, item code, barcode)
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="line-product-search"
            className="input !py-2 !pl-9"
            placeholder="Type item name / company / category / MRP / code / barcode..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-line-product-search
          />
        </div>
        <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white">
          {loading ? (
            <p className="px-3 py-2 text-xs text-slate-500">Loading Product Master...</p>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-500">
              {products.length === 0
                ? 'No items in Product Master yet. Add a custom item below or import bulk items in Product Master.'
                : 'No product matched this search.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <li key={p.index}>
                  <button
                    type="button"
                    onClick={() => addProduct(p)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-indigo-50"
                    data-line-product-option={p.index}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-800">{p.name}</span>
                      <span className="block truncate text-[11px] text-slate-500">
                        {[p.company, p.category, p.itemCode, p.mrp ? `MRP ${p.mrp}` : ''].filter(Boolean).join(' · ') || '—'}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold text-indigo-700">
                      {p.price ? `₹${p.price}` : '—'}
                      {p.gst ? ` · GST ${p.gst}%` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-500">Click an item to add it to the list. Quantity and rate can be edited below.</p>
          <button type="button" className="btn-secondary btn-sm h-8" onClick={() => onChange([...lines, emptyLine()])} data-line-add-custom>
            <Plus className="h-3.5 w-3.5" /> Add Custom Item
          </button>
        </div>
      </div>

      {lines.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
          No items added yet. Search above and click a product, or add a custom item.
        </p>
      ) : (
        <div className="table-shell overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">Item</th>
                <th className="th w-16">Qty</th>
                <th className="th w-16">Free</th>
                <th className="th w-24">Rate</th>
                <th className="th w-16">Disc %</th>
                <th className="th w-16">GST %</th>
                <th className="th w-24 text-right">Taxable</th>
                <th className="th w-20 text-right">GST</th>
                <th className="th w-24 text-right">Total</th>
                <th className="th w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {lines.map((line, idx) => {
                const c = computeLine(line);
                return (
                  <tr key={line.key} className="align-top" data-line-row>
                    <td className="td min-w-[180px]">
                      {line.productIndex !== '' ? (
                        <>
                          <p className="font-semibold text-slate-900">{line.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {[line.company, line.category, line.itemCode, line.mrp ? `MRP ${line.mrp}` : ''].filter(Boolean).join(' · ')}
                          </p>
                        </>
                      ) : (
                        <>
                          <input
                            className="input !py-1.5 text-xs"
                            placeholder="Custom item name"
                            value={line.name}
                            onChange={(e) => update(line.key, { name: e.target.value })}
                            aria-label={`Custom item ${idx + 1} name`}
                          />
                          <input
                            className="input mt-1 !py-1 text-xs"
                            placeholder="Item code (optional)"
                            value={line.itemCode}
                            onChange={(e) => update(line.key, { itemCode: e.target.value })}
                            aria-label={`Custom item ${idx + 1} code`}
                          />
                        </>
                      )}
                    </td>
                    <td className="td">
                      <input
                        className="input !w-16 !px-2 !py-1 text-xs"
                        type="number"
                        min={1}
                        step={1}
                        value={line.quantity}
                        onChange={(e) => update(line.key, { quantity: e.target.value })}
                        aria-label={`Item ${idx + 1} quantity`}
                      />
                    </td>
                    <td className="td">
                      <input
                        className="input !w-16 !px-2 !py-1 text-xs"
                        type="number"
                        min={0}
                        step={1}
                        value={line.freeQty}
                        onChange={(e) => update(line.key, { freeQty: e.target.value })}
                        aria-label={`Item ${idx + 1} free quantity`}
                      />
                    </td>
                    <td className="td">
                      <input
                        className="input !w-24 !px-2 !py-1 text-xs"
                        inputMode="decimal"
                        value={line.unitPrice}
                        onChange={(e) => update(line.key, { unitPrice: e.target.value })}
                        aria-label={`Item ${idx + 1} rate`}
                      />
                    </td>
                    <td className="td">
                      <input
                        className="input !w-16 !px-2 !py-1 text-xs"
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={line.discountPercent}
                        onChange={(e) => update(line.key, { discountPercent: e.target.value })}
                        aria-label={`Item ${idx + 1} discount percent`}
                      />
                    </td>
                    <td className="td">
                      <input
                        className="input !w-16 !px-2 !py-1 text-xs"
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={line.gstRate}
                        onChange={(e) => update(line.key, { gstRate: e.target.value })}
                        aria-label={`Item ${idx + 1} GST percent`}
                      />
                    </td>
                    <td className="td text-right font-medium">{c ? `₹${c.taxable.toFixed(2)}` : '—'}</td>
                    <td className="td text-right">{c ? `₹${c.gstAmount.toFixed(2)}` : '—'}</td>
                    <td className="td text-right font-bold text-slate-900">{c ? `₹${c.total.toFixed(2)}` : '—'}</td>
                    <td className="td">
                      <button
                        type="button"
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        onClick={() => onChange(lines.filter((l) => l.key !== line.key))}
                        aria-label={`Remove item ${idx + 1}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs text-slate-300 sm:grid-cols-4">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Subtotal</p>
          <p className="text-sm font-bold text-white" data-lines-subtotal>₹{totals.subtotal.toFixed(2)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Discount</p>
          <p className="text-sm font-bold text-white" data-lines-discount>₹{totals.discountTotal.toFixed(2)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-slate-400">GST</p>
          <p className="text-sm font-bold text-white" data-lines-gst>₹{totals.gstTotal.toFixed(2)}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wide text-amber-300">Grand Total</p>
          <p className="text-base font-extrabold text-amber-300" data-lines-grand-total>₹{totals.grandTotal.toFixed(2)}</p>
        </div>
      </div>
    </div>
  );
}
