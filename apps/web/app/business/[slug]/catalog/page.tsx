'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  EMPTY_CATALOG_FILTER,
  filterCatalogProducts,
  formatRate,
  resolveCart,
  useCatalogCart,
  type CatalogFilter,
  type CatalogPayment,
  type CatalogProduct,
  type PublicCatalogPayload,
} from '@/lib/catalog';
import { catalogThemeCssVars, getCatalogTheme } from '@/lib/catalog-themes';
import {
  buildWhatsAppLink,
  normalizeExternalLink,
  publicBusinessPath,
  publicCatalogProductPath,
} from '@/lib/business-profile';

function resolveMedia(url: string): string {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  return url.startsWith('/') ? url : `/${url}`;
}

function initialOf(name: string): string {
  return (name || 'S').trim().charAt(0).toUpperCase() || 'S';
}

interface PlacedOrder {
  id: string;
  orderNo: string;
  orderDate: string;
  status: string;
  customerName: string;
  subtotal: number | null;
  totalItems: number;
  totalQuantity: number;
  items: Array<{
    productIndex: number;
    name: string;
    company: string;
    category: string;
    quantity: number;
    unitPrice: number | null;
    lineTotal: number | null;
  }>;
}

function paymentRows(payment: CatalogPayment | null): Array<{ label: string; value: string }> {
  if (!payment) return [];
  const rows: Array<[string, string | undefined]> = [
    ['Bank name', payment.bankName],
    ['Account holder', payment.accountHolder],
    ['Account number', payment.accountNumber],
    ['IFSC code', payment.ifsc],
    ['Branch', payment.branch],
    ['Google Pay', payment.googlePay],
    ['PhonePe', payment.phonePe],
    ['Paytm', payment.paytm],
  ];
  return rows
    .filter(([, value]) => String(value || '').trim())
    .map(([label, value]) => ({ label, value: String(value).trim() }));
}

export default function PublicCatalogPage() {
  const params = useParams<{ slug: string }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug || '';
  const slug = decodeURIComponent(String(rawSlug || '')).trim();

  const [data, setData] = useState<PublicCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [themeOverride, setThemeOverride] = useState('');
  const [filter, setFilter] = useState<CatalogFilter>({ ...EMPTY_CATALOG_FILTER });
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const [addedId, setAddedId] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '', note: '' });
  const [formError, setFormError] = useState('');
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const cart = useCatalogCart(slug);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/public/catalog/${encodeURIComponent(slug || '')}`, {
        headers: { Accept: 'application/json' },
      });
      const json = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        throw new Error(
          res.status === 404
            ? 'This catalog is not available. Please check the link and try again.'
            : json?.error || `Could not load the catalog (HTTP ${res.status}).`
        );
      }
      setData(json as PublicCatalogPayload);
      document.title = `${json?.business?.name || 'Business'} — Online Catalog`;
    } catch (e: any) {
      setError(e?.message || 'Could not load the catalog.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  // Apply shareable URL parameters (search, category, cart drawer, theme preview).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const qs = new URLSearchParams(window.location.search);
    const q = qs.get('q') || '';
    const category = qs.get('category') || '';
    const company = qs.get('company') || '';
    const theme = (qs.get('theme') || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (theme) setThemeOverride(theme);
    if (q || category || company) {
      setFilter((prev) => ({
        ...prev,
        q: q || prev.q,
        category: category || prev.category,
        company: company || prev.company,
      }));
    }
    if (qs.get('cart') === '1') setCartOpen(true);
  }, [slug]);

  const productList = useMemo(() => data?.products ?? [], [data]);
  const filtered = useMemo(() => filterCatalogProducts(productList, filter), [productList, filter]);
  const resolvedCart = useMemo(() => resolveCart(cart.lines, productList), [cart.lines, productList]);

  const theme = getCatalogTheme(themeOverride || data?.catalog.theme);
  const themeVars = catalogThemeCssVars(theme) as CSSProperties;

  const pricedLines = resolvedCart.filter((line) => line.lineTotal !== null);
  const hasUnpriced = pricedLines.length < resolvedCart.length;
  const estimatedTotal = pricedLines.length
    ? Math.round(pricedLines.reduce((sum, line) => sum + (line.lineTotal as number), 0) * 100) / 100
    : null;

  useEffect(() => {
    if (typeof document !== 'undefined' && data) {
      document.body.style.backgroundColor = theme.vars.page;
    }
    return () => {
      if (typeof document !== 'undefined') document.body.style.backgroundColor = '';
    };
  }, [data, theme.vars.page]);

  const copyText = async (label: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('');
    }
  };

  const addProduct = (product: CatalogProduct, quantity = 1) => {
    cart.add(product.id, quantity);
    setAddedId(product.id);
    window.setTimeout(() => setAddedId(''), 1600);
  };

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!data?.catalog.acceptOrders) {
      setFormError('This catalog is not accepting orders right now.');
      return;
    }
    const name = form.name.trim();
    if (name.length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    const digits = form.phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setFormError('Please enter a valid mobile number with 7 to 15 digits.');
      return;
    }
    if (resolvedCart.length === 0) {
      setFormError('Your cart is empty. Add at least one product before placing the order.');
      return;
    }
    setPlacing(true);
    setFormError('');
    try {
      const res = await fetch(`/api/public/catalog/${encodeURIComponent(slug)}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          customerName: name,
          customerPhone: form.phone.trim(),
          customerEmail: form.email.trim(),
          customerAddress: form.address.trim(),
          note: form.note.trim(),
          items: resolvedCart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
        }),
      });
      const json = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        throw new Error(json?.error || `Could not place the order (HTTP ${res.status}).`);
      }
      setPlaced(json.order as PlacedOrder);
      setCheckoutOpen(false);
      setCartOpen(false);
      setForm({ name: '', phone: '', email: '', address: '', note: '' });
      cart.clear();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      setFormError(e?.message || 'Could not place the order. Please try again.');
    } finally {
      setPlacing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="text-center">
          <Loader2 className="mx-auto h-9 w-9 animate-spin text-indigo-600" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading catalog...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Catalog unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{error || 'This catalog could not be found.'}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
            >
              <RefreshCw className="h-4 w-4" /> Try again
            </button>
            <Link
              href={`/business/${encodeURIComponent(slug)}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" /> Business page
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const biz = data.business;
  const profilePath = publicBusinessPath(data.slug || slug);
  const logo = biz.logoUrl ? resolveMedia(biz.logoUrl) : '';
  const waLink = biz.whatsapp
    ? buildWhatsAppLink(biz.whatsapp, `Hello ${biz.name}, I have a question about your catalog.`)
    : '';
  const website = /^https?:\/\//i.test(biz.website || '') ? biz.website : normalizeExternalLink(biz.website || '');
  const pay = data.payment;
  const payRows = paymentRows(pay);
  const upiId = String(pay?.upiId || '').trim();
  const upiName = String(pay?.upiName || '').trim() || biz.name;
  const upiLink = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}${
        estimatedTotal ? `&am=${encodeURIComponent(String(estimatedTotal))}&cu=INR` : ''
      }`
    : '';
  const filterActive = Boolean(
    filter.q.trim() ||
      filter.category ||
      filter.company ||
      filter.minRate.trim() ||
      filter.maxRate.trim() ||
      filter.sort !== 'relevance'
  );
  const style = theme.style;
  const gridClass =
    style === 'list'
      ? 'grid grid-cols-1 gap-4'
      : style === 'magazine'
        ? 'grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3'
        : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
  const cartTotalQty = cart.quantity;

  // -------------------------------------------------------------------------
  // Order success screen
  // -------------------------------------------------------------------------
  if (placed) {
    return (
      <div className={`cat-root ${theme.dark ? 'dark' : ''}`} data-catalog-theme={theme.id} style={themeVars}>
        <header className="cat-header border-b border-white/10">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <Link href={profilePath} className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-sm font-extrabold">
                {initialOf(biz.name)}
              </span>
              <span className="truncate text-sm font-bold">{biz.name}</span>
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <div className="cat-card p-6 sm:p-8" data-order-success>
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <div>
                <h1 className="text-xl font-extrabold sm:text-2xl">Order placed successfully</h1>
                <p className="cat-muted mt-0.5 text-sm">
                  Thank you, {placed.customerName}. {biz.name} will contact you on your mobile number.
                </p>
              </div>
            </div>

            <dl className="mt-6 grid gap-3 rounded-xl p-4 sm:grid-cols-3 cat-soft" data-order-success-meta>
              <div>
                <dt className="cat-muted text-[11px] font-bold uppercase tracking-wider">Order number</dt>
                <dd className="mt-0.5 break-all font-mono text-sm font-bold" data-order-number>
                  {placed.orderNo}
                </dd>
              </div>
              <div>
                <dt className="cat-muted text-[11px] font-bold uppercase tracking-wider">Status</dt>
                <dd className="mt-0.5 text-sm font-bold">Pending confirmation</dd>
              </div>
              <div>
                <dt className="cat-muted text-[11px] font-bold uppercase tracking-wider">Items</dt>
                <dd className="mt-0.5 text-sm font-bold">
                  {placed.totalQuantity} unit{placed.totalQuantity === 1 ? '' : 's'} · {placed.totalItems} product
                  {placed.totalItems === 1 ? '' : 's'}
                </dd>
              </div>
            </dl>

            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead>
                  <tr className="cat-muted border-b text-[11px] uppercase tracking-wider cat-line">
                    <th className="py-2 pr-3 font-bold">Product</th>
                    <th className="py-2 pr-3 text-right font-bold">Qty</th>
                    <th className="py-2 text-right font-bold">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {placed.items.map((item) => (
                    <tr key={`${item.productIndex}-${item.name}`} className="border-b cat-line">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold">{item.name}</p>
                        {item.company && <p className="cat-muted text-xs">{item.company}</p>}
                      </td>
                      <td className="py-2.5 pr-3 text-right">{item.quantity}</td>
                      <td className="py-2.5 text-right font-semibold">
                        {item.lineTotal !== null ? formatRate(item.lineTotal) : 'To be confirmed'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="py-3 pr-3 font-bold" colSpan={2}>
                      Estimated total
                    </td>
                    <td className="cat-price py-3 text-right text-base font-extrabold">
                      {placed.subtotal !== null ? formatRate(placed.subtotal) : 'To be confirmed'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {pay && upiId && data.catalog.showPaymentLink && (
              <div className="mt-5 rounded-xl border border-dashed p-4 cat-line">
                <p className="text-sm font-bold">Pay {placed.subtotal !== null ? formatRate(placed.subtotal) : ''} via UPI</p>
                <p className="cat-muted mt-1 text-xs">
                  UPI ID: <span className="font-mono font-semibold">{upiId}</span> ({upiName})
                </p>
                <a
                  href={`upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}${
                    placed.subtotal !== null ? `&am=${encodeURIComponent(String(placed.subtotal))}&cu=INR` : ''
                  }`}
                  className="cat-btn-primary mt-3 inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold"
                >
                  Pay via UPI App
                </a>
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPlaced(null)}
                className="cat-btn-primary inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold"
              >
                <Store className="h-4 w-4" /> Continue shopping
              </button>
              <Link
                href={profilePath}
                className="cat-btn-outline inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold"
              >
                <ArrowLeft className="h-4 w-4" /> Business profile
              </Link>
              {waLink && (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cat-btn-outline inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold"
                >
                  Chat on WhatsApp
                </a>
              )}
            </div>
            <p className="cat-muted mt-4 text-xs leading-relaxed">
              Keep your order number <span className="font-mono font-semibold">{placed.orderNo}</span> for reference. The
              final amount is confirmed by the seller after reviewing your order.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div
      className={`cat-root ${theme.dark ? 'dark' : ''}`}
      data-catalog-theme={theme.id}
      data-catalog-style={style}
      style={themeVars}
    >
      {/* HEADER */}
      <header className="cat-header sticky top-0 z-30 border-b border-white/10 shadow-sm" data-catalog-header>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href={data.catalog.showProfileLink ? profilePath : `#top`} className="flex min-w-0 items-center gap-2.5">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={biz.name} className="h-10 w-10 shrink-0 rounded-xl object-cover ring-2 ring-white/20" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-base font-extrabold ring-1 ring-white/20">
                {initialOf(biz.name)}
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold leading-tight sm:text-base">{biz.name}</span>
              <span className="block truncate text-[11px] font-medium leading-tight opacity-75">
                {biz.category || biz.type || 'Online Catalog'}
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            {data.catalog.showProfileLink && (
              <Link
                href={profilePath}
                data-catalog-profile-link
                className="hidden h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-semibold ring-1 ring-white/20 transition hover:bg-white/20 sm:inline-flex"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Business Profile
              </Link>
            )}
            {pay && data.catalog.showPaymentLink && (
              <a
                href="#payment"
                className="hidden h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-semibold ring-1 ring-white/20 transition hover:bg-white/20 sm:inline-flex"
              >
                Payment
              </a>
            )}
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              data-catalog-cart-open
              aria-label={`Open cart (${cartTotalQty} items)`}
              className="cat-btn-primary relative inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-bold shadow-sm transition sm:px-4"
            >
              <ShoppingCart className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              <span
                className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-black/20 px-1.5 py-0.5 text-[11px] font-extrabold"
                data-catalog-cart-count
              >
                {cartTotalQty}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* HERO / SEARCH */}
      <section id="top" className="border-b cat-line" style={{ backgroundColor: 'var(--cat-soft)' }}>
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 max-w-2xl">
              <p className="cat-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
                <ShoppingCart className="h-3 w-3" /> Online Catalog
              </p>
              <h1 className="mt-3 text-2xl font-black leading-tight tracking-tight sm:text-4xl" data-catalog-title>
                {data.catalog.heading || `${biz.name} Online Catalog`}
              </h1>
              <p className="cat-muted mt-2 text-sm leading-relaxed sm:text-base">
                {biz.about
                  ? biz.about.length > 220
                    ? `${biz.about.slice(0, 220)}...`
                    : biz.about
                  : `Browse products from ${biz.name}, add items to your cart and place your order online.`}
              </p>
              <div className="cat-muted mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Package className="h-3.5 w-3.5" /> {data.meta.total} product{data.meta.total === 1 ? '' : 's'}
                </span>
                {data.meta.categories.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Store className="h-3.5 w-3.5" /> {data.meta.categories.length} categor
                    {data.meta.categories.length === 1 ? 'y' : 'ies'}
                  </span>
                )}
                {biz.location && <span>{biz.location}</span>}
                {data.catalog.acceptOrders ? (
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" /> Online ordering open
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5" /> Ordering is currently closed
                  </span>
                )}
              </div>
            </div>
            <div className="w-full lg:max-w-md">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 opacity-55" />
                <input
                  type="search"
                  value={filter.q}
                  onChange={(event) => setFilter((prev) => ({ ...prev, q: event.target.value }))}
                  placeholder="Search by product name, company, category or rate"
                  aria-label="Search catalog"
                  data-catalog-search
                  className="cat-input h-12 w-full rounded-xl pl-10 pr-3 text-sm shadow-sm"
                />
              </div>
              <p className="cat-muted mt-1.5 text-[11px]">
                Try a product name, a company like &quot;Marg&quot;, a category or a rate like 5000.
              </p>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {/* SHOP BY TYPE (ecommerce type links) */}
        {data.catalog.showTypeLinks && data.meta.categories.length > 0 && (
          <section className="mb-5" data-catalog-type-links>
            <p className="cat-muted mb-2 text-[11px] font-bold uppercase tracking-[0.16em]">Shop by type</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, category: '' }))}
                data-active={!filter.category}
                data-catalog-category=""
                className="cat-btn-outline inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition"
              >
                All Products
              </button>
              {data.meta.categories.map((category) => {
                const active = filter.category === category.value;
                return (
                  <button
                    key={category.value}
                    type="button"
                    onClick={() => setFilter((prev) => ({ ...prev, category: active ? '' : category.value }))}
                    data-active={active}
                    data-catalog-category={category.value}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition ${
                      active ? 'cat-btn-primary shadow-sm' : 'cat-btn-outline'
                    }`}
                  >
                    {category.value}
                    <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-extrabold">{category.count}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* FILTER BAR */}
        <section className="cat-card mb-6 p-4 sm:p-5" data-catalog-filters>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {!data.catalog.showTypeLinks && (
              <select
                value={filter.category}
                onChange={(event) => setFilter((prev) => ({ ...prev, category: event.target.value }))}
                aria-label="Filter by category"
                data-catalog-category-select
                className="cat-input h-10 rounded-xl px-3 text-sm"
              >
                <option value="">All categories</option>
                {data.meta.categories.map((category) => (
                  <option key={category.value} value={category.value}>
                    {category.value} ({category.count})
                  </option>
                ))}
              </select>
            )}
            <select
              value={filter.company}
              onChange={(event) => setFilter((prev) => ({ ...prev, company: event.target.value }))}
              aria-label="Filter by company"
              data-catalog-company
              className="cat-input h-10 rounded-xl px-3 text-sm"
            >
              <option value="">All companies</option>
              {data.meta.companies.map((company) => (
                <option key={company.value} value={company.value}>
                  {company.value} ({company.count})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              inputMode="decimal"
              value={filter.minRate}
              onChange={(event) => setFilter((prev) => ({ ...prev, minRate: event.target.value }))}
              placeholder="Min rate (₹)"
              aria-label="Minimum rate"
              data-catalog-min-rate
              className="cat-input h-10 rounded-xl px-3 text-sm"
            />
            <input
              type="number"
              min={0}
              inputMode="decimal"
              value={filter.maxRate}
              onChange={(event) => setFilter((prev) => ({ ...prev, maxRate: event.target.value }))}
              placeholder="Max rate (₹)"
              aria-label="Maximum rate"
              data-catalog-max-rate
              className="cat-input h-10 rounded-xl px-3 text-sm"
            />
            <select
              value={filter.sort}
              onChange={(event) => setFilter((prev) => ({ ...prev, sort: event.target.value as CatalogFilter['sort'] }))}
              aria-label="Sort products"
              data-catalog-sort
              className="cat-input h-10 rounded-xl px-3 text-sm"
            >
              <option value="relevance">Sort: Default</option>
              <option value="name">Name (A–Z)</option>
              <option value="rate-asc">Rate (low to high)</option>
              <option value="rate-desc">Rate (high to low)</option>
              <option value="company">Company (A–Z)</option>
            </select>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="cat-muted text-xs font-semibold" data-catalog-count>
              Showing {filtered.length} of {productList.length} product{productList.length === 1 ? '' : 's'}
              {filter.category ? ` in ${filter.category}` : ''}
            </p>
            {filterActive && (
              <button
                type="button"
                onClick={() => setFilter({ ...EMPTY_CATALOG_FILTER })}
                data-catalog-clear
                className="cat-btn-outline inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold"
              >
                <X className="h-3.5 w-3.5" /> Clear filters
              </button>
            )}
          </div>
        </section>

        {/* PRODUCT GRID / LIST */}
        {productList.length === 0 ? (
          <div className="cat-card p-10 text-center" data-catalog-empty>
            <Package className="mx-auto h-10 w-10 opacity-35" />
            <h2 className="mt-3 text-lg font-bold">No products in this catalog yet</h2>
            <p className="cat-muted mt-1 text-sm">
              {biz.name} has not added any products to the online catalog. Please check back soon.
            </p>
            <Link href={profilePath} className="cat-btn-primary mt-4 inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold">
              <ArrowLeft className="h-4 w-4" /> Visit business profile
            </Link>
          </div>
        ) : filtered.length === 0 ? (
          <div className="cat-card p-10 text-center" data-catalog-empty>
            <Search className="mx-auto h-9 w-9 opacity-35" />
            <h2 className="mt-3 text-lg font-bold">No products match your search</h2>
            <p className="cat-muted mt-1 text-sm">Try a different name, company, category or rate range.</p>
            <button
              type="button"
              onClick={() => setFilter({ ...EMPTY_CATALOG_FILTER })}
              className="cat-btn-primary mt-4 inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold"
            >
              Show all products
            </button>
          </div>
        ) : (
          <div className={gridClass} data-catalog-grid>
            {filtered.map((product) => {
              const photos = (product.photos.length ? product.photos : [product.photoUrl]).map(resolveMedia).filter(Boolean);
              const photo = photos[0] || '';
              const href = publicCatalogProductPath(data.slug || slug, product.id);
              const discount =
                product.rate !== null && product.mrpValue !== null && product.mrpValue > product.rate
                  ? Math.round((1 - product.rate / product.mrpValue) * 100)
                  : 0;
              const isList = style === 'list';
              const added = addedId === product.id;
              return (
                <article
                  key={product.id}
                  className={`cat-card group flex overflow-hidden shadow-sm transition hover:shadow-md ${
                    isList ? 'flex-col sm:flex-row' : 'flex-col'
                  }`}
                  data-catalog-product-card
                  data-product-id={product.id}
                >
                  <Link href={href} className={`relative block overflow-hidden cat-soft ${isList ? 'sm:w-60 sm:shrink-0' : ''}`}>
                    <div className="relative aspect-[4/3] w-full">
                      {photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photo}
                          alt={product.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Package className="h-10 w-10 opacity-30" />
                        </div>
                      )}
                      {product.category && (
                        <span className="cat-chip absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide shadow-sm">
                          {product.category}
                        </span>
                      )}
                      {discount > 0 && (
                        <span className="cat-badge absolute right-3 top-3 rounded-full px-2 py-1 text-[11px] font-extrabold shadow-sm">
                          {discount}% OFF
                        </span>
                      )}
                    </div>
                  </Link>
                  <div className="flex flex-1 flex-col p-4">
                    {product.company && (
                      <p className="cat-muted text-[11px] font-bold uppercase tracking-wider" data-product-company>
                        {product.company}
                      </p>
                    )}
                    <h2 className="mt-0.5 text-base font-bold leading-snug">
                      <Link href={href} className="hover:underline" data-product-name-link>
                        {product.name}
                      </Link>
                    </h2>
                    {product.details && (
                      <p className="cat-muted mt-1.5 line-clamp-2 whitespace-pre-line text-sm leading-relaxed">{product.details}</p>
                    )}
                    <div className="mt-3 flex flex-wrap items-baseline gap-2">
                      {product.rate !== null ? (
                        <span className="cat-price text-lg font-extrabold" data-product-rate>
                          {formatRate(product.rate)}
                        </span>
                      ) : product.price ? (
                        <span className="cat-price text-base font-extrabold" data-product-rate>
                          {product.price}
                        </span>
                      ) : (
                        <span className="cat-muted text-sm font-semibold">Rate on request</span>
                      )}
                      {product.mrpValue !== null && product.rate !== null && product.mrpValue > product.rate && (
                        <span className="cat-muted text-sm font-medium line-through" data-product-mrp>
                          MRP {formatRate(product.mrpValue)}
                        </span>
                      )}
                    </div>
                    <div className="flex-1" />
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!data.catalog.acceptOrders}
                        onClick={() => addProduct(product, 1)}
                        data-add-to-cart
                        className="cat-btn-primary inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {added ? <Check className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
                        {added ? 'Added' : 'Add to Cart'}
                      </button>
                      <Link
                        href={href}
                        data-view-product
                        className="cat-btn-outline inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-bold transition"
                      >
                        View
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* PAYMENT DETAILS */}
        {pay && data.catalog.showPaymentLink && (
          <section id="payment" className="mt-10 scroll-mt-24" data-catalog-payment>
            <div className="cat-card p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold">Payment Details</h2>
                  <p className="cat-muted mt-0.5 text-sm">Pay using UPI or bank transfer after confirming your order.</p>
                </div>
                <ShieldCheck className="h-5 w-5 shrink-0 opacity-60" />
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                {upiId && (
                  <div className="rounded-xl border border-dashed p-4 cat-line cat-soft">
                    <p className="cat-muted text-[11px] font-bold uppercase tracking-wider">UPI ID</p>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <p className="break-all text-lg font-extrabold tracking-tight">{upiId}</p>
                      <button
                        type="button"
                        onClick={() => void copyText('upi', upiId)}
                        className="cat-btn-outline inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold"
                      >
                        {copied === 'upi' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied === 'upi' ? 'Copied' : 'Copy UPI ID'}
                      </button>
                    </div>
                    <p className="cat-muted mt-1.5 text-sm">Account name: {upiName}</p>
                    {upiLink && (
                      <a
                        href={upiLink}
                        className="cat-btn-primary mt-3 inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold"
                      >
                        <ShieldCheck className="h-4 w-4" /> Pay via UPI App
                        {estimatedTotal ? ` (${formatRate(estimatedTotal)})` : ''}
                      </a>
                    )}
                  </div>
                )}
                {payRows.length > 0 && (
                  <div className="rounded-xl border p-4 cat-line">
                    <p className="cat-muted text-[11px] font-bold uppercase tracking-wider">Bank / Wallet Details</p>
                    <dl className="mt-2 divide-y cat-line">
                      {payRows.map((row) => (
                        <div key={row.label} className="flex items-start justify-between gap-4 py-2 text-sm">
                          <dt className="cat-muted">{row.label}</dt>
                          <dd className="break-all text-right font-semibold">{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </div>
              {pay.note && <p className="cat-muted mt-4 text-xs leading-relaxed">{pay.note}</p>}
            </div>
          </section>
        )}
      </main>

      {/* FOOTER */}
      <footer className="border-t cat-line" style={{ backgroundColor: 'var(--cat-surface)' }}>
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-center text-xs sm:flex-row sm:px-6 sm:text-left">
          <div>
            <p className="font-bold">
              {biz.name} · Online Catalog
            </p>
            <p className="cat-muted mt-0.5">
              {[biz.type || biz.category, biz.address || biz.location].filter(Boolean).join(' · ') || 'India'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 font-semibold">
            {data.catalog.showProfileLink && (
              <Link href={profilePath} className="inline-flex items-center gap-1 hover:underline">
                <Store className="h-3.5 w-3.5" /> Business Profile
              </Link>
            )}
            {biz.mobile && (
              <a href={`tel:${biz.mobile.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 hover:underline">
                Call {biz.mobile}
              </a>
            )}
            {website && (
              <a href={website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
                Website
              </a>
            )}
            {data.catalog.showPaymentLink && pay && (
              <a href="#payment" className="inline-flex items-center gap-1 hover:underline">
                Payment
              </a>
            )}
          </div>
        </div>
      </footer>

      {/* MOBILE STICKY CART BAR */}
      {cartTotalQty > 0 && !cartOpen && !checkoutOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t p-3 cat-line sm:hidden" style={{ backgroundColor: 'var(--cat-surface)' }}>
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="cat-btn-primary flex h-11 w-full items-center justify-between rounded-xl px-4 text-sm font-bold shadow-lg"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" /> {cartTotalQty} item{cartTotalQty === 1 ? '' : 's'} in cart
            </span>
            <span>View Cart {estimatedTotal !== null ? `· ${formatRate(estimatedTotal)}` : ''}</span>
          </button>
        </div>
      )}

      {/* CART DRAWER */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping cart">
          <button
            type="button"
            aria-label="Close cart"
            onClick={() => setCartOpen(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <aside
            className="cat-root relative flex h-full w-full max-w-md flex-col shadow-2xl"
            style={{ ...themeVars, minHeight: 0 }}
            data-cart-drawer
          >
            <div className="flex items-center justify-between border-b px-4 py-4 cat-line">
              <div>
                <h2 className="text-base font-extrabold">Your Cart</h2>
                <p className="cat-muted text-xs">
                  {cartTotalQty} item{cartTotalQty === 1 ? '' : 's'} from {biz.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
                className="cat-btn-outline inline-flex h-9 w-9 items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" data-cart-lines>
              {resolvedCart.length === 0 ? (
                <div className="py-12 text-center">
                  <ShoppingCart className="mx-auto h-9 w-9 opacity-30" />
                  <p className="mt-3 text-sm font-bold">Your cart is empty</p>
                  <p className="cat-muted mt-1 text-xs">Add products from the catalog to place an order.</p>
                  <button
                    type="button"
                    onClick={() => setCartOpen(false)}
                    className="cat-btn-primary mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-bold"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Browse products
                  </button>
                </div>
              ) : (
                resolvedCart.map(({ product, quantity, lineTotal }) => {
                  const photo = resolveMedia(product.photoUrl || product.photos[0] || '');
                  return (
                    <div key={product.id} className="cat-card flex gap-3 p-3" data-cart-line data-product-id={product.id}>
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg cat-soft">
                        {photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={photo} alt={product.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <Package className="h-6 w-6 opacity-30" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">{product.name}</p>
                            {product.company && <p className="cat-muted truncate text-[11px] font-semibold">{product.company}</p>}
                          </div>
                          <button
                            type="button"
                            onClick={() => cart.remove(product.id)}
                            aria-label={`Remove ${product.name} from cart`}
                            data-cart-remove
                            className="cat-muted shrink-0 rounded-md p-1 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="cat-btn-outline inline-flex items-center rounded-lg">
                            <button
                              type="button"
                              onClick={() => cart.setQuantity(product.id, quantity - 1)}
                              aria-label={`Decrease quantity of ${product.name}`}
                              data-cart-qty-decrease
                              className="inline-flex h-8 w-8 items-center justify-center rounded-l-lg"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="inline-flex h-8 min-w-[2rem] items-center justify-center px-1 text-sm font-bold" data-cart-qty>
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => cart.setQuantity(product.id, quantity + 1)}
                              aria-label={`Increase quantity of ${product.name}`}
                              data-cart-qty-increase
                              className="inline-flex h-8 w-8 items-center justify-center rounded-r-lg"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="cat-price text-sm font-extrabold">
                            {lineTotal !== null ? formatRate(lineTotal) : 'Rate on request'}
                          </p>
                        </div>
                        {product.rate !== null && (
                          <p className="cat-muted mt-1 text-[11px]">{formatRate(product.rate)} each</p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {resolvedCart.length > 0 && (
              <div className="space-y-3 border-t px-4 py-4 cat-line" style={{ backgroundColor: 'var(--cat-surface)' }}>
                <div className="flex items-center justify-between text-sm">
                  <span className="cat-muted font-semibold">Estimated total</span>
                  <span className="cat-price text-lg font-extrabold" data-cart-total>
                    {estimatedTotal !== null ? formatRate(estimatedTotal) : 'To be confirmed'}
                  </span>
                </div>
                {hasUnpriced && (
                  <p className="cat-muted text-[11px] leading-relaxed">
                    Some items do not have a listed rate. The seller will confirm their price after reviewing your order.
                  </p>
                )}
                {!data.catalog.acceptOrders ? (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                    Online ordering is currently closed for this catalog. Please contact {biz.name} directly.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCheckoutOpen(true)}
                    data-cart-checkout
                    className="cat-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-extrabold shadow-sm"
                  >
                    Proceed to Checkout
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    cart.clear();
                    setCartOpen(false);
                  }}
                  className="cat-muted w-full text-center text-xs font-semibold hover:underline"
                >
                  Clear cart
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* CHECKOUT MODAL */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px] sm:items-center" role="dialog" aria-modal="true" aria-label="Checkout">
          <div className="cat-root my-6 w-full max-w-lg rounded-2xl shadow-2xl" style={{ ...themeVars, minHeight: 0 }} data-checkout-modal>
            <div className="flex items-center justify-between border-b px-5 py-4 cat-line">
              <div>
                <h2 className="text-base font-extrabold">Checkout</h2>
                <p className="cat-muted text-xs">Enter your name and mobile number to place the order.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCheckoutOpen(false);
                  setFormError('');
                }}
                aria-label="Close checkout"
                className="cat-btn-outline inline-flex h-9 w-9 items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={submitOrder} noValidate className="space-y-4 px-5 py-5">
              <div className="rounded-xl p-3 cat-soft" data-checkout-summary>
                <p className="text-xs font-bold uppercase tracking-wider cat-muted">Order summary</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {resolvedCart.map(({ product, quantity, lineTotal }) => (
                    <li key={product.id} className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="font-semibold">{product.name}</span>
                        {product.company ? <span className="cat-muted"> · {product.company}</span> : null}
                        <span className="cat-muted"> × {quantity}</span>
                      </span>
                      <span className="shrink-0 font-bold">
                        {lineTotal !== null ? formatRate(lineTotal) : 'On request'}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex items-center justify-between border-t pt-2 text-sm cat-line">
                  <span className="font-bold">Estimated total</span>
                  <span className="cat-price font-extrabold">{estimatedTotal !== null ? formatRate(estimatedTotal) : 'To be confirmed'}</span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-1">
                  <span className="mb-1 block text-xs font-bold">
                    Full name <span className="text-red-500">*</span>
                  </span>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                    placeholder="e.g. Aarav Sharma"
                    autoComplete="name"
                    required
                    data-checkout-name
                    className="cat-input h-10 w-full rounded-xl px-3 text-sm outline-none"
                  />
                </label>
                <label className="block sm:col-span-1">
                  <span className="mb-1 block text-xs font-bold">
                    Mobile number <span className="text-red-500">*</span>
                  </span>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))}
                    placeholder="e.g. 98765 43210"
                    autoComplete="tel"
                    inputMode="tel"
                    required
                    data-checkout-phone
                    className="cat-input h-10 w-full rounded-xl px-3 text-sm outline-none"
                  />
                </label>
                <label className="block sm:col-span-1">
                  <span className="mb-1 block text-xs font-bold">Email (optional)</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
                    placeholder="you@example.com"
                    autoComplete="email"
                    data-checkout-email
                    className="cat-input h-10 w-full rounded-xl px-3 text-sm outline-none"
                  />
                </label>
                <label className="block sm:col-span-1">
                  <span className="mb-1 block text-xs font-bold">Delivery address (optional)</span>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(event) => setForm((prev) => ({ ...prev, address: event.target.value }))}
                    placeholder="House, street, city"
                    autoComplete="street-address"
                    data-checkout-address
                    className="cat-input h-10 w-full rounded-xl px-3 text-sm outline-none"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-bold">Note for the seller (optional)</span>
                  <textarea
                    value={form.note}
                    onChange={(event) => setForm((prev) => ({ ...prev, note: event.target.value }))}
                    rows={2}
                    maxLength={500}
                    placeholder="Any special instruction, delivery preference or preferred call time"
                    data-checkout-note
                    className="cat-input w-full rounded-xl px-3 py-2 text-sm outline-none"
                  />
                </label>
              </div>

              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700" role="alert" data-checkout-error>
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {formError}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutOpen(false);
                    setFormError('');
                  }}
                  className="cat-btn-outline inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-bold"
                >
                  Back to cart
                </button>
                <button
                  type="submit"
                  disabled={placing || resolvedCart.length === 0 || !data.catalog.acceptOrders}
                  data-checkout-submit
                  className="cat-btn-primary inline-flex h-10 items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {placing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
                  {placing ? 'Placing order...' : 'Place Order'}
                </button>
              </div>
              <p className="cat-muted text-center text-[11px] leading-relaxed">
                No online payment is collected here. {biz.name} will confirm the order and share payment details.
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
