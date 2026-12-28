'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { isOwner as checkOwner } from '@/lib/auth';

interface ProductDraft {
  key: string;
  name: string;
  category: string;
  details: string;
  price: string;
  photoUrl: string;
}

const MAX_IMAGE_MB = 4;

function smallInput(extra = '') {
  return `w-full h-10 px-3 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition disabled:bg-slate-50 disabled:text-slate-500 ${extra}`;
}

function makeKey() {
  return `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toDraft(item: any): ProductDraft {
  return {
    key: makeKey(),
    name: String(item?.name || ''),
    category: String(item?.category || ''),
    details: String(item?.details || ''),
    price: String(item?.price || ''),
    photoUrl: String(item?.photoUrl || ''),
  };
}

export default function ProductMasterPage() {
  const [items, setItems] = useState<ProductDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [dirty, setDirty] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetKey, setUploadTargetKey] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [productsRes, meRes] = await Promise.all([
        api.get<{ items: any[]; updatedAt: string | null }>('/api/settings/business-profile/products'),
        api.get<{ user: { role?: string } | null }>('/api/auth/me').catch(() => ({ user: null })),
      ]);
      const list = Array.isArray(productsRes.items) ? productsRes.items.map(toDraft) : [];
      setItems(list);
      setUpdatedAt(productsRes.updatedAt || null);
      const role = meRes?.user?.role ? String(meRes.user.role).toUpperCase() : '';
      setIsOwner(role === 'OWNER' || checkOwner());
      setDirty(false);
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load the product catalog.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const addProduct = () => {
    setItems((prev) => [
      ...prev,
      { key: makeKey(), name: '', category: '', details: '', price: '', photoUrl: '' },
    ]);
    setDirty(true);
    setOk('');
  };

  const patchItem = (key: string, changes: Partial<ProductDraft>) => {
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...changes } : item)));
    setDirty(true);
    setOk('');
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((item) => item.key !== key));
    setDirty(true);
    setOk('');
  };

  const handlePhotoUpload = async (file: File | undefined | null) => {
    const targetKey = uploadTargetKey;
    setUploadTargetKey(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file || !targetKey) return;
    setErr('');
    setOk('');
    if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) {
      setErr('Only JPG, PNG, WebP or GIF images can be uploaded.');
      return;
    }
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      setErr(`Image is too large (max ${MAX_IMAGE_MB} MB).`);
      return;
    }
    setUploadingKey(targetKey);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', 'item');
      const res = await apiUpload<{ url: string }>('/api/settings/business-profile/assets', fd);
      if (!res?.url) throw new Error('Upload response did not include a file URL.');
      patchItem(targetKey, { photoUrl: res.url });
      setOk('Product photo uploaded.');
    } catch (e: any) {
      setErr(e?.message || 'Photo upload failed.');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr('');
    setOk('');
    if (!isOwner) {
      setErr('Only the owner can update the Product Master.');
      return;
    }
    const cleaned = items
      .map((item) => ({
        name: item.name.trim(),
        category: item.category.trim(),
        details: item.details.trim(),
        price: item.price.trim(),
        photoUrl: item.photoUrl.trim(),
      }))
      .filter((item) => item.name || item.category || item.details || item.price || item.photoUrl);
    if (cleaned.some((item) => !item.name)) {
      setErr('Every product needs a name before saving.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.put<{ message: string; items: any[]; updatedAt: string }>(
        '/api/settings/business-profile/products',
        { items: cleaned }
      );
      setItems(Array.isArray(res.items) ? res.items.map(toDraft) : []);
      setUpdatedAt(res.updatedAt || null);
      setDirty(false);
      setOk(res.message || 'Product Master saved.');
    } catch (e: any) {
      setErr(e?.message || 'Could not save the Product Master.');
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
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [items]);

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'All' && item.category.trim() !== categoryFilter) return false;
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.details.toLowerCase().includes(query)
      );
    });
  }, [items, search, categoryFilter]);

  const readOnly = !isOwner;

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Catalog</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <Package className="h-6 w-6 text-brand-600" /> Product Master
            </h1>
            <p className="page-subtitle max-w-3xl">
              Manage every product and service your business offers — name, category, details, price and photo. The
              catalog appears on your public business page and helps the AI Generator talk accurately about what you
              sell.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/settings#business-profile" className="btn-secondary btn-sm">
              <Building2 className="h-4 w-4" /> Business Profile
            </Link>
            <button type="button" onClick={() => void load()} disabled={loading} className="btn-secondary btn-sm">
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {!readOnly && (
              <button type="button" onClick={addProduct} className="btn-primary btn-sm">
                <Plus className="h-4 w-4" /> Add product
              </button>
            )}
          </div>
        </div>

        <div className="card mb-5 flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">
              <Package className="h-3.5 w-3.5" /> {items.length} product{items.length === 1 ? '' : 's'}
            </span>
            {updatedAt && (
              <span className="text-xs text-slate-500">
                Last updated: {new Date(updatedAt).toLocaleString('en-IN')}
              </span>
            )}
            {readOnly && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                <Lock className="h-3 w-3" /> VIEW ONLY
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products..."
                aria-label="Search products"
                className="h-9 w-48 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All categories' : cat}
                </option>
              ))}
            </select>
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
        ) : (
          <form onSubmit={handleSave}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
            />

            {items.length === 0 ? (
              <div className="card flex flex-col items-center justify-center p-10 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Package className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">No products yet</h2>
                <p className="mt-1 max-w-md text-sm text-slate-500">
                  Add your first product or service with a photo, category and price. It will appear on your public
                  business page catalog.
                </p>
                {!readOnly && (
                  <button type="button" onClick={addProduct} className="btn-primary btn-sm mt-4">
                    <Plus className="h-4 w-4" /> Add your first product
                  </button>
                )}
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="card p-8 text-center text-sm text-slate-500">
                No products match your search or category filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {visibleItems.map((item, idx) => {
                  const uploading = uploadingKey === item.key;
                  return (
                    <div key={item.key} className="card p-4 sm:p-5">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Product {idx + 1}
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => removeItem(item.key)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remove
                          </button>
                        )}
                      </div>

                      <div className="flex gap-4">
                        <div className="shrink-0">
                          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                            {item.photoUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={resolveMediaUrl(item.photoUrl)}
                                alt={item.name || `Product ${idx + 1}`}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="h-7 w-7 text-slate-300" />
                            )}
                          </div>
                          {!readOnly && (
                            <div className="mt-2 flex flex-col gap-1.5">
                              <button
                                type="button"
                                disabled={uploading || saving}
                                onClick={() => {
                                  setUploadTargetKey(item.key);
                                  window.setTimeout(() => fileInputRef.current?.click(), 0);
                                }}
                                className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {uploading ? (
                                  <RefreshCw className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Upload className="h-3 w-3" />
                                )}
                                {uploading ? 'Uploading...' : item.photoUrl ? 'Replace' : 'Upload photo'}
                              </button>
                              {item.photoUrl && (
                                <button
                                  type="button"
                                  onClick={() => patchItem(item.key, { photoUrl: '' })}
                                  className="text-[11px] text-red-600 hover:underline"
                                >
                                  Remove photo
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-3">
                          <div>
                            <label htmlFor={`product-name-${item.key}`} className="label">
                              Product / service name <span className="text-red-500">*</span>
                            </label>
                            <input
                              id={`product-name-${item.key}`}
                              type="text"
                              value={item.name}
                              onChange={(e) => patchItem(item.key, { name: e.target.value })}
                              placeholder="e.g. MargERP 9+ GST Billing Software"
                              className={smallInput()}
                            />
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label htmlFor={`product-category-${item.key}`} className="label">
                                Category
                              </label>
                              <input
                                id={`product-category-${item.key}`}
                                type="text"
                                value={item.category}
                                onChange={(e) => patchItem(item.key, { category: e.target.value })}
                                placeholder="e.g. Software"
                                className={smallInput()}
                              />
                            </div>
                            <div>
                              <label htmlFor={`product-price-${item.key}`} className="label">
                                Price
                              </label>
                              <input
                                id={`product-price-${item.key}`}
                                type="text"
                                value={item.price}
                                onChange={(e) => patchItem(item.key, { price: e.target.value })}
                                placeholder="e.g. ₹8,999 / year"
                                className={smallInput()}
                              />
                            </div>
                          </div>
                          <div>
                            <label htmlFor={`product-details-${item.key}`} className="label">
                              Details
                            </label>
                            <textarea
                              id={`product-details-${item.key}`}
                              rows={2}
                              value={item.details}
                              onChange={(e) => patchItem(item.key, { details: e.target.value })}
                              placeholder="Features, offer or short description"
                              className="input min-h-[72px] resize-y"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!readOnly && (
              <div className="sticky bottom-3 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
                <p className="text-xs text-slate-500">
                  {items.length} product{items.length === 1 ? '' : 's'} in the catalog. Saving updates the public
                  business page catalog.
                </p>
                <div className="flex items-center gap-2">
                  {items.length > 0 && (
                    <button type="button" onClick={addProduct} className="btn-secondary btn-sm">
                      <Plus className="h-4 w-4" /> Add product
                    </button>
                  )}
                  <button
                    id="products-save-btn"
                    type="submit"
                    disabled={saving || uploadingKey !== null}
                    className="btn-primary btn-sm"
                  >
                    {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    {saving ? 'Saving...' : dirty ? 'Save Product Master' : 'Save changes'}
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        {!readOnly && (
          <p className="mt-4 text-xs text-slate-500">
            Looking for the business website theme, social links, payment details or licences?{' '}
            <Link
              href="/settings#business-profile"
              className="inline-flex items-center gap-0.5 font-semibold text-brand-600 hover:underline"
            >
              Open Business Profile <ExternalLink className="h-3 w-3" />
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
