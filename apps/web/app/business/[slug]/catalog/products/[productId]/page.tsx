'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  Loader2,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
} from 'lucide-react';
import {
  formatRate,
  useCatalogCart,
  type CatalogProduct,
  type CatalogProductPagePayload,
} from '@/lib/catalog';
import { catalogThemeCssVars, getCatalogTheme } from '@/lib/catalog-themes';
import {
  buildWhatsAppLink,
  publicBusinessPath,
  publicCatalogPath,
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

export default function PublicCatalogProductPage() {
  const params = useParams<{ slug: string; productId: string }>();
  const router = useRouter();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug || '';
  const rawProductId = Array.isArray(params?.productId) ? params.productId[0] : params?.productId || '';
  const slug = decodeURIComponent(String(rawSlug || '')).trim();
  const productId = decodeURIComponent(String(rawProductId || '')).trim();

  const [data, setData] = useState<CatalogProductPagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [themeOverride, setThemeOverride] = useState('');
  const [activePhoto, setActivePhoto] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [addedRelatedId, setAddedRelatedId] = useState('');
  const cart = useCatalogCart(slug);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(
        `/api/public/catalog/${encodeURIComponent(slug || '')}/products/${encodeURIComponent(productId || '')}`,
        { headers: { Accept: 'application/json' } }
      );
      const json = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        throw new Error(
          res.status === 404
            ? 'This product is not available in the catalog. It may have been removed.'
            : json?.error || `Could not load the product (HTTP ${res.status}).`
        );
      }
      setData(json as CatalogProductPagePayload);
      setActivePhoto(0);
      setQuantity(1);
      document.title = `${json?.product?.name || 'Product'} — ${json?.business?.name || 'Catalog'}`;
    } catch (e: any) {
      setError(e?.message || 'Could not load the product.');
    } finally {
      setLoading(false);
    }
  }, [slug, productId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const qs = new URLSearchParams(window.location.search);
    const theme = (qs.get('theme') || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (theme) setThemeOverride(theme);
  }, [slug, productId]);

  const theme = getCatalogTheme(themeOverride || data?.catalog.theme);
  const themeVars = catalogThemeCssVars(theme) as CSSProperties;

  useEffect(() => {
    if (typeof document !== 'undefined' && data) {
      document.body.style.backgroundColor = theme.vars.page;
    }
    return () => {
      if (typeof document !== 'undefined') document.body.style.backgroundColor = '';
    };
  }, [data, theme.vars.page]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="text-center">
          <Loader2 className="mx-auto h-9 w-9 animate-spin text-indigo-600" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading product...</p>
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
          <h1 className="text-lg font-bold text-slate-900">Product unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{error || 'This product could not be found.'}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              href={publicCatalogPath(slug)}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" /> Back to catalog
            </Link>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" /> Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const biz = data.business;
  const product = data.product;
  const catalogPath = publicCatalogPath(data.slug || slug);
  const profilePath = publicBusinessPath(data.slug || slug);
  const logo = biz.logoUrl ? resolveMedia(biz.logoUrl) : '';
  const photos = (product.photos.length ? product.photos : [product.photoUrl]).map(resolveMedia).filter(Boolean);
  const safeIndex = photos.length ? Math.min(activePhoto, photos.length - 1) : 0;
  const mainPhoto = photos[safeIndex] || '';
  const discount =
    product.rate !== null && product.mrpValue !== null && product.mrpValue > product.rate
      ? Math.round((1 - product.rate / product.mrpValue) * 100)
      : 0;
  const canOrder = data.catalog.acceptOrders;
  const waLink = biz.whatsapp
    ? buildWhatsAppLink(biz.whatsapp, `Hello ${biz.name}, I am interested in ${product.name}. Please share details.`)
    : '';
  const hasPayment = Boolean(data.payment && data.catalog.showPaymentLink);
  const relatedHref = (item: CatalogProduct) => publicCatalogProductPath(data.slug || slug, item.id);

  const addToCart = (qty: number) => {
    if (!canOrder) return;
    cart.add(product.id, qty);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1800);
  };

  return (
    <div
      className={`cat-root ${theme.dark ? 'dark' : ''}`}
      data-catalog-theme={theme.id}
      data-catalog-product-page
      data-product-id={product.id}
      style={themeVars}
    >
      {/* HEADER */}
      <header className="cat-header border-b border-white/10 shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href={data.catalog.showProfileLink ? profilePath : catalogPath} className="flex min-w-0 items-center gap-2.5">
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
              <span className="block truncate text-[11px] font-medium leading-tight opacity-75">Online Catalog</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href={catalogPath}
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-semibold ring-1 ring-white/20 transition hover:bg-white/20 sm:inline-flex"
            >
              <Store className="h-3.5 w-3.5" /> Catalog
            </Link>
            {data.catalog.showProfileLink && (
              <Link
                href={profilePath}
                className="hidden h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-semibold ring-1 ring-white/20 transition hover:bg-white/20 md:inline-flex"
              >
                Business Profile
              </Link>
            )}
            <Link
              href={`${catalogPath}?cart=1`}
              aria-label={`Open cart (${cart.quantity} items)`}
              data-product-cart-link
              className="cat-btn-primary relative inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-bold shadow-sm transition sm:px-4"
            >
              <ShoppingCart className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              <span
                className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-black/20 px-1.5 py-0.5 text-[11px] font-extrabold"
                data-product-cart-count
              >
                {cart.quantity}
              </span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {/* BREADCRUMB */}
        <nav aria-label="Breadcrumb" className="cat-muted mb-5 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <Link href={catalogPath} className="hover:underline">
            Catalog
          </Link>
          {product.category && (
            <>
              <ChevronRight className="h-3.5 w-3.5" />
              <Link href={`${catalogPath}?category=${encodeURIComponent(product.category)}`} className="hover:underline">
                {product.category}
              </Link>
            </>
          )}
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="cat-muted truncate opacity-80">{product.name}</span>
        </nav>

        <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
          {/* GALLERY */}
          <section aria-label="Product photos" data-product-gallery>
            <div className="cat-card overflow-hidden">
              <div className="relative aspect-[4/3] w-full cat-soft">
                {mainPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mainPhoto}
                    alt={`${product.name} photo ${safeIndex + 1}`}
                    data-product-main-photo
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Package className="h-14 w-14 opacity-30" />
                  </div>
                )}
                {product.category && (
                  <span className="cat-chip absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide shadow-sm">
                    {product.category}
                  </span>
                )}
                {discount > 0 && (
                  <span className="cat-badge absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-extrabold shadow-sm">
                    {discount}% OFF
                  </span>
                )}
                {photos.length > 1 && (
                  <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
                    {safeIndex + 1}/{photos.length}
                  </span>
                )}
              </div>
            </div>
            {photos.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1" data-product-thumbs>
                {photos.map((photo, idx) => (
                  <button
                    key={`${photo}-${idx}`}
                    type="button"
                    onClick={() => setActivePhoto(idx)}
                    aria-label={`Show photo ${idx + 1} of ${product.name}`}
                    aria-pressed={idx === safeIndex}
                    className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition"
                    style={{ borderColor: idx === safeIndex ? 'var(--cat-accent)' : 'var(--cat-line)' }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* INFO */}
          <section aria-label="Product details" data-product-info>
            {product.company && (
              <p className="cat-muted text-xs font-bold uppercase tracking-[0.16em]" data-product-company>
                {product.company}
              </p>
            )}
            <h1 className="mt-1 text-2xl font-black leading-tight tracking-tight sm:text-3xl" data-product-name>
              {product.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {product.category && (
                <Link
                  href={`${catalogPath}?category=${encodeURIComponent(product.category)}`}
                  className="cat-chip inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold hover:underline"
                >
                  {product.category}
                </Link>
              )}
              {product.company && (
                <Link
                  href={`${catalogPath}?company=${encodeURIComponent(product.company)}`}
                  className="cat-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold hover:underline"
                >
                  <ShieldCheck className="h-3 w-3" /> {product.company}
                </Link>
              )}
            </div>

            <div className="cat-card mt-5 p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline gap-3">
                {product.rate !== null ? (
                  <span className="cat-price text-3xl font-black tracking-tight" data-product-rate>
                    {formatRate(product.rate)}
                  </span>
                ) : product.price ? (
                  <span className="cat-price text-2xl font-black" data-product-rate>
                    {product.price}
                  </span>
                ) : (
                  <span className="cat-muted text-lg font-bold">Rate on request</span>
                )}
                {product.mrpValue !== null && product.rate !== null && product.mrpValue > product.rate && (
                  <span className="cat-muted text-base font-medium line-through" data-product-mrp>
                    MRP {formatRate(product.mrpValue)}
                  </span>
                )}
                {discount > 0 && (
                  <span className="cat-badge rounded-full px-2 py-0.5 text-[11px] font-extrabold">Save {discount}%</span>
                )}
              </div>
              <p className="cat-muted mt-1 text-xs">Price shown in INR. Final amount is confirmed by the seller.</p>

              {product.details && (
                <div className="mt-4 border-t pt-4 cat-line">
                  <h2 className="text-xs font-bold uppercase tracking-wider cat-muted">Product details</h2>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed" data-product-details>
                    {product.details}
                  </p>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <div className="cat-btn-outline inline-flex items-center rounded-xl" aria-label="Quantity">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    aria-label="Decrease quantity"
                    data-product-qty-decrease
                    className="inline-flex h-11 w-11 items-center justify-center rounded-l-xl disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="inline-flex h-11 min-w-[2.75rem] items-center justify-center px-2 text-base font-extrabold" data-product-qty>
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(999, q + 1))}
                    aria-label="Increase quantity"
                    data-product-qty-increase
                    className="inline-flex h-11 w-11 items-center justify-center rounded-r-xl"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => addToCart(quantity)}
                  disabled={!canOrder}
                  data-product-add-to-cart
                  className="cat-btn-primary inline-flex h-11 min-w-[150px] flex-1 items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                >
                  {added ? <Check className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
                  {added ? 'Added to Cart' : 'Add to Cart'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    addToCart(quantity);
                    router.push(`${catalogPath}?cart=1`);
                  }}
                  disabled={!canOrder}
                  data-product-buy-now
                  className="cat-btn-outline inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold transition disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Buy Now
                </button>
              </div>
              {!canOrder && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  Online ordering is currently closed for this catalog. Please contact {biz.name} directly.
                </p>
              )}
              {product.rate !== null && quantity > 1 && canOrder && (
                <p className="cat-muted mt-2 text-xs font-semibold" data-product-line-total>
                  {quantity} × {formatRate(product.rate)} = {formatRate(Math.round(product.rate * quantity * 100) / 100)}
                </p>
              )}

              <div className="mt-5 flex flex-wrap gap-2">
                {waLink && (
                  <a
                    href={waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cat-btn-outline inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
                  >
                    Enquire on WhatsApp
                  </a>
                )}
                {hasPayment && (
                  <Link
                    href={`${catalogPath}#payment`}
                    className="cat-btn-outline inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
                  >
                    Payment details
                  </Link>
                )}
                {product.productUrl && /^https?:\/\//i.test(product.productUrl) && (
                  <a
                    href={product.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cat-btn-outline inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
                  >
                    Seller link
                  </a>
                )}
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="cat-card flex items-start gap-2.5 p-3.5">
                <Truck className="mt-0.5 h-4 w-4 shrink-0 opacity-60" />
                <div>
                  <p className="text-xs font-bold">Order online</p>
                  <p className="cat-muted mt-0.5 text-[11px] leading-relaxed">
                    Add products to your cart and place the order with your name and mobile number.
                  </p>
                </div>
              </div>
              <div className="cat-card flex items-start gap-2.5 p-3.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 opacity-60" />
                <div>
                  <p className="text-xs font-bold">Sold by {biz.name}</p>
                  <p className="cat-muted mt-0.5 text-[11px] leading-relaxed">
                    {[biz.type || biz.category, biz.location].filter(Boolean).join(' · ') || 'Verified catalog'}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* RELATED PRODUCTS */}
        {data.related.length > 0 && (
          <section className="mt-12" data-related-products>
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <p className="cat-muted text-[11px] font-bold uppercase tracking-[0.16em]">You may also like</p>
                <h2 className="mt-0.5 text-xl font-extrabold">Related Products</h2>
              </div>
              <Link href={catalogPath} className="cat-btn-outline inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold">
                View all <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {data.related.map((item) => {
                const photo = resolveMedia(item.photoUrl || item.photos[0] || '');
                const href = relatedHref(item);
                const relatedAdded = addedRelatedId === item.id;
                const relatedDiscount =
                  item.rate !== null && item.mrpValue !== null && item.mrpValue > item.rate
                    ? Math.round((1 - item.rate / item.mrpValue) * 100)
                    : 0;
                return (
                  <article key={item.id} className="cat-card group flex flex-col overflow-hidden shadow-sm transition hover:shadow-md" data-related-product data-product-id={item.id}>
                    <Link href={href} className="relative block aspect-[4/3] w-full overflow-hidden cat-soft">
                      {photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photo}
                          alt={item.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Package className="h-8 w-8 opacity-30" />
                        </div>
                      )}
                      {relatedDiscount > 0 && (
                        <span className="cat-badge absolute right-2.5 top-2.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold shadow-sm">
                          {relatedDiscount}% OFF
                        </span>
                      )}
                    </Link>
                    <div className="flex flex-1 flex-col p-3.5">
                      {item.company && <p className="cat-muted text-[10px] font-bold uppercase tracking-wider">{item.company}</p>}
                      <h3 className="mt-0.5 text-sm font-bold leading-snug">
                        <Link href={href} className="hover:underline">
                          {item.name}
                        </Link>
                      </h3>
                      <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                        {item.rate !== null ? (
                          <span className="cat-price text-base font-extrabold">{formatRate(item.rate)}</span>
                        ) : (
                          <span className="cat-muted text-sm font-semibold">{item.price || 'Rate on request'}</span>
                        )}
                        {item.mrpValue !== null && item.rate !== null && item.mrpValue > item.rate && (
                          <span className="cat-muted text-xs line-through">{formatRate(item.mrpValue)}</span>
                        )}
                      </div>
                      <div className="flex-1" />
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          disabled={!canOrder}
                          onClick={() => {
                            cart.add(item.id, 1);
                            setAddedRelatedId(item.id);
                            window.setTimeout(() => setAddedRelatedId(''), 1600);
                          }}
                          data-related-add-to-cart
                          className="cat-btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {relatedAdded ? <Check className="h-3.5 w-3.5" /> : <ShoppingCart className="h-3.5 w-3.5" />}
                          {relatedAdded ? 'Added' : 'Add to Cart'}
                        </button>
                        <Link href={href} className="cat-btn-outline inline-flex h-9 items-center justify-center rounded-lg px-3 text-xs font-bold">
                          View
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t cat-line" style={{ backgroundColor: 'var(--cat-surface)' }}>
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-center text-xs sm:flex-row sm:px-6 sm:text-left">
          <p className="font-semibold">
            {biz.name} · Online Catalog
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 font-semibold">
            <Link href={catalogPath} className="hover:underline">
              Catalog
            </Link>
            {data.catalog.showProfileLink && (
              <Link href={profilePath} className="hover:underline">
                Business Profile
              </Link>
            )}
            <Link href={`${catalogPath}?cart=1`} className="hover:underline">
              Cart ({cart.quantity})
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
