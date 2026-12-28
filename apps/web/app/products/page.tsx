'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Link as LinkIcon,
  Lock,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, apiUpload, resolveMediaUrl } from '@/lib/api';
import { isOwner as checkOwner } from '@/lib/auth';

interface ProductDraft {
  key: string;
  name: string;
  category: string;
  details: string;
  price: string;
  mrp: string;
  photos: string[];
  productUrl: string;
}

const MAX_IMAGE_MB = 4;
const MAX_PHOTOS = 8;

function smallInput(extra = '') {
  return `w-full h-10 px-3 border border-slate-300 rounded-lg bg-white text-slate-900 text-sm placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition disabled:bg-slate-50 disabled:text-slate-500 ${extra}`;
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
  return {
    key: makeKey(),
    name: String(item?.name || ''),
    category: String(item?.category || ''),
    details: String(item?.details || ''),
    price: String(item?.price || ''),
    mrp: String(item?.mrp || ''),
    photos: cleanPhotos(item?.photos, item?.photoUrl),
    productUrl: String(item?.productUrl || ''),
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export default function ProductMasterPage() {
  const [items, setItems] = useState<ProductDraft[]>([]);
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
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
  const [photoUrlDrafts, setPhotoUrlDrafts] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetKey, setUploadTargetKey] = useState<string | null>(null);

  // New / rename category modal
  const [categoryModal, setCategoryModal] = useState<{ targetKey: string | null } | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState('');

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
      setExtraCategories([]);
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

  const addProduct = (category = '') => {
    setItems((prev) => [
      ...prev,
      { key: makeKey(), name: '', category, details: '', price: '', mrp: '', photos: [], productUrl: '' },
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

  const addPhotosToItem = (key: string, urls: string[]) => {
    const clean = urls.map((u) => u.trim()).filter(Boolean);
    if (clean.length === 0) return;
    setItems((prev) =>
      prev.map((item) =>
        item.key === key
          ? { ...item, photos: cleanPhotos([...item.photos, ...clean]) }
          : item
      )
    );
    setDirty(true);
    setOk('');
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    const targetKey = uploadTargetKey;
    setUploadTargetKey(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!files || files.length === 0 || !targetKey) return;
    setErr('');
    setOk('');
    setUploadingKey(targetKey);
    const uploaded: string[] = [];
    const failures: string[] = [];
    for (const file of Array.from(files)) {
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
      addPhotosToItem(targetKey, uploaded);
      setOk(
        uploaded.length === 1
          ? 'Product photo uploaded. Remember to save the Product Master.'
          : `${uploaded.length} product photos uploaded. Remember to save the Product Master.`
      );
    }
    if (failures.length > 0) setErr(failures.join(' · '));
    setUploadingKey(null);
  };

  const addPhotoByUrl = (item: ProductDraft) => {
    setErr('');
    setOk('');
    const raw = (photoUrlDrafts[item.key] || '').trim();
    if (!raw) {
      setErr('Paste an image URL first (https://...).');
      return;
    }
    if (!isHttpUrl(raw)) {
      setErr('Photo URL must start with http:// or https://.');
      return;
    }
    if (item.photos.length >= MAX_PHOTOS) {
      setErr(`A product can have up to ${MAX_PHOTOS} photos.`);
      return;
    }
    addPhotosToItem(item.key, [raw]);
    setPhotoUrlDrafts((prev) => ({ ...prev, [item.key]: '' }));
  };

  const movePhotoToMain = (key: string, index: number) => {
    if (index <= 0) return;
    setItems((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const photos = [...item.photos];
        const [picked] = photos.splice(index, 1);
        photos.unshift(picked);
        return { ...item, photos };
      })
    );
    setDirty(true);
    setOk('');
  };

  const removePhoto = (key: string, index: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, photos: item.photos.filter((_, i) => i !== index) } : item
      )
    );
    setDirty(true);
    setOk('');
  };

  const openCategoryModal = (targetKey: string | null) => {
    setNewCategoryName('');
    setCategoryError('');
    setCategoryModal({ targetKey });
  };

  const closeCategoryModal = () => {
    setCategoryModal(null);
    setCategoryError('');
    setNewCategoryName('');
  };

  const createCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCategoryName.trim();
    if (!name) {
      setCategoryError('Enter a category name.');
      return;
    }
    if (name.length > 120) {
      setCategoryError('Category name must be 120 characters or fewer.');
      return;
    }
    const exists =
      categories.some((c) => c !== 'All' && c.toLowerCase() === name.toLowerCase());
    if (exists) {
      setCategoryError('That category already exists.');
      return;
    }
    setExtraCategories((prev) => (prev.some((c) => c.toLowerCase() === name.toLowerCase()) ? prev : [...prev, name]));
    const targetKey = categoryModal?.targetKey ?? null;
    if (targetKey) {
      patchItem(targetKey, { category: name });
    } else {
      addProduct(name);
      setCategoryFilter(name);
    }
    setOk(
      targetKey
        ? `Category "${name}" created and selected for this product.`
        : `Category "${name}" created. Add product details below and save the Product Master.`
    );
    closeCategoryModal();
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
      .map((item) => {
        const photos = cleanPhotos(item.photos);
        return {
          name: item.name.trim(),
          category: item.category.trim(),
          details: item.details.trim(),
          price: item.price.trim(),
          mrp: item.mrp.trim(),
          photos,
          photoUrl: photos[0] || '',
          productUrl: item.productUrl.trim(),
        };
      })
      .filter(
        (item) =>
          item.name ||
          item.category ||
          item.details ||
          item.price ||
          item.mrp ||
          item.photos.length > 0 ||
          item.productUrl
      );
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
    extraCategories.forEach((cat) => {
      const value = cat.trim();
      if (value) set.add(value);
    });
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [items, extraCategories]);

  // Keep the active category filter valid if its category no longer exists.
  useEffect(() => {
    if (categoryFilter !== 'All' && !categories.includes(categoryFilter)) {
      setCategoryFilter('All');
    }
  }, [categories, categoryFilter]);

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
        item.category.toLowerCase().includes(query) ||
        item.details.toLowerCase().includes(query) ||
        item.mrp.toLowerCase().includes(query) ||
        item.price.toLowerCase().includes(query) ||
        item.productUrl.toLowerCase().includes(query)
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
              Manage every product and service in your catalog — category, MRP, selling price, multiple photos,
              product link and details. The catalog appears on your public business page and helps the AI Generator
              talk accurately about what you sell.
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
              <button
                type="button"
                onClick={() => openCategoryModal(null)}
                data-new-category-btn
                className="btn-secondary btn-sm"
              >
                <Plus className="h-4 w-4" /> New category
              </button>
            )}
            {!readOnly && (
              <button type="button" onClick={() => addProduct()} data-add-product-btn className="btn-primary btn-sm">
                <Plus className="h-4 w-4" /> Add product
              </button>
            )}
          </div>
        </div>

        <div className="card mb-5 space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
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
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products, category, MRP, URL..."
                aria-label="Search products"
                className="h-9 w-64 max-w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          {/* Category pills */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Product categories">
            {categories.map((cat) => {
              const active = categoryFilter === cat;
              const count = cat === 'All' ? items.length : categoryCounts[cat] || 0;
              return (
                <button
                  key={cat}
                  type="button"
                  data-category-pill={cat}
                  aria-pressed={active}
                  onClick={() => setCategoryFilter(cat)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? 'border-brand-300 bg-brand-50 text-brand-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-brand-200 hover:bg-slate-50'
                  }`}
                >
                  {cat === 'All' ? 'All categories' : cat}
                  <span className="rounded-full bg-white/80 px-1.5 text-[10px] font-bold text-slate-500">{count}</span>
                </button>
              );
            })}
            {categoryCounts['Uncategorized'] > 0 && !categories.includes('Uncategorized') && (
              <button
                type="button"
                data-category-pill="Uncategorized"
                aria-pressed={categoryFilter === 'Uncategorized'}
                onClick={() => setCategoryFilter('Uncategorized')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  categoryFilter === 'Uncategorized'
                    ? 'border-brand-300 bg-brand-50 text-brand-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-brand-200 hover:bg-slate-50'
                }`}
              >
                Uncategorized
                <span className="rounded-full bg-white/80 px-1.5 text-[10px] font-bold text-slate-500">
                  {categoryCounts['Uncategorized']}
                </span>
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={() => openCategoryModal(null)}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-brand-300 px-3 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
              >
                <Plus className="h-3.5 w-3.5" /> New category
              </button>
            )}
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
              multiple
              className="hidden"
              onChange={(e) => void handlePhotoUpload(e.target.files)}
            />

            {items.length === 0 ? (
              <div className="card flex flex-col items-center justify-center p-10 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Package className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">No products yet</h2>
                <p className="mt-1 max-w-md text-sm text-slate-500">
                  Add your first product or service with photos, category, MRP and selling price. It will appear on
                  your public business page catalog.
                </p>
                {!readOnly && (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={() => addProduct()} className="btn-primary btn-sm">
                      <Plus className="h-4 w-4" /> Add your first product
                    </button>
                    <button type="button" onClick={() => openCategoryModal(null)} className="btn-secondary btn-sm">
                      <Plus className="h-4 w-4" /> New category
                    </button>
                  </div>
                )}
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="card p-8 text-center text-sm text-slate-500">
                No products match your search or category filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {visibleItems.map((item, idx) => {
                  const uploading = uploadingKey === item.key;
                  const mainPhoto = item.photos[0] || '';
                  return (
                    <article
                      key={item.key}
                      data-product-card={item.key}
                      data-product-photo-count={item.photos.length}
                      className="card flex flex-col overflow-hidden"
                    >
                      {/* Photo gallery */}
                      <div className="relative border-b border-slate-100 bg-slate-50/70 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Product {idx + 1}
                          </span>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => removeItem(item.key)}
                              data-product-remove
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-red-600 transition hover:bg-red-50 hover:underline"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Remove
                            </button>
                          )}
                        </div>

                        <div className="mt-2 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                          {mainPhoto ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={resolveMediaUrl(mainPhoto)}
                              alt={item.name || `Product ${idx + 1}`}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <div className="flex flex-col items-center gap-1 text-slate-300">
                              <ImageIcon className="h-9 w-9" />
                              <span className="text-[11px] text-slate-400">No photo yet</span>
                            </div>
                          )}
                        </div>

                        {item.photos.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5" data-product-photos>
                            {item.photos.map((photo, photoIdx) => (
                              <div
                                key={`${photo}-${photoIdx}`}
                                className={`group relative h-14 w-14 overflow-hidden rounded-lg border bg-white ${
                                  photoIdx === 0 ? 'border-brand-400 ring-2 ring-brand-200' : 'border-slate-200'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => movePhotoToMain(item.key, photoIdx)}
                                  disabled={photoIdx === 0 || readOnly}
                                  title={photoIdx === 0 ? 'Main photo' : 'Set as main photo'}
                                  aria-label={photoIdx === 0 ? 'Main photo' : `Set photo ${photoIdx + 1} as main photo`}
                                  className="block h-full w-full"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={resolveMediaUrl(photo)}
                                    alt={`${item.name || 'Product'} photo ${photoIdx + 1}`}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover"
                                  />
                                </button>
                                {photoIdx === 0 && (
                                  <span className="pointer-events-none absolute bottom-0 left-0 right-0 bg-brand-600/90 text-center text-[9px] font-bold text-white">
                                    MAIN
                                  </span>
                                )}
                                {!readOnly && (
                                  <button
                                    type="button"
                                    onClick={() => removePhoto(item.key, photoIdx)}
                                    aria-label={`Remove photo ${photoIdx + 1}`}
                                    title="Remove photo"
                                    className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/95 text-slate-600 shadow transition hover:bg-red-50 hover:text-red-600"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {!readOnly && (
                          <div className="mt-2.5 space-y-2">
                            <button
                              type="button"
                              disabled={uploading || saving || item.photos.length >= MAX_PHOTOS}
                              data-product-add-photos
                              onClick={() => {
                                setUploadTargetKey(item.key);
                                window.setTimeout(() => fileInputRef.current?.click(), 0);
                              }}
                              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                            >
                              {uploading ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Upload className="h-3.5 w-3.5" />
                              )}
                              {uploading
                                ? 'Uploading...'
                                : item.photos.length === 0
                                  ? 'Upload photos'
                                  : `Add photos (${item.photos.length}/${MAX_PHOTOS})`}
                            </button>
                            <div className="flex items-center gap-1.5">
                              <div className="relative min-w-0 flex-1">
                                <LinkIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                                <input
                                  type="url"
                                  value={photoUrlDrafts[item.key] || ''}
                                  onChange={(e) =>
                                    setPhotoUrlDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))
                                  }
                                  placeholder="Paste image URL (https://...)"
                                  aria-label="Add photo by URL"
                                  className={`${smallInput()} h-8 pl-8 text-xs`}
                                />
                              </div>
                              <button
                                type="button"
                                disabled={item.photos.length >= MAX_PHOTOS}
                                onClick={() => addPhotoByUrl(item)}
                                className="h-8 shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                              >
                                Add
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-500">
                              Tap a thumbnail to make it the main photo. Up to {MAX_PHOTOS} photos per product.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Product fields */}
                      <div className="flex-1 space-y-3 p-4">
                        <div>
                          <label htmlFor={`product-name-${item.key}`} className="label">
                            Product / service name <span className="text-red-500">*</span>
                          </label>
                          <input
                            id={`product-name-${item.key}`}
                            data-product-name
                            type="text"
                            value={item.name}
                            onChange={(e) => patchItem(item.key, { name: e.target.value })}
                            placeholder="e.g. MargERP 9+ GST Billing Software"
                            readOnly={readOnly}
                            className={smallInput()}
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label htmlFor={`product-category-${item.key}`} className="label">
                              Category
                            </label>
                            <select
                              id={`product-category-${item.key}`}
                              data-product-category
                              value={item.category}
                              disabled={readOnly}
                              onChange={(e) => {
                                if (e.target.value === '__new__') {
                                  openCategoryModal(item.key);
                                } else {
                                  patchItem(item.key, { category: e.target.value });
                                }
                              }}
                              className={smallInput()}
                            >
                              <option value="">Uncategorized</option>
                              {categories
                                .filter((c) => c !== 'All')
                                .map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              {item.category && !categories.includes(item.category) && (
                                <option value={item.category}>{item.category}</option>
                              )}
                              {!readOnly && <option value="__new__">＋ Create new category…</option>}
                            </select>
                          </div>
                          <div>
                            <label htmlFor={`product-mrp-${item.key}`} className="label">
                              MRP
                            </label>
                            <input
                              id={`product-mrp-${item.key}`}
                              data-product-mrp
                              type="text"
                              value={item.mrp}
                              onChange={(e) => patchItem(item.key, { mrp: e.target.value })}
                              placeholder="e.g. ₹18,000"
                              readOnly={readOnly}
                              className={smallInput()}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label htmlFor={`product-price-${item.key}`} className="label">
                              Selling price
                            </label>
                            <input
                              id={`product-price-${item.key}`}
                              data-product-price
                              type="text"
                              value={item.price}
                              onChange={(e) => patchItem(item.key, { price: e.target.value })}
                              placeholder="e.g. ₹8,999 / year"
                              readOnly={readOnly}
                              className={smallInput()}
                            />
                          </div>
                          <div>
                            <label htmlFor={`product-url-${item.key}`} className="label">
                              Product URL
                            </label>
                            <input
                              id={`product-url-${item.key}`}
                              data-product-url
                              type="url"
                              value={item.productUrl}
                              onChange={(e) => patchItem(item.key, { productUrl: e.target.value })}
                              placeholder="https://example.com/product"
                              readOnly={readOnly}
                              className={smallInput()}
                            />
                          </div>
                        </div>

                        {(item.price.trim() || item.mrp.trim()) && (
                          <div className="flex flex-wrap items-baseline gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                            {item.price.trim() ? (
                              <span className="text-base font-extrabold text-slate-900">{item.price.trim()}</span>
                            ) : (
                              <span className="text-xs text-slate-500">Selling price not set</span>
                            )}
                            {item.mrp.trim() && (
                              <span className="text-xs font-medium text-slate-400 line-through decoration-slate-400">
                                MRP {item.mrp.trim()}
                              </span>
                            )}
                          </div>
                        )}

                        <div>
                          <label htmlFor={`product-details-${item.key}`} className="label">
                            Details
                          </label>
                          <textarea
                            id={`product-details-${item.key}`}
                            rows={3}
                            value={item.details}
                            onChange={(e) => patchItem(item.key, { details: e.target.value })}
                            placeholder="Features, offer or short description"
                            readOnly={readOnly}
                            className="input min-h-[84px] resize-y"
                          />
                        </div>

                        {item.productUrl.trim() && isHttpUrl(item.productUrl) && (
                          <a
                            href={item.productUrl.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex max-w-full items-center gap-1 truncate text-xs font-semibold text-brand-700 hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" /> Open product link
                          </a>
                        )}
                      </div>
                    </article>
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
                <div className="flex flex-wrap items-center gap-2">
                  {items.length > 0 && (
                    <>
                      <button type="button" onClick={() => addProduct()} className="btn-secondary btn-sm">
                        <Plus className="h-4 w-4" /> Add product
                      </button>
                      <button type="button" onClick={() => openCategoryModal(null)} className="btn-secondary btn-sm">
                        <Plus className="h-4 w-4" /> New category
                      </button>
                    </>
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

      {/* Create new category modal */}
      {categoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create new category"
          data-category-modal
        >
          <div className="card w-full max-w-md p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <span className="eyebrow">Product Master</span>
                <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">Create New Category</h2>
              </div>
              <button
                type="button"
                onClick={closeCategoryModal}
                aria-label="Close new category"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {categoryError && (
              <div role="alert" className="alert-error mb-4">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" /> <span>{categoryError}</span>
              </div>
            )}
            <form onSubmit={createCategory} className="space-y-4">
              <div>
                <label htmlFor="new-category-name" className="label">
                  Category name *
                </label>
                <input
                  id="new-category-name"
                  data-category-modal-input
                  type="text"
                  autoFocus
                  value={newCategoryName}
                  onChange={(e) => {
                    setNewCategoryName(e.target.value);
                    setCategoryError('');
                  }}
                  placeholder="e.g. Billing Software, Hardware, AMC Services"
                  className="input"
                />
                <p className="mt-1 text-xs text-slate-500">
                  {categoryModal.targetKey
                    ? 'This category is assigned to the selected product.'
                    : 'A new product draft is added in this category — add its details and save the Product Master to keep it.'}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={closeCategoryModal} className="btn-secondary btn-sm">
                  Cancel
                </button>
                <button type="submit" data-category-modal-save className="btn-primary btn-sm">
                  <Star className="h-4 w-4" /> Create category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
