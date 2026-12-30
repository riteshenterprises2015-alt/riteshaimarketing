'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  IndianRupee,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import Modal from '@/components/ui/Modal';
import ProductImportModal from '@/components/products/ProductImportModal';

const EXTRA_PRODUCT_FIELDS: Array<{ key: ExtraKey; label: string; section: 'details' | 'pricing' | 'packing' | 'remark'; placeholder?: string }> = [
  { key: 'itemCode', label: 'Item Code', section: 'details', placeholder: 'e.g. AG-1021' },
  { key: 'barcode', label: 'Barcode', section: 'details', placeholder: 'e.g. 8901234567890' },
  { key: 'partNo', label: 'Part No', section: 'details' },
  { key: 'group', label: 'Group', section: 'details', placeholder: 'e.g. Lighting' },
  { key: 'rackNo', label: 'Rack No', section: 'packing', placeholder: 'e.g. R-04' },
  { key: 'wholeRate', label: 'Whole Rate (â‚¹)', section: 'pricing' },
  { key: 'purchaseRate', label: 'Purchase Rate (â‚¹)', section: 'pricing' },
  { key: 'hsn', label: 'HSN', section: 'pricing' },
  { key: 'gst', label: 'GST %', section: 'pricing' },
  { key: 'unit1', label: 'Unit 1', section: 'packing', placeholder: 'e.g. PCS' },
  { key: 'unit2', label: 'Unit 2', section: 'packing', placeholder: 'e.g. BOX' },
  { key: 'stock', label: 'Stock', section: 'packing' },
  { key: 'remark', label: 'Remark', section: 'remark' },
];

type ExtraKey = 'itemCode' | 'barcode' | 'partNo' | 'group' | 'rackNo' | 'wholeRate' | 'purchaseRate' | 'hsn' | 'gst' | 'unit1' | 'unit2' | 'stock' | 'remark';

const EXTRA_KEYS: ExtraKey[] = ['itemCode', 'barcode', 'partNo', 'group', 'rackNo', 'wholeRate', 'purchaseRate', 'hsn', 'gst', 'unit1', 'unit2', 'stock', 'remark'];

interface ProductDraft {
  key: string;
  name: string;
  company: string;
  category: string;
  details: string;
  price: string;
  mrp: string;
  photos: string[];
  productUrl: string;
  itemCode: string;
  barcode: string;
  partNo: string;
  group: string;
  rackNo: string;
  wholeRate: string;
  purchaseRate: string;
  hsn: string;
  gst: string;
  unit1: string;
  unit2: string;
  stock: string;
  remark: string;
}

function emptyExtras(): Pick<ProductDraft, ExtraKey> {
  return { itemCode: '', barcode: '', partNo: '', group: '', rackNo: '', wholeRate: '', purchaseRate: '', hsn: '', gst: '', unit1: '', unit2: '', stock: '', remark: '' };
}

const MAX_IMAGE_MB = 4;
const MAX_PHOTOS = 8;

const FIELD_BASE =
  'w-full h-10 px-3 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500/60 focus:border-brand-500 outline-none transition disabled:bg-slate-50 disabled:text-slate-500';

function smallInput(extra = '') {
  return `${FIELD_BASE} ${extra}`;
}

function makeKey() {
  return `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function cleanPhotos(raw: any, legacyPhotoUrl?: any): string[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from(
    new Set(
      [...list, legacyPhotoUrl]
        .map((value) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean)
    )
  ).slice(0, MAX_PHOTOS);
}

function toDraft(item: any): ProductDraft {
  const draft: ProductDraft = {
    key: makeKey(),
    name: String(item?.name || ''),
    company: String(item?.company || ''),
    category: String(item?.category || ''),
    details: String(item?.details || ''),
    price: String(item?.price || ''),
    mrp: String(item?.mrp || ''),
    photos: cleanPhotos(item?.photos, item?.photoUrl),
    productUrl: String(item?.productUrl || ''),
    ...emptyExtras(),
  };
  for (const k of EXTRA_KEYS) draft[k] = String(item?.[k] ?? '');
  return draft;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

type ModalState = { mode: 'create' } | { mode: 'edit'; key: string };

function ProductModal({
  state,
  draft,
  categories,
  uploading,
  error,
  onPatch,
  onUpload,
  onAddPhotoUrl,
  onRemovePhoto,
  onMovePhotoMain,
  onClose,
  onSubmit,
}: {
  state: ModalState;
  draft: ProductDraft;
  categories: string[];
  uploading: boolean;
  error: string;
  onPatch: (changes: Partial<ProductDraft>) => void;
  onUpload: (files: FileList | null) => void;
  onAddPhotoUrl: (url: string) => void;
  onRemovePhoto: (index: number) => void;
  onMovePhotoMain: (index: number) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const mainPhoto = draft.photos[0] || '';

  const handleAddUrl = () => {
    setUrlError('');
    const raw = photoUrl.trim();
    if (!raw) {
      setUrlError('Paste an image URL first (https://...).');
      return;
    }
    if (!isHttpUrl(raw)) {
      setUrlError('Photo URL must start with http:// or https://.');
      return;
    }
    if (draft.photos.length >= MAX_PHOTOS) {
      setUrlError(`A product can have up to ${MAX_PHOTOS} photos.`);
      return;
    }
    onAddPhotoUrl(raw);
    setPhotoUrl('');
  };

  const submit = () => {
    if (!draft.name.trim()) {
      setNameError('Product name is required.');
      return;
    }
    setNameError('');
    onSubmit();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        data-product-modal
        className="my-4 w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/10"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-gradient-to-r from-indigo-50 via-white to-amber-50 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
              <Package className="h-5 w-5" />
            </span>
            <div>
              <h2 id="product-modal-title" className="font-display text-lg font-bold text-slate-900">
                {state.mode === 'create' ? 'Add a new product' : 'Edit product'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Fill in the details customers should see on your catalog and public business page.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product window"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid max-h-[calc(100vh-12rem)] grid-cols-1 gap-5 overflow-y-auto p-5 sm:p-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          {/* Photos column */}
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">Main product photo</p>
              <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {mainPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveMediaUrl(mainPhoto)}
                    alt={draft.name || 'Product photo'}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-slate-300">
                    <ImageIcon className="h-10 w-10" />
                    <span className="text-[11px] text-slate-400">No photo yet</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={(e) => {
                  onUpload(e.target.files);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploading || draft.photos.length >= MAX_PHOTOS}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {uploading ? 'Uploading...' : 'Upload photos'}
              </button>
              <span className="inline-flex items-center self-center text-[11px] text-slate-400">
                JPG / PNG / WebP · max {MAX_IMAGE_MB} MB each
              </span>
            </div>

            {draft.photos.length > 0 && (
              <div className="flex flex-wrap gap-2" data-product-photos>
                {draft.photos.map((photo, idx) => (
                  <div
                    key={`${photo}-${idx}`}
                    className={`relative h-16 w-16 overflow-hidden rounded-lg border bg-white ${
                      idx === 0 ? 'border-indigo-400 ring-2 ring-indigo-200' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onMovePhotoMain(idx)}
                      disabled={idx === 0}
                      title={idx === 0 ? 'Main photo' : 'Set as main photo'}
                      aria-label={idx === 0 ? 'Main photo' : `Set photo ${idx + 1} as main photo`}
                      className="block h-full w-full"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={resolveMediaUrl(photo)}
                        alt={`Product photo ${idx + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    </button>
                    {idx === 0 && (
                      <span className="pointer-events-none absolute bottom-0 left-0 right-0 bg-indigo-600/90 text-center text-[9px] font-bold text-white">
                        MAIN
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemovePhoto(idx)}
                      aria-label={`Remove photo ${idx + 1}`}
                      className="absolute right-0.5 top-0.5 rounded-md bg-white/90 p-1 text-red-600 shadow-sm transition hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={photoUrl}
                  onChange={(e) => {
                    setPhotoUrl(e.target.value);
                    setUrlError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddUrl();
                    }
                  }}
                  placeholder="Or paste image URL (https://...)"
                  aria-label="Product photo URL"
                  className={smallInput('min-w-0 flex-1 text-xs')}
                />
                <button
                  type="button"
                  onClick={handleAddUrl}
                  disabled={draft.photos.length >= MAX_PHOTOS}
                  className="h-10 shrink-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Add
                </button>
              </div>
              {urlError && <p className="text-[11px] text-red-600">{urlError}</p>}
              <p className="text-[11px] text-slate-400">
                Click a thumbnail to set it as the main photo. Up to {MAX_PHOTOS} photos.
              </p>
            </div>
          </div>

          {/* Fields column */}
          <div className="space-y-4">
            <div>
              <label htmlFor="pm-name" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Product / service name <span className="text-red-500">*</span>
              </label>
              <input
                id="pm-name"
                type="text"
                value={draft.name}
                onChange={(e) => {
                  onPatch({ name: e.target.value });
                  if (nameError) setNameError('');
                }}
                placeholder="e.g. MargERP 9+ with GST billing"
                className={smallInput()}
                autoFocus
              />
              {nameError && <p className="mt-1 text-[11px] text-red-600">{nameError}</p>}
            </div>

            <div>
              <label htmlFor="pm-company" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Company name
              </label>
              <input
                id="pm-company"
                type="text"
                value={draft.company}
                onChange={(e) => onPatch({ company: e.target.value })}
                placeholder="e.g. Marg ERP Ltd."
                maxLength={120}
                className={smallInput()}
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Brand or manufacturer shown on the product card and used as a catalog filter.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pm-category" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Category / ecommerce type
                </label>
                <input
                  id="pm-category"
                  type="text"
                  list="pm-category-options"
                  value={draft.category}
                  onChange={(e) => onPatch({ category: e.target.value })}
                  placeholder="e.g. Accounting software"
                  className={smallInput()}
                />
                <datalist id="pm-category-options">
                  {categories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
                <p className="mt-1 text-[11px] text-slate-400">Pick an existing type or type a new one.</p>
              </div>
              <div>
                <label htmlFor="pm-url" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Product / buy link (optional)
                </label>
                <input
                  id="pm-url"
                  type="text"
                  value={draft.productUrl}
                  onChange={(e) => onPatch({ productUrl: e.target.value })}
                  placeholder="https://..."
                  className={smallInput()}
                />
                <p className="mt-1 text-[11px] text-slate-400">Shown as a Buy / View button on the public page.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pm-price" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Selling price
                </label>
                <div className="relative">
                  <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    id="pm-price"
                    type="text"
                    value={draft.price}
                    onChange={(e) => onPatch({ price: e.target.value })}
                    placeholder="e.g. 16,000"
                    className={smallInput('pl-8')}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="pm-mrp" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  MRP (optional, shown struck through)
                </label>
                <div className="relative">
                  <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    id="pm-mrp"
                    type="text"
                    value={draft.mrp}
                    onChange={(e) => onPatch({ mrp: e.target.value })}
                    placeholder="e.g. 20,000"
                    className={smallInput('pl-8')}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">Item Details</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {EXTRA_PRODUCT_FIELDS.filter((f) => f.section === 'details').map((f) => (
                  <div key={f.key}>
                    <label htmlFor={`pm-${f.key}`} className="mb-1 block text-xs font-semibold text-slate-700">{f.label}</label>
                    <input id={`pm-${f.key}`} type="text" value={draft[f.key]} onChange={(e) => onPatch({ [f.key]: e.target.value })} placeholder={f.placeholder} className={smallInput()} />
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">Pricing &amp; Tax</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {EXTRA_PRODUCT_FIELDS.filter((f) => f.section === 'pricing').map((f) => (
                  <div key={f.key}>
                    <label htmlFor={`pm-${f.key}`} className="mb-1 block text-xs font-semibold text-slate-700">{f.label}</label>
                    <input id={`pm-${f.key}`} type="text" inputMode="decimal" value={draft[f.key]} onChange={(e) => onPatch({ [f.key]: e.target.value })} placeholder={f.placeholder} className={smallInput()} />
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">Packing &amp; Stock</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {EXTRA_PRODUCT_FIELDS.filter((f) => f.section === 'packing').map((f) => (
                  <div key={f.key}>
                    <label htmlFor={`pm-${f.key}`} className="mb-1 block text-xs font-semibold text-slate-700">{f.label}</label>
                    <input id={`pm-${f.key}`} type="text" value={draft[f.key]} onChange={(e) => onPatch({ [f.key]: e.target.value })} placeholder={f.placeholder} className={smallInput()} />
                  </div>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="pm-remark" className="mb-1.5 block text-xs font-semibold text-slate-700">Remark</label>
              <input id="pm-remark" type="text" value={draft.remark} onChange={(e) => onPatch({ remark: e.target.value })} placeholder="Any note about this item" className={smallInput()} />
            </div>

            <div>
              <label htmlFor="pm-details" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Details / description
              </label>
              <textarea
                id="pm-details"
                rows={5}
                value={draft.details}
                onChange={(e) => onPatch({ details: e.target.value })}
                placeholder="Key features, what is included, warranty, support, specs..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/60"
              />
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-4 sm:px-6">
          <p className="text-[11px] text-slate-500">
            Saved products appear in your Product Master, the public business page and AI content context.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={uploading}
              data-product-modal-save
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {uploading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {state.mode === 'create' ? 'Add product' : 'Save changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ProductMasterPage() {
  const [items, setItems] = useState<ProductDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Modal state
  const [modal, setModal] = useState<ModalState | null>(null);
  const [modalDraft, setModalDraft] = useState<ProductDraft | null>(null);
  const [modalErr, setModalErr] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkPatch, setBulkPatch] = useState<Record<string, string>>({});
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const productsRes = await api.get<{ items: any[]; updatedAt: string | null }>(
        '/api/settings/business-profile/products'
      );
      setItems(Array.isArray(productsRes.items) ? productsRes.items.map(toDraft) : []);
      setUpdatedAt(productsRes.updatedAt || null);
      setSelectedKeys(new Set());
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load the product catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Serialize the local list into the existing API payload shape. */
  const toPayload = (list: ProductDraft[]) =>
    list
      .map((item) => {
        const photos = cleanPhotos(item.photos);
        return {
          name: item.name.trim(),
          company: item.company.trim(),
          category: item.category.trim(),
          details: item.details.trim(),
          price: item.price.trim(),
          mrp: item.mrp.trim(),
          photos,
          photoUrl: photos[0] || '',
          productUrl: item.productUrl.trim(),
          ...Object.fromEntries(EXTRA_KEYS.map((k) => [k, item[k].trim()])),
        };
      })
      .filter((item) => item.name);

  /** Persist the full list; on failure restore the previous list so UI never lies. */
  const persistItems = async (next: ProductDraft[], successMsg: string): Promise<boolean> => {
    const previous = items;
    setItems(next);
    setSaving(true);
    setErr('');
    setOk('');
    try {
      const res = await api.put<{ message: string; items: any[]; updatedAt: string }>(
        '/api/settings/business-profile/products',
        { items: toPayload(next) }
      );
      setItems(Array.isArray(res.items) ? res.items.map(toDraft) : []);
      setUpdatedAt(res.updatedAt || null);
      setOk(res.message || successMsg);
      return true;
    } catch (e: any) {
      setItems(previous);
      setErr(e?.message || 'Could not save the Product Master.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      const value = item.category.trim();
      if (value) set.add(value);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  // Keep the active category filter valid if its category no longer exists.
  // "Uncategorized" is a valid filter for items without an ecommerce type.
  useEffect(() => {
    if (categoryFilter === 'All') return;
    if (categoryFilter === 'Uncategorized') {
      if (!items.some((item) => !item.category.trim())) setCategoryFilter('All');
      return;
    }
    if (!categories.includes(categoryFilter)) setCategoryFilter('All');
  }, [categories, categoryFilter, items]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      const key = item.category.trim() || 'Uncategorized';
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [items]);

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'All') {
        const itemCategory = item.category.trim() || 'Uncategorized';
        if (itemCategory !== categoryFilter) return false;
      }
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        item.company.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.details.toLowerCase().includes(query) ||
        item.mrp.toLowerCase().includes(query) ||
        item.price.toLowerCase().includes(query) ||
        item.productUrl.toLowerCase().includes(query) ||
        EXTRA_KEYS.some((k) => item[k].toLowerCase().includes(query))
      );
    });
  }, [items, search, categoryFilter]);

  const filterPills = useMemo(() => {
    const list: string[] = ['All', ...categories];
    if (categoryCounts['Uncategorized'] > 0 && !list.includes('Uncategorized')) list.push('Uncategorized');
    return list;
  }, [categories, categoryCounts]);

  const openCreate = () => {
    setModal({ mode: 'create' });
    setModalDraft({
      key: makeKey(),
      name: '',
      company: '',
      category: categoryFilter !== 'All' && categoryFilter !== 'Uncategorized' ? categoryFilter : '',
      details: '',
      price: '',
      mrp: '',
      photos: [],
      productUrl: '',
      ...emptyExtras(),
    });
    setModalErr('');
    setOk('');
  };

  const openEdit = (item: ProductDraft) => {
    setModal({ mode: 'edit', key: item.key });
    setModalDraft({ ...item, photos: [...item.photos] });
    setModalErr('');
    setOk('');
  };

  const closeModal = () => {
    if (uploading) return;
    setModal(null);
    setModalDraft(null);
    setModalErr('');
  };

  const patchDraft = (changes: Partial<ProductDraft>) => {
    setModalDraft((prev) => (prev ? { ...prev, ...changes } : prev));
    setModalErr('');
  };

  const handleModalUpload = async (files: FileList | null) => {
    if (!modalDraft || !files || files.length === 0) return;
    setModalErr('');
    setUploading(true);
    const uploaded: string[] = [];
    const failures: string[] = [];
    const remaining = MAX_PHOTOS - modalDraft.photos.length;
    for (const file of Array.from(files)) {
      if (uploaded.length >= remaining) {
        failures.push(`Only ${MAX_PHOTOS} photos per product (extra file skipped: ${file.name})`);
        break;
      }
      if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) {
        failures.push(`${file.name}: only JPG, PNG, WebP or GIF images are allowed`);
        continue;
      }
      if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
        failures.push(`${file.name}: image is too large (max ${MAX_IMAGE_MB} MB)`);
        continue;
      }
      try {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('kind', 'item');
        const res = await apiUpload<{ url: string }>('/api/settings/business-profile/assets', fd);
        if (!res?.url) throw new Error('Upload response did not include a file URL.');
        uploaded.push(res.url);
      } catch (e: any) {
        failures.push(`${file.name}: ${e?.message || 'upload failed'}`);
      }
    }
    if (uploaded.length > 0) {
      setModalDraft((prev) =>
        prev ? { ...prev, photos: cleanPhotos([...prev.photos, ...uploaded]) } : prev
      );
    }
    if (failures.length > 0) setModalErr(failures.join(' · '));
    setUploading(false);
  };

  const submitModal = async () => {
    if (!modal || !modalDraft) return;
    if (!modalDraft.name.trim()) {
      setModalErr('Product name is required.');
      return;
    }
    const cleaned: ProductDraft = {
      ...modalDraft,
      name: modalDraft.name.trim(),
      category: modalDraft.category.trim(),
      details: modalDraft.details.trim(),
      price: modalDraft.price.trim(),
      mrp: modalDraft.mrp.trim(),
      productUrl: modalDraft.productUrl.trim(),
      photos: cleanPhotos(modalDraft.photos),
    };
    if (cleaned.productUrl && !isHttpUrl(cleaned.productUrl)) {
      setModalErr('Product link must start with http:// or https:// (or leave it blank).');
      return;
    }
    const next =
      modal.mode === 'create'
        ? [...items, cleaned]
        : items.map((item) => (item.key === modal.key ? { ...cleaned, key: item.key } : item));
    const savedOk = await persistItems(
      next,
      modal.mode === 'create' ? 'Product added to your catalog.' : 'Product updated.'
    );
    if (savedOk) {
      setModal(null);
      setModalDraft(null);
      setModalErr('');
    }
  };

  const selectedIndices = () =>
    items.map((it, i) => (selectedKeys.has(it.key) ? i : -1)).filter((i) => i >= 0);

  const toggleSelected = (key: string) =>
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const toggleSelectAll = () =>
    setSelectedKeys((prev) => {
      if (prev.size >= visibleItems.length && visibleItems.length > 0) return new Set();
      return new Set(visibleItems.map((it) => it.key));
    });

  const runBulkEdit = async () => {
    const indices = selectedIndices();
    const patch: Record<string, string> = {};
    for (const [k, v] of Object.entries(bulkPatch)) {
      if (v.trim() !== '') patch[k] = v.trim();
    }
    if (indices.length === 0 || Object.keys(patch).length === 0) {
      setErr('Tick at least one field and enter a value for Bulk Edit.');
      return;
    }
    setBulkBusy(true);
    setErr('');
    setOk('');
    try {
      const res = await api.post<{ message: string }>('/api/settings/business-profile/products/bulk-update', { indices, patch });
      setBulkEditOpen(false);
      setBulkPatch({});
      await load();
      setOk(res.message || 'Selected items updated.');
    } catch (e: any) {
      setErr(e?.message || 'Could not update the selected items.');
    } finally {
      setBulkBusy(false);
    }
  };

  const runBulkDelete = async () => {
    const indices = selectedIndices();
    if (indices.length === 0) return;
    setBulkBusy(true);
    setErr('');
    setOk('');
    try {
      const res = await api.post<{ message: string }>('/api/settings/business-profile/products/bulk-delete', { indices });
      setBulkDeleteOpen(false);
      await load();
      setOk(res.message || 'Selected items deleted.');
    } catch (e: any) {
      setErr(e?.message || 'Could not delete the selected items.');
    } finally {
      setBulkBusy(false);
    }
  };

  const removeItem = async (item: ProductDraft) => {
    const label = item.name.trim() || 'this product';
    if (!window.confirm(`Remove "${label}" from your catalog?`)) return;
    await persistItems(
      items.filter((row) => row.key !== item.key),
      'Product removed from your catalog.'
    );
  };

  return (
    <div className="app-page">
      <div className="container-app">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Catalog</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <Package className="h-6 w-6 text-brand-600" /> Product Master
            </h1>
            <p className="page-subtitle max-w-3xl">
              Manage every product and service in your catalog — ecommerce type (category), MRP, selling price,
              multiple photos, product link and details. Your catalog appears on your public business page and helps
              the AI Generator talk accurately about what you sell.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/settings#business-profile" className="btn-secondary btn-sm">
              <Building2 className="h-4 w-4" /> Business Profile
            </Link>
            <button type="button" onClick={() => setImportOpen(true)} data-product-import-open className="btn-secondary btn-sm">
              <Upload className="h-4 w-4" /> Bulk Import
            </button>
            <button type="button" onClick={() => void load()} disabled={loading || saving} className="btn-secondary btn-sm">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={openCreate}
              data-add-product-btn
              disabled={loading || saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Add product
            </button>
          </div>
        </div>

        {/* Search + ecommerce type filter */}
        <div className="card mb-5 space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                <Package className="h-3.5 w-3.5" /> {items.length} product{items.length === 1 ? '' : 's'}
              </span>
              <span className="text-xs text-slate-500">
                {visibleItems.length} showing
                {categoryFilter !== 'All' ? ` in ${categoryFilter}` : ''}
                {search.trim() ? ` for "${search.trim()}"` : ''}
              </span>
              {updatedAt && (
                <span className="text-xs text-slate-400">
                  Last updated: {new Date(updatedAt).toLocaleString('en-IN')}
                </span>
              )}
              {saving && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Saving...
                </span>
              )}
            </div>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search products, company, type, price, URL..."
                  aria-label="Search products"
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-8 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/40"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Category / ecommerce-type pills */}
          <div className="border-t border-slate-100 pt-3">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <Tags className="h-3.5 w-3.5" /> Ecommerce type / category
            </p>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Product categories">
              {filterPills.map((cat) => {
                const active = categoryFilter === cat;
                const count = cat === 'All' ? items.length : categoryCounts[cat] || 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    data-category-pill={cat}
                    aria-pressed={active}
                    onClick={() => setCategoryFilter(cat)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50'
                    }`}
                  >
                    {cat === 'All' ? 'All types' : cat}
                    <span
                      className={`rounded-full px-1.5 text-[10px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {err && (
          <div role="alert" className="alert-error mb-4">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="alert-success mb-4">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{ok}</span>
          </div>
        )}

        {loading ? (
          <div className="card p-10 text-center text-sm text-slate-500">Loading products...</div>
        ) : loadError ? (
          <div className="card p-6">
            <p className="flex items-center gap-2 text-sm text-red-700">
              <AlertCircle className="h-4 w-4" /> {loadError}
            </p>
            <button type="button" onClick={() => void load()} className="btn-secondary btn-sm mt-3">
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="card flex flex-col items-center justify-center p-10 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-amber-50 text-indigo-600">
              <Package className="h-7 w-7" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">No products yet</h2>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              Add your first product or service with photos, ecommerce type, MRP and selling price. It will appear on
              your public business page catalog.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" /> Add your first product
            </button>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="card p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No products match your search or type filter.</p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('All');
              }}
              className="mt-3 text-xs font-semibold text-indigo-600 hover:underline"
            >
              Clear search and filters
            </button>
          </div>
        ) : (
          <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm shadow-sm">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                aria-label="Select all visible products"
                checked={visibleItems.length > 0 && visibleItems.every((it) => selectedKeys.has(it.key))}
                onChange={toggleSelectAll}
              />
              Select all showing
              {selectedKeys.size > 0 ? <span className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700">{selectedKeys.size} selected</span> : null}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary btn-sm h-8" disabled={selectedKeys.size === 0} onClick={() => { setBulkPatch({}); setBulkEditOpen(true); }} data-product-bulk-edit>
                <Pencil className="h-3.5 w-3.5" /> Bulk Edit
              </button>
              <button type="button" className="btn-danger btn-sm h-8" disabled={selectedKeys.size === 0} onClick={() => setBulkDeleteOpen(true)} data-product-bulk-delete>
                <Trash2 className="h-3.5 w-3.5" /> Bulk Delete {selectedKeys.size > 0 ? `(${selectedKeys.size})` : ''}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {visibleItems.map((item) => {
              const mainPhoto = item.photos[0] || '';
              return (
                <article
                  key={item.key}
                  data-product-card={item.key}
                  data-product-photo-count={item.photos.length}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg"
                >
                  {/* Photo */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-slate-50 to-indigo-50/40">
                    {mainPhoto ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={resolveMediaUrl(mainPhoto)}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-slate-300">
                        <ImageIcon className="h-10 w-10" />
                        <span className="text-[11px] text-slate-400">No photo yet</span>
                      </div>
                    )}
                    {item.category.trim() && (
                      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 shadow-sm ring-1 ring-indigo-100">
                        <Tags className="h-3 w-3" /> {item.category}
                      </span>
                    )}
                    <label className="absolute bottom-3 left-3 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white/95 shadow ring-1 ring-slate-200" title="Select product">
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.name}`}
                        checked={selectedKeys.has(item.key)}
                        onChange={() => toggleSelected(item.key)}
                        data-product-select
                      />
                    </label>
                    {item.photos.length > 1 && (
                      <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-900/70 px-2 py-1 text-[10px] font-semibold text-white">
                        <ImageIcon className="h-3 w-3" /> {item.photos.length}
                      </span>
                    )}
                  </div>

                  {/* Body */}
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    {item.company.trim() && (
                      <p
                        className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600"
                        data-product-company
                      >
                        {item.company}
                      </p>
                    )}
                    <h3 className="line-clamp-2 font-display text-base font-bold text-slate-900">
                      {item.name || 'Untitled product'}
                    </h3>
                    <div className="flex flex-wrap items-baseline gap-2">
                      {item.price.trim() ? (
                        <span className="inline-flex items-center text-lg font-extrabold text-slate-900">
                          <IndianRupee className="mr-0.5 h-4 w-4 text-indigo-600" />
                          {item.price.replace(/^₹\s*/, '')}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-slate-400">Price not set</span>
                      )}
                      {item.mrp.trim() && (
                        <span className="text-xs font-medium text-slate-400 line-through">
                          MRP ₹{item.mrp.replace(/^₹\s*/, '')}
                        </span>
                      )}
                    </div>
                    {(item.itemCode.trim() || item.stock.trim() || item.gst.trim()) && (
                      <p className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        {item.itemCode.trim() ? <span className="font-semibold text-slate-700">Code: {item.itemCode}</span> : null}
                        {item.stock.trim() ? <span>Stock: {item.stock}</span> : null}
                        {item.gst.trim() ? <span>GST: {item.gst}%</span> : null}
                      </p>
                    )}
                    {item.details.trim() && (
                      <p className="line-clamp-2 text-xs leading-relaxed text-slate-500">{item.details}</p>
                    )}

                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          data-product-edit
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeItem(item)}
                          data-product-remove
                          disabled={saving}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove
                        </button>
                      </div>
                      {item.productUrl.trim() && isHttpUrl(item.productUrl) && (
                        <a
                          href={item.productUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                          title="Open product link"
                        >
                          Link <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          </>
        )}
      </div>

      {modal && modalDraft && (
        <ProductModal
          state={modal}
          draft={modalDraft}
          categories={categories}
          uploading={uploading}
          error={modalErr}
          onPatch={patchDraft}
          onUpload={(files) => void handleModalUpload(files)}
          onAddPhotoUrl={(url) =>
            setModalDraft((prev) =>
              prev ? { ...prev, photos: cleanPhotos([...prev.photos, url]) } : prev
            )
          }
          onRemovePhoto={(index) =>
            setModalDraft((prev) =>
              prev ? { ...prev, photos: prev.photos.filter((_, i) => i !== index) } : prev
            )
          }
          onMovePhotoMain={(index) =>
            setModalDraft((prev) => {
              if (!prev || index <= 0) return prev;
              const photos = [...prev.photos];
              const [picked] = photos.splice(index, 1);
              photos.unshift(picked);
              return { ...prev, photos };
            })
          }
          onClose={closeModal}
          onSubmit={() => void submitModal()}
        />
      )}

      <ProductImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          void load().then(() => setOk('Products imported from Excel.'));
        }}
      />

      <Modal
        open={bulkEditOpen}
        onClose={() => { if (!bulkBusy) setBulkEditOpen(false); }}
        title="Bulk Edit Selected Items"
        subtitle={`${selectedKeys.size} item(s) selected. Tick the fields to change and enter the new value. Blank fields are left unchanged.`}
        icon={<Pencil className="h-4 w-4" />}
        size="lg"
        testId="product-bulk-edit-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setBulkEditOpen(false)} disabled={bulkBusy}>Cancel</button>
            <button type="button" className="btn-primary h-10" onClick={() => void runBulkEdit()} disabled={bulkBusy} data-product-bulk-edit-submit>
              {bulkBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Apply Changes
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[{ key: 'name', label: 'Item Name' }, { key: 'company', label: 'Company' }, { key: 'category', label: 'Category' }, ...EXTRA_PRODUCT_FIELDS.map((f) => ({ key: f.key as string, label: f.label }))].map((f) => {
            const active = Object.prototype.hasOwnProperty.call(bulkPatch, f.key);
            return (
              <div key={f.key} className="rounded-lg border border-slate-200 p-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setBulkPatch((prev) => {
                      const next = { ...prev };
                      if (e.target.checked) next[f.key] = '';
                      else delete next[f.key];
                      return next;
                    })}
                  />
                  {f.label}
                </label>
                {active ? (
                  <input
                    className="input mt-1.5 !py-1.5 text-sm"
                    placeholder={`New ${f.label}`}
                    aria-label={`New ${f.label}`}
                    value={bulkPatch[f.key] || ''}
                    onChange={(e) => setBulkPatch((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </Modal>

      <Modal
        open={bulkDeleteOpen}
        onClose={() => { if (!bulkBusy) setBulkDeleteOpen(false); }}
        title="Delete selected products?"
        icon={<Trash2 className="h-4 w-4" />}
        size="sm"
        testId="product-bulk-delete-modal"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => setBulkDeleteOpen(false)} disabled={bulkBusy}>Cancel</button>
            <button type="button" className="btn-danger h-10" onClick={() => void runBulkDelete()} disabled={bulkBusy} data-product-bulk-delete-confirm>
              {bulkBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete {selectedKeys.size} item(s)
            </button>
          </div>
        }
      >
        <p className="text-sm text-slate-600">
          {selectedKeys.size} selected item(s) will be removed from Product Master. This cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
