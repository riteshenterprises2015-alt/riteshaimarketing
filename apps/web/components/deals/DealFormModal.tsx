'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarX2,
  ClipboardList,
  IndianRupee,
  Loader2,
  Plus,
  ShoppingBag,
  Star,
  Trash2,
} from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { api } from '@/lib/api';
import {
  DEAL_PRIORITIES,
  DEAL_PRIORITY_LABELS,
  DEAL_TYPE_LABELS,
  DEAL_TYPE_DESCRIPTIONS,
  type ComplaintMasterRow,
  type DealOrderItem,
  type DealRow,
  type DealType,
  type OutletOption,
  type StaffRow,
  type TaskMasterRow,
  dealStatusLabel,
  outstandingBalance,
  statusOptionsFor,
  toDateInput,
} from '@/lib/deals';

interface ProductOption {
  /** Original position in Product Master (profile.items) — the API's productIndex. */
  index: number;
  name: string;
  company: string;
  category: string;
  mrp: string;
  gst: string;
  price: string;
}

interface OrderDraftItem {
  key: string;
  productIndex: string; // '' = custom item
  name: string;
  quantity: string;
  freeQty: string;
  unitPrice: string;
  discountPercent: string;
  gstRate: string;
}

interface FormState {
  outletId: string;
  title: string;
  description: string;
  priority: string;
  assignedToId: string;
  dueDate: string;
  status: string;
  amount: string;
  paidAmount: string;
  quantity: string;
  productName: string;
  batchNo: string;
  expiryDate: string;
  remark: string;
  billNo: string;
  billDate: string;
  highlightedBy: string;
  highlightColor: string;
}

const EMPTY_FORM: FormState = {
  outletId: '',
  title: '',
  description: '',
  priority: 'MEDIUM',
  assignedToId: '',
  dueDate: '',
  status: '',
  amount: '',
  paidAmount: '',
  quantity: '',
  productName: '',
  batchNo: '',
  expiryDate: '',
  remark: '',
  billNo: '',
  billDate: '',
  highlightedBy: '',
  highlightColor: '',
};

function makeItemKey() {
  return `it-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function orderItemToDraft(item: DealOrderItem, index: number): OrderDraftItem {
  const hasCatalogIndex = typeof item.productIndex === 'number' && item.productIndex >= 0;
  return {
    key: makeItemKey(),
    productIndex: hasCatalogIndex ? String(item.productIndex) : '',
    name: item.name || '',
    quantity: String(item.quantity ?? 1),
    freeQty: item.freeQty ? String(item.freeQty) : '',
    unitPrice: item.unitPrice !== null && item.unitPrice !== undefined ? String(item.unitPrice) : '',
    discountPercent: item.discountPercent !== null && item.discountPercent !== undefined ? String(item.discountPercent) : '',
    gstRate: item.gstRate !== null && item.gstRate !== undefined ? String(item.gstRate) : '',
  };
}

function formFromDeal(deal: DealRow): FormState {
  return {
    outletId: deal.outletId,
    title: deal.title || '',
    description: deal.description || '',
    priority: deal.priority || 'MEDIUM',
    assignedToId: deal.assignedToId || '',
    dueDate: toDateInput(deal.dueDate),
    status: deal.status || '',
    amount: deal.amount !== null && deal.amount !== undefined ? String(deal.amount) : '',
    paidAmount: deal.paidAmount !== null && deal.paidAmount !== undefined ? String(deal.paidAmount) : '',
    quantity: deal.quantity !== null && deal.quantity !== undefined ? String(deal.quantity) : '',
    productName: deal.productName || '',
    batchNo: deal.batchNo || '',
    expiryDate: toDateInput(deal.expiryDate),
    remark: deal.remark || '',
    billNo: deal.billNo || '',
    billDate: toDateInput(deal.billDate),
    highlightedBy: deal.highlightedBy || '',
    highlightColor: deal.outlet?.color || '',
  };
}

const TYPE_ICON: Record<string, any> = {
  ORDER: ShoppingBag,
  COMPLAINT: AlertCircle,
  TASK: ClipboardList,
  OUTSTANDING: IndianRupee,
  EXPIRY: CalendarX2,
  HIGHLIGHT: Star,
};

const inputCls = 'input !py-2';
const selectCls = 'input !py-2';

/**
 * Create or edit one Deal record (for a fixed outlet from Outlet Master, or
 * with an outlet picker from the Deal pages). ORDER creation places a real
 * order and links the deal to it; ORDER edits only follow order status rules.
 */
export default function DealFormModal({
  open,
  mode,
  type,
  deal,
  fixedOutletId,
  fixedOutletName,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  type: DealType;
  deal?: DealRow | null;
  fixedOutletId?: string;
  fixedOutletName?: string;
  onClose: () => void;
  onSaved: (deal: DealRow, message: string, mode: 'create' | 'edit') => void;
}) {
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM });
  const [items, setItems] = useState<OrderDraftItem[]>([]);
  const [outlets, setOutlets] = useState<OutletOption[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [complaintMasters, setComplaintMasters] = useState<ComplaintMasterRow[]>([]);
  const [taskMasters, setTaskMasters] = useState<TaskMasterRow[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [refLoading, setRefLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const typeLabel = DEAL_TYPE_LABELS[type];
  const isEdit = mode === 'edit' && !!deal;
  const isOrder = type === 'ORDER';
  const Icon = TYPE_ICON[type] || ClipboardList;

  // Reset the form whenever the modal opens (or switches target).
  useEffect(() => {
    if (!open) return;
    setError('');
    setSaving(false);
    if (mode === 'edit' && deal) {
      setForm(formFromDeal(deal));
      const draftItems = isOrder && deal.order && deal.order.items.length
        ? deal.order.items.map(orderItemToDraft)
        : [];
      setItems(draftItems);
    } else {
      setForm({
        ...EMPTY_FORM,
        outletId: fixedOutletId || '',
        status: '',
        priority: 'MEDIUM',
      });
      setItems(type === 'ORDER' ? [{ key: makeItemKey(), productIndex: '', name: '', quantity: '1', freeQty: '', unitPrice: '', discountPercent: '', gstRate: '' }] : []);
    }
  }, [open, mode, type, deal, fixedOutletId, isOrder]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRefLoading(true);
    const load = async () => {
      const needOutlets = mode === 'create' && !fixedOutletId;
      const needProducts = type === 'ORDER' && mode === 'create';
      const [staffRes, outletRes, complaintRes, taskRes, productRes] = await Promise.allSettled([
        api.get<{ staff: StaffRow[] }>('/api/staff?activeOnly=true'),
        needOutlets ? api.get<{ outlets: OutletOption[] }>('/api/outlets/options') : Promise.resolve({ outlets: [] }),
        type === 'COMPLAINT'
          ? api.get<{ complaintMasters: ComplaintMasterRow[] }>('/api/complaint-masters?activeOnly=true')
          : Promise.resolve({ complaintMasters: [] }),
        type === 'TASK'
          ? api.get<{ taskMasters: TaskMasterRow[] }>('/api/task-masters?activeOnly=true')
          : Promise.resolve({ taskMasters: [] }),
        needProducts
          ? api.get<{ items: any[] }>('/api/settings/business-profile/products')
          : Promise.resolve({ items: [] }),
      ]);
      if (cancelled) return;
      if (staffRes.status === 'fulfilled') setStaff(staffRes.value?.staff || []);
      if (outletRes.status === 'fulfilled') setOutlets(outletRes.value?.outlets || []);
      if (complaintRes.status === 'fulfilled') setComplaintMasters(complaintRes.value?.complaintMasters || []);
      if (taskRes.status === 'fulfilled') setTaskMasters(taskRes.value?.taskMasters || []);
      if (productRes.status === 'fulfilled') {
        const list = Array.isArray(productRes.value?.items) ? productRes.value.items : [];
        setProducts(
          list
            .map((p: any, idx: number) => ({
              index: idx,
              name: String(p?.name || ''),
              company: String(p?.company || ''),
              category: String(p?.category || ''),
              mrp: String(p?.mrp || ''),
              gst: String(p?.gst || ''),
              price: String(p?.price || ''),
            }))
            .filter((p: ProductOption) => !!p.name)
        );
      }
      setRefLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [open, mode, type, fixedOutletId]);

  const set = (patch: Partial<FormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const lineCalc = (item: OrderDraftItem) => {
    const qty = Number(item.quantity);
    let price: number | null = null;
    if (item.productIndex !== '') {
      const product = products.find((p) => p.index === Number(item.productIndex));
      const match = product ? String(product.price).replace(/,/g, '').match(/\d+(?:\.\d+)?/) : null;
      if (match) price = Number(match[0]);
    }
    if (item.unitPrice.trim() !== '' && Number.isFinite(Number(item.unitPrice))) price = Number(item.unitPrice);
    if (price === null || !Number.isFinite(price) || !Number.isFinite(qty) || qty <= 0) return null;
    const gross = price * qty;
    const disc = Math.max(0, Math.min(100, Number(item.discountPercent) || 0));
    const gst = Math.max(0, Number(item.gstRate) || 0);
    const taxable = gross - (gross * disc) / 100;
    const gstAmt = (taxable * gst) / 100;
    return { gross, taxable, gstAmt, total: taxable + gstAmt };
  };

  const orderSubtotal = useMemo(() => {
    if (!isOrder) return null;
    let total = 0;
    let priced = 0;
    for (const item of items) {
      const calc = lineCalc(item);
      if (calc) {
        total += calc.total;
        priced += 1;
      }
    }
    return priced > 0 ? Math.round(total * 100) / 100 : null;
  }, [isOrder, items, products]);

  const applyComplaintMaster = (id: string) => {
    const master = complaintMasters.find((c) => c.id === id);
    if (!master) {
      setForm((prev) => ({ ...prev, title: '' }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      title: master.name,
      priority: master.defaultPriority || prev.priority || 'MEDIUM',
      description: prev.description || master.description || '',
    }));
  };

  const applyTaskMaster = (id: string) => {
    const master = taskMasters.find((t) => t.id === id) as (TaskMasterRow & { defaultStaffId?: string | null }) | undefined;
    if (!master) {
      setForm((prev) => ({ ...prev, title: '' }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      title: master.title,
      priority: master.defaultPriority || prev.priority || 'MEDIUM',
      description: prev.description || master.description || '',
      assignedToId: master.defaultStaffId || prev.assignedToId,
    }));
  };

  const updateItem = (key: string, patch: Partial<OrderDraftItem>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const saveOutletColor = async (outletId: string) => {
    if (!outletId) return;
    try {
      await api.patch(`/api/outlets/${outletId}`, { color: form.highlightColor || null });
    } catch {
      /* colour is a convenience; the highlight itself is already saved */
    }
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    const outletId = fixedOutletId || form.outletId;
    if (!isEdit && !outletId) {
      setError('Select an outlet for this deal.');
      return;
    }
    if (!isEdit && isOrder) {
      if (items.length === 0) {
        setError('Add at least one product or item to the order.');
        return;
      }
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const qty = Number(it.quantity);
        if (!Number.isInteger(qty) || qty < 1) {
          setError(`Item ${i + 1}: quantity must be a whole number of at least 1.`);
          return;
        }
        if (it.productIndex === '' && !it.name.trim()) {
          setError(`Item ${i + 1}: enter a product name or choose a product from Product Master.`);
          return;
        }
      }
    }
    if (!isOrder && (type === 'COMPLAINT' || type === 'TASK' || type === 'HIGHLIGHT' || type === 'LEAD')) {
      if (!form.title.trim()) {
        setError(
          type === 'HIGHLIGHT'
            ? 'Write the highlight point.'
            : type === 'COMPLAINT'
              ? 'Enter the complaint title or choose a complaint type.'
              : type === 'TASK'
                ? 'Enter the task title or choose a task from Task Master.'
                : 'Enter a title for this lead.'
        );
        return;
      }
    }
    if (type === 'OUTSTANDING') {
      const amountNum = Number(form.amount);
      const paidNum = form.paidAmount.trim() === '' ? 0 : Number(form.paidAmount);
      if (form.amount.trim() === '' || !Number.isFinite(amountNum) || amountNum <= 0) {
        setError('Bill value must be greater than 0.');
        return;
      }
      if (!Number.isFinite(paidNum) || paidNum < 0) {
        setError('Received amount must be a non-negative number.');
        return;
      }
      if (paidNum > amountNum) {
        setError('Received amount cannot be more than the bill value.');
        return;
      }
    }
    if (type === 'EXPIRY') {
      if (!form.productName.trim()) {
        setError('Enter the product or SKU affected by expiry.');
        return;
      }
      const qtyNum = Number(form.quantity);
      if (form.quantity.trim() === '' || !Number.isInteger(qtyNum) || qtyNum < 1) {
        setError('Quantity is required for an expiry entry and must be a whole number of at least 1.');
        return;
      }
    }

    setSaving(true);
    try {
      let payload: Record<string, any>;
      if (isOrder && isEdit && deal) {
        payload = {};
        if (form.status && form.status !== deal.status) payload.status = form.status;
        if (form.remark.trim()) payload.remark = form.remark.trim();
        if (Object.keys(payload).length === 0) {
          setError('Choose a new status or add a remark to update this order.');
          setSaving(false);
          return;
        }
        const res = await api.patch<{ deal: DealRow; message: string }>(`/api/deals/${deal.id}`, payload);
        onSaved(res.deal, res.message || 'Deal updated.', 'edit');
        return;
      }

      if (isEdit && deal) {
        payload = {
          description: form.description.trim(),
          priority: form.priority,
          assignedToId: form.assignedToId || null,
          dueDate: form.dueDate || null,
        };
        if (form.title.trim()) payload.title = form.title.trim();
        if (type === 'OUTSTANDING') {
          payload.amount = form.amount;
          payload.paidAmount = form.paidAmount || '0';
          payload.billNo = form.billNo.trim();
          payload.billDate = form.billDate || null;
          payload.remark = form.remark.trim();
        } else {
          if (form.status && form.status !== deal.status) payload.status = form.status;
          if (form.amount !== '') payload.amount = form.amount;
          if (form.paidAmount !== '') payload.paidAmount = form.paidAmount;
          if (form.quantity !== '') payload.quantity = form.quantity;
          if (type === 'EXPIRY') {
            payload.productName = form.productName.trim();
            payload.batchNo = form.batchNo.trim();
            payload.expiryDate = form.expiryDate || null;
          }
          if (type === 'HIGHLIGHT') payload.highlightedBy = form.highlightedBy.trim();
        }
        const res = await api.patch<{ deal: DealRow; message: string }>(`/api/deals/${deal.id}`, payload);
        if (type === 'HIGHLIGHT') await saveOutletColor(deal.outletId);
        onSaved(res.deal, res.message || `${typeLabel} updated.`, 'edit');
        return;
      }

      // Create
      payload = {
        type,
        outletId,
        description: form.description.trim() || undefined,
        priority: form.priority,
        assignedToId: form.assignedToId || undefined,
        dueDate: form.dueDate || undefined,
      };
      if (isOrder) {
        payload.items = items.map((it) => {
          const qty = Number(it.quantity);
          const base: Record<string, any> = { quantity: qty };
          if (it.productIndex !== '') base.productIndex = Number(it.productIndex);
          else base.name = it.name.trim();
          if (it.unitPrice.trim() !== '') base.unitPrice = it.unitPrice.trim();
          if (it.freeQty.trim() !== '' && Number(it.freeQty) > 0) base.freeQty = Number(it.freeQty);
          if (it.discountPercent.trim() !== '' && Number(it.discountPercent) > 0) base.discountPercent = Number(it.discountPercent);
          if (it.gstRate.trim() !== '') base.gstRate = Number(it.gstRate);
          return base;
        });
      } else {
        if (form.title.trim()) payload.title = form.title.trim();
        if (form.amount !== '') payload.amount = form.amount;
        if (form.paidAmount !== '' && type === 'OUTSTANDING') payload.paidAmount = form.paidAmount;
        if (form.quantity !== '' && type === 'EXPIRY') payload.quantity = form.quantity;
        if (type === 'EXPIRY') {
          payload.productName = form.productName.trim();
          payload.batchNo = form.batchNo.trim();
          payload.expiryDate = form.expiryDate || undefined;
        }
        if (type === 'OUTSTANDING') {
          payload.billNo = form.billNo.trim() || undefined;
          payload.billDate = form.billDate || undefined;
          payload.remark = form.remark.trim() || undefined;
        }
        if (type === 'HIGHLIGHT') {
          payload.highlightedBy = form.highlightedBy.trim() || undefined;
        }
      }
      const res = await api.post<{ deal: DealRow; message: string }>('/api/deals', payload);
      if (type === 'HIGHLIGHT') await saveOutletColor(outletId);
      onSaved(res.deal, res.message || `${typeLabel} added.`, 'create');
    } catch (err: any) {
      setError(err?.message || `Could not save this ${typeLabel.toLowerCase()}.`);
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const titleText = isEdit ? `Edit ${typeLabel}` : `Add ${typeLabel}`;
  const subtitle = fixedOutletName
    ? `Outlet: ${fixedOutletName}`
    : isEdit && deal?.outlet
      ? `Outlet: ${deal.outlet.name}`
      : isOrder
        ? 'Place an order for an outlet. It creates a real order in Orders.'
        : DEAL_TYPE_DESCRIPTIONS[type] || '';

  const activeComplaintId =
    complaintMasters.find((c) => c.name.toLowerCase() === form.title.trim().toLowerCase())?.id || '';
  const activeTaskId = taskMasters.find((t) => t.title.toLowerCase() === form.title.trim().toLowerCase())?.id || '';
  const hideTitleForPicker = !isEdit && ((type === 'COMPLAINT' && !!activeComplaintId) || (type === 'TASK' && !!activeTaskId));

  const balance =
    type === 'OUTSTANDING' ? outstandingBalance(Number(form.amount) || 0, Number(form.paidAmount) || 0) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titleText}
      subtitle={subtitle}
      icon={<Icon className="h-4 w-4" />}
      size={isOrder ? 'lg' : 'md'}
      testId="deal-form-modal"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary h-10" disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="deal-form" className="btn-primary h-10" disabled={saving || refLoading} data-deal-submit>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {saving
              ? 'Saving...'
              : isEdit
                ? 'Save Changes'
                : isOrder
                  ? 'Place Order'
                  : `Add ${typeLabel}`}
          </button>
        </div>
      }
    >
      <form id="deal-form" onSubmit={submit} className="space-y-4" noValidate>
        {error ? (
          <div className="alert-error" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {/* Outlet picker (Deal pages) / fixed outlet note (Outlet Master panel) */}
        {!fixedOutletId && !isEdit ? (
          <div>
            <label className="label" htmlFor="deal-outlet">
              Outlet <span className="text-red-500">*</span>
            </label>
            <select
              id="deal-outlet"
              className={selectCls}
              value={form.outletId}
              onChange={(e) => set({ outletId: e.target.value })}
              required
            >
              <option value="">Select an outlet...</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} {o.outletCode ? `(${o.outletCode})` : ''}
                  {o.area ? ` — ${o.area}` : ''}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* ORDER create: line items */}
        {isOrder && !isEdit ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="label !mb-0">Order Items</span>
              <button
                type="button"
                onClick={() => setItems((prev) => [...prev, { key: makeItemKey(), productIndex: '', name: '', quantity: '1', freeQty: '', unitPrice: '', discountPercent: '', gstRate: '' }])}
                className="btn-secondary btn-sm h-8"
                data-order-add-item
              >
                <Plus className="h-3.5 w-3.5" /> Add Item
              </button>
            </div>
            {items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                No items yet. Add a product from Product Master or a custom item.
              </p>
            ) : null}
            {items.map((it, idx) => (
              <div key={it.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3" data-order-item-row>
                <div className="flex items-start gap-2">
                  <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Product
                      </label>
                      <select
                        className={selectCls}
                        value={it.productIndex}
                        onChange={(e) => {
                          const v = e.target.value;
                          const prod = v !== '' ? products.find((p) => p.index === Number(v)) : null;
                          if (prod) {
                            const match = String(prod.price).replace(/,/g, '').match(/\d+(?:\.\d+)?/);
                            const gstMatch = String(prod.gst).replace(/%/g, '').match(/\d+(?:\.\d+)?/);
                            updateItem(it.key, {
                              productIndex: v,
                              unitPrice: it.unitPrice || (match ? match[0] : ''),
                              gstRate: it.gstRate || (gstMatch ? gstMatch[0] : ''),
                            });
                          } else {
                            updateItem(it.key, { productIndex: v });
                          }
                        }}
                        aria-label={`Item ${idx + 1} product`}
                      >
                        <option value="">Custom item (type name below)</option>
                        {products.map((p) => (
                          <option key={p.index} value={String(p.index)}>
                            {p.name}
                            {p.company ? ` — ${p.company}` : ''}
                            {p.price ? ` (${p.price})` : ''}
                          </option>
                        ))}
                      </select>
                      {it.productIndex === '' ? (
                        <input
                          className={`${inputCls} mt-2`}
                          placeholder="Custom item name"
                          value={it.name}
                          onChange={(e) => updateItem(it.key, { name: e.target.value })}
                          maxLength={200}
                          aria-label={`Item ${idx + 1} name`}
                        />
                      ) : null}
                      {refLoading ? <p className="mt-1 text-[11px] text-slate-500">Loading Product Master...</p> : null}
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Qty
                      </label>
                      <input
                        className={inputCls}
                        type="number"
                        min={1}
                        step={1}
                        value={it.quantity}
                        onChange={(e) => updateItem(it.key, { quantity: e.target.value })}
                        aria-label={`Item ${idx + 1} quantity`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Free Qty
                      </label>
                      <input
                        className={inputCls}
                        type="number"
                        min={0}
                        step={1}
                        value={it.freeQty}
                        onChange={(e) => updateItem(it.key, { freeQty: e.target.value })}
                        aria-label={`Item ${idx + 1} free qty`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Rate
                      </label>
                      <input
                        className={inputCls}
                        inputMode="decimal"
                        placeholder="From master"
                        value={it.unitPrice}
                        onChange={(e) => updateItem(it.key, { unitPrice: e.target.value })}
                        aria-label={`Item ${idx + 1} unit price`}
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Disc %
                      </label>
                      <input
                        className={inputCls}
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={it.discountPercent}
                        onChange={(e) => updateItem(it.key, { discountPercent: e.target.value })}
                        aria-label={`Item ${idx + 1} discount percent`}
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        GST %
                      </label>
                      <input
                        className={inputCls}
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={it.gstRate}
                        onChange={(e) => updateItem(it.key, { gstRate: e.target.value })}
                        aria-label={`Item ${idx + 1} GST percent`}
                      />
                    </div>
                    <div className="sm:col-span-12 flex items-center justify-between rounded-lg bg-white px-3 py-1.5 text-[11px] text-slate-600 ring-1 ring-slate-200">
                      <span>
                        {(() => {
                          const c = lineCalc(it);
                          return c
                            ? `Taxable ₹${c.taxable.toFixed(2)} · GST ₹${c.gstAmt.toFixed(2)}`
                            : 'Enter quantity and rate to see the line total';
                        })()}
                      </span>
                      <span className="font-bold text-slate-900">
                        {(() => {
                          const c = lineCalc(it);
                          return c ? `₹${c.total.toFixed(2)}` : '—';
                        })()}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((x) => x.key !== it.key))}
                    className="mt-5 rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                    aria-label={`Remove item ${idx + 1}`}
                    title="Remove item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white">
              <span className="font-medium text-slate-300">Estimated order value (incl. GST)</span>
              <span className="font-bold" data-order-estimate>
                {orderSubtotal === null ? 'To be confirmed' : `₹${orderSubtotal.toLocaleString('en-IN')}`}
              </span>
            </div>
          </div>
        ) : null}

        {/* ORDER edit: status transition */}
        {isOrder && isEdit && deal ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="font-semibold text-slate-900">
                Order {deal.order?.orderNo || deal.title} · {deal.order?.statusLabel || dealStatusLabel(deal.status)}
              </p>
              {deal.order?.items?.length ? (
                <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600">
                  {deal.order.items.map((i) => (
                    <li key={i.id}>
                      {i.name} × {i.quantity}
                      {i.lineTotal !== null ? ` — ₹${i.lineTotal.toLocaleString('en-IN')}` : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
              {deal.order?.subtotal !== null && deal.order?.subtotal !== undefined ? (
                <p className="mt-1.5 text-xs font-semibold text-slate-800">Subtotal: ₹{deal.order.subtotal.toLocaleString('en-IN')}</p>
              ) : null}
            </div>
            <div>
              <label className="label" htmlFor="deal-order-status">
                Change Status
              </label>
              <select
                id="deal-order-status"
                className={selectCls}
                value={form.status}
                onChange={(e) => set({ status: e.target.value })}
              >
                <option value={deal.status}>{dealStatusLabel(deal.status)} (current)</option>
                {(deal.order?.allowedNextStatuses || []).map((s) => (
                  <option key={s} value={s}>
                    {dealStatusLabel(s)}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                Items and amounts come from the linked order and stay read-only here.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="deal-order-remark">
                Remark (optional)
              </label>
              <input
                id="deal-order-remark"
                className={inputCls}
                placeholder="e.g. Stock confirmed, dispatch tomorrow"
                value={form.remark}
                onChange={(e) => set({ remark: e.target.value })}
                maxLength={500}
              />
            </div>
          </div>
        ) : null}

        {/* Non-order create/edit fields */}
        {!isOrder ? (
          <>
            {type === 'COMPLAINT' && !isEdit ? (
              <div>
                <label className="label" htmlFor="deal-complaint-type">
                  Complaint Type (from Complaint Master)
                </label>
                <select
                  id="deal-complaint-type"
                  className={selectCls}
                  value={activeComplaintId}
                  onChange={(e) => applyComplaintMaster(e.target.value)}
                >
                  <option value="">Choose a saved complaint type (optional)...</option>
                  {complaintMasters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {DEAL_PRIORITY_LABELS[c.defaultPriority] || c.defaultPriority}
                    </option>
                  ))}
                </select>
                {!refLoading && complaintMasters.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">
                    No complaint types saved yet. You can still type a title below or add types in Complaint Master.
                  </p>
                ) : null}
              </div>
            ) : null}

            {type === 'TASK' && !isEdit ? (
              <div>
                <label className="label" htmlFor="deal-task-type">
                  Task (from Task Master)
                </label>
                <select
                  id="deal-task-type"
                  className={selectCls}
                  value={activeTaskId}
                  onChange={(e) => applyTaskMaster(e.target.value)}
                >
                  <option value="">Choose a saved task (optional)...</option>
                  {taskMasters.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                      {t.category ? ` — ${t.category}` : ''}
                      {(t as any).defaultStaff?.name ? ` (Staff: ${(t as any).defaultStaff.name})` : ''}
                    </option>
                  ))}
                </select>
                {!refLoading && taskMasters.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">
                    No tasks saved yet. You can still type a title below or add tasks in Task Master.
                  </p>
                ) : null}
              </div>
            ) : null}

            {type === 'EXPIRY' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="deal-product-name">
                    Product / SKU <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="deal-product-name"
                    className={inputCls}
                    placeholder="e.g. MargERP 9+ (Batch pack)"
                    value={form.productName}
                    onChange={(e) => set({ productName: e.target.value })}
                    maxLength={160}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-batch-no">
                    Batch No.
                  </label>
                  <input
                    id="deal-batch-no"
                    className={inputCls}
                    placeholder="e.g. B-2026-14"
                    value={form.batchNo}
                    onChange={(e) => set({ batchNo: e.target.value })}
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-expiry-date">
                    Expiry Date
                  </label>
                  <input
                    id="deal-expiry-date"
                    type="date"
                    className={inputCls}
                    value={form.expiryDate}
                    onChange={(e) => set({ expiryDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-quantity">
                    Quantity <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="deal-quantity"
                    type="number"
                    min={1}
                    step={1}
                    className={inputCls}
                    placeholder="Units affected"
                    value={form.quantity}
                    onChange={(e) => set({ quantity: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-amount">
                    Claim / Value (₹, optional)
                  </label>
                  <input
                    id="deal-amount"
                    inputMode="decimal"
                    className={inputCls}
                    placeholder="e.g. 2500"
                    value={form.amount}
                    onChange={(e) => set({ amount: e.target.value })}
                  />
                </div>
              </div>
            ) : null}

            {type === 'OUTSTANDING' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="deal-bill-no">
                    Bill No
                  </label>
                  <input
                    id="deal-bill-no"
                    className={inputCls}
                    placeholder="e.g. SC03304"
                    value={form.billNo}
                    onChange={(e) => set({ billNo: e.target.value })}
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-bill-date">
                    Bill Date
                  </label>
                  <input
                    id="deal-bill-date"
                    type="date"
                    className={inputCls}
                    value={form.billDate}
                    onChange={(e) => set({ billDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-amount">
                    Bill Value (₹) <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="deal-amount"
                    inputMode="decimal"
                    className={inputCls}
                    placeholder="e.g. 15000"
                    value={form.amount}
                    onChange={(e) => set({ amount: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-paid">
                    Received (₹)
                  </label>
                  <input
                    id="deal-paid"
                    inputMode="decimal"
                    className={inputCls}
                    placeholder="0"
                    value={form.paidAmount}
                    onChange={(e) => set({ paidAmount: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-due-amount">
                    Due (₹)
                  </label>
                  <input
                    id="deal-due-amount"
                    readOnly
                    className={inputCls}
                    value={balance !== null && form.amount.trim() !== '' ? String(balance) : ''}
                    placeholder="Bill Value minus Received"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="deal-remark">
                    Remark
                  </label>
                  <input
                    id="deal-remark"
                    className={inputCls}
                    placeholder="Payment remark"
                    value={form.remark}
                    onChange={(e) => set({ remark: e.target.value })}
                    maxLength={500}
                  />
                </div>
                {balance !== null ? (
                  <div className="sm:col-span-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-sm text-amber-900">
                    Due amount: <span className="font-bold">₹{balance.toLocaleString('en-IN')}</span>
                    <span className="ml-2 text-xs text-amber-700">(status is set automatically on save)</span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {!hideTitleForPicker ? (
            <div>
              <label className="label" htmlFor="deal-title">
                {type === 'HIGHLIGHT'
                  ? 'Highlight Point'
                  : type === 'OUTSTANDING'
                    ? 'Title (optional)'
                    : 'Title'}{' '}
                {type !== 'OUTSTANDING' ? <span className="text-red-500">*</span> : null}
              </label>
              {type === 'HIGHLIGHT' ? (
                <textarea
                  id="deal-title"
                  className={`${inputCls} min-h-[76px]`}
                  placeholder="e.g. Owner prefers morning delivery before 11 AM"
                  value={form.title}
                  onChange={(e) => set({ title: e.target.value })}
                  maxLength={160}
                  rows={3}
                />
              ) : (
                <input
                  id="deal-title"
                  className={inputCls}
                  placeholder={
                    type === 'COMPLAINT'
                      ? 'e.g. Damaged packaging in last lot'
                      : type === 'TASK'
                        ? 'e.g. Check display stock and share photos'
                        : type === 'EXPIRY'
                          ? 'e.g. Near-expiry stock claim for MargERP pack'
                          : 'e.g. Invoice INV-204 pending'
                  }
                  value={form.title}
                  onChange={(e) => set({ title: e.target.value })}
                  maxLength={160}
                />
              )}
            </div>
            ) : (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                {type === 'COMPLAINT'
                  ? 'Complaint type selected. The complaint title is taken from Complaint Master.'
                  : 'Task type selected. The task title is taken from Task Master and the default staff is auto-selected.'}
              </p>
            )}

            {type === 'HIGHLIGHT' ? (
              <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                <div>
                  <label className="label" htmlFor="deal-highlighted-by">
                    Highlighted By
                  </label>
                  <input
                    id="deal-highlighted-by"
                    className={inputCls}
                    placeholder="Staff name or email (defaults to you)"
                    value={form.highlightedBy}
                    onChange={(e) => set({ highlightedBy: e.target.value })}
                    maxLength={120}
                  />
                </div>
                <div>
                  <span className="label">Outlet Colour</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['', '#ef4444', '#f59e0b', '#10b981', '#0ea5e9', '#6366f1', '#a855f7', '#ec4899'].map((c) => (
                      <button
                        key={c || 'none'}
                        type="button"
                        onClick={() => set({ highlightColor: c })}
                        title={c || 'No colour'}
                        aria-label={c ? `Set outlet colour ${c}` : 'Remove outlet colour'}
                        className={`h-7 w-7 rounded-full border-2 transition ${
                          form.highlightColor === c ? 'scale-110 border-slate-900' : 'border-white shadow'
                        }`}
                        style={{ backgroundColor: c || '#ffffff' }}
                      >
                        {c === '' ? <span className="block text-[10px] font-bold text-slate-400">/</span> : null}
                      </button>
                    ))}
                    <input
                      type="color"
                      aria-label="Custom outlet colour"
                      className="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                      value={form.highlightColor || '#6366f1'}
                      onChange={(e) => set({ highlightColor: e.target.value })}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    This colour highlights the party everywhere it appears in Highlight Points.
                  </p>
                </div>
              </div>
            ) : null}

            {type !== 'HIGHLIGHT' ? (
              <div>
                <label className="label" htmlFor="deal-description">
                  {type === 'EXPIRY' ? 'Remarks' : 'Description'}
                </label>
                <textarea
                  id="deal-description"
                  className={`${inputCls} min-h-[70px]`}
                  placeholder={
                    type === 'COMPLAINT'
                      ? 'What happened, when, and what the outlet expects'
                      : type === 'TASK'
                        ? 'Instructions for the field staff'
                        : type === 'OUTSTANDING'
                          ? 'Invoice details, promised payment date, notes'
                          : 'Additional details'
                  }
                  value={form.description}
                  onChange={(e) => set({ description: e.target.value })}
                  rows={2}
                  maxLength={2000}
                />
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="deal-priority">
                  Priority
                </label>
                <select
                  id="deal-priority"
                  className={selectCls}
                  value={form.priority}
                  onChange={(e) => set({ priority: e.target.value })}
                >
                  {DEAL_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {DEAL_PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="deal-due-date">
                  {type === 'OUTSTANDING' ? 'Payment Due Date' : type === 'COMPLAINT' ? 'Follow-up Date' : 'Due Date'}
                </label>
                <input
                  id="deal-due-date"
                  type="date"
                  className={inputCls}
                  value={form.dueDate}
                  onChange={(e) => set({ dueDate: e.target.value })}
                />
              </div>
              <div>
                <label className="label" htmlFor="deal-assignee">
                  Assign To
                </label>
                <select
                  id="deal-assignee"
                  className={selectCls}
                  value={form.assignedToId}
                  onChange={(e) => set({ assignedToId: e.target.value })}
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
            </div>

            {isEdit && type !== 'OUTSTANDING' ? (
              <div>
                <label className="label" htmlFor="deal-status">
                  Status
                </label>
                <select
                  id="deal-status"
                  className={selectCls}
                  value={form.status}
                  onChange={(e) => set({ status: e.target.value })}
                >
                  {statusOptionsFor(type).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </>
        ) : null}

        {/* ORDER extra fields (create) */}
        {isOrder && !isEdit ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="deal-priority">
                Priority
              </label>
              <select
                id="deal-priority"
                className={selectCls}
                value={form.priority}
                onChange={(e) => set({ priority: e.target.value })}
              >
                {DEAL_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {DEAL_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="deal-due-date">
                Expected Delivery Date
              </label>
              <input
                id="deal-due-date"
                type="date"
                className={inputCls}
                value={form.dueDate}
                onChange={(e) => set({ dueDate: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="deal-assignee">
                Assign To
              </label>
              <select
                id="deal-assignee"
                className={selectCls}
                value={form.assignedToId}
                onChange={(e) => set({ assignedToId: e.target.value })}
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
            <div className="sm:col-span-3">
              <label className="label" htmlFor="deal-description">
                Note for the order (optional)
              </label>
              <input
                id="deal-description"
                className={inputCls}
                placeholder="e.g. Deliver before Friday, call the owner first"
                value={form.description}
                onChange={(e) => set({ description: e.target.value })}
                maxLength={500}
              />
            </div>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
