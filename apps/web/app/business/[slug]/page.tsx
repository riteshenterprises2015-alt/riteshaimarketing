'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  Banknote,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  FileBadge,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Loader2,
  Mail,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  Users,
  X,
} from 'lucide-react';
import {
  buildMapLink,
  buildWhatsAppLink,
  mailLink,
  normalizeExternalLink,
  normalizePublicProfile,
  productPhotos,
  publicCatalogPath,
  publicCatalogProductPath,
  safeProductLink,
  telLink,
  type BusinessProduct,
  type BusinessPublicProfile,
  type PublicBusinessPageData,
} from '@/lib/business-profile';
import {
  EMPTY_CATALOG_FILTER,
  addToCart,
  filterCatalogProducts,
  parseRate,
  useCatalogCart,
  type CatalogFilter,
  type CatalogProduct,
} from '@/lib/catalog';
import { getBusinessTheme, normalizeBusinessLayout, type BusinessLayoutId } from '@/lib/business-themes';

type TabId = 'overview' | 'products' | 'gallery' | 'payments' | 'licences' | 'contact';

interface TabDef {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ALL_TABS: TabDef[] = [
  { id: 'overview', label: 'Overview', icon: Info },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'gallery', label: 'Gallery', icon: ImageIcon },
  { id: 'payments', label: 'Payments', icon: Banknote },
  { id: 'licences', label: 'Licences', icon: ShieldCheck },
  { id: 'contact', label: 'Contact', icon: MapPin },
];

const WA_GREEN = '#16a34a';

function isUsableLink(value: string): boolean {
  const link = normalizeExternalLink(value);
  return /^https?:\/\/[^\s.]+\.[^\s]{2,}/i.test(link);
}

function resolvePublicMedia(url: string): string {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  return url.startsWith('/') ? url : `/${url}`;
}

function initialOf(name: string): string {
  return (name || 'B').trim().charAt(0).toUpperCase() || 'B';
}

function productGridClass(layout: BusinessLayoutId): string {
  switch (layout) {
    case 'showcase':
      return 'grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3';
    case 'compact':
    case 'sidebar':
    case 'editorial':
      return 'grid grid-cols-1 gap-4';
    case 'spotlight':
      return 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3';
    default:
      return 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3';
  }
}

function galleryGridClass(layout: BusinessLayoutId): string {
  switch (layout) {
    case 'compact':
      return 'grid grid-cols-2 gap-3';
    case 'showcase':
      return 'grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5';
    case 'spotlight':
      return 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4';
    default:
      return 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4';
  }
}

function licensesGridClass(layout: BusinessLayoutId): string {
  switch (layout) {
    case 'compact':
    case 'sidebar':
      return 'grid grid-cols-1 gap-3';
    case 'editorial':
      return 'grid grid-cols-1 gap-3 sm:grid-cols-2';
    default:
      return 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3';
  }
}

export default function PublicBusinessPage() {
  const params = useParams<{ slug: string }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug || '';
  const slug = decodeURIComponent(String(rawSlug || '')).trim();

  const [business, setBusiness] = useState<PublicBusinessPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [copied, setCopied] = useState('');
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>({ ...EMPTY_CATALOG_FILTER });
  const { quantity: cartCount } = useCatalogCart(slug);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/public/business-profile/${encodeURIComponent(slug || '')}`, {
        headers: { Accept: 'application/json' },
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        throw new Error(
          res.status === 404
            ? 'This business page is not available. Please check the link and try again.'
            : data?.error || `Could not load the business page (HTTP ${res.status}).`
        );
      }
      const biz = data.business || {};
      const normalized: PublicBusinessPageData = {
        slug: data.slug || biz.slug || slug,
        businessName: biz.businessName || 'Business',
        businessType: biz.businessType || '',
        businessCategory: biz.businessCategory || '',
        about: biz.about || '',
        address: biz.address || '',
        location: biz.location || '',
        mobile: biz.mobile || '',
        email: biz.email || '',
        website: biz.website || '',
        ctaText: biz.ctaText || '',
        ctaPhone: biz.ctaPhone || '',
        ctaWebsite: biz.ctaWebsite || '',
        logoUrl: biz.logoUrl || '',
        profilePhotoUrl: biz.profilePhotoUrl || '',
        photos: Array.isArray(biz.photos)
          ? biz.photos.filter((p: any) => typeof p === 'string' && p.trim())
          : [],
        items: Array.isArray(biz.items)
          ? biz.items.filter((i: any) => i && typeof i.name === 'string' && i.name.trim())
          : [],
        faqs: Array.isArray(biz.faqs)
          ? biz.faqs.filter((f: any) => f && f.question && f.answer)
          : [],
        businessSegments: Array.isArray(biz.businessSegments) ? biz.businessSegments : [],
        topics: Array.isArray(biz.topics) ? biz.topics : [],
        publicProfile: normalizePublicProfile(biz.publicProfile),
      };
      setBusiness(normalized);
      const theme = getBusinessTheme(normalized.publicProfile.theme);
      document.title = `${normalized.businessName} — ${theme.name}`;
    } catch (e: any) {
      setError(e?.message || 'Could not load the business page.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    if (!business) return;
    const tabIds = ALL_TABS.map((t) => t.id);
    const onScroll = () => {
      let current: TabId = 'overview';
      for (const id of tabIds) {
        const el = document.getElementById(`biz-${id}`);
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        if (top <= 160) current = id;
      }
      setActiveTab(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [business]);

  const profile: BusinessPublicProfile | null = business?.publicProfile || null;
  const theme = getBusinessTheme(profile?.theme);
  // Direct chat uses the public WhatsApp number when set, otherwise the business mobile.
  const waNumber = profile?.whatsapp || business?.mobile || '';
  const waChatLink = waNumber
    ? buildWhatsAppLink(
        waNumber,
        `Hello ${business?.businessName || ''}, I found your business page and would like to know more.`
      )
    : '';
  const waGroupLink = isUsableLink(profile?.whatsappLink || '') ? normalizeExternalLink(profile!.whatsappLink) : '';
  const callNumber = business?.mobile || business?.ctaPhone || '';
  const callLink = telLink(callNumber);
  const mapLink = business ? buildMapLink(business.address || business.location, profile?.mapUrl) : '';
  const emailAddr = business?.email || '';
  const primaryWebsite = isUsableLink(business?.website || '') ? normalizeExternalLink(business!.website) : '';

  const socialLinks = useMemo(() => {
    if (!profile) return [] as Array<{ label: string; url: string }>;
    const order: Array<[keyof BusinessPublicProfile['social'], string]> = [
      ['facebook', 'Facebook'],
      ['instagram', 'Instagram'],
      ['youtube', 'YouTube'],
      ['linkedin', 'LinkedIn'],
      ['twitter', 'X / Twitter'],
      ['website', 'Website'],
    ];
    return order
      .filter(([key]) => isUsableLink(profile.social[key]))
      .map(([key, label]) => ({ label, url: normalizeExternalLink(profile.social[key]) }));
  }, [profile]);

  const licenseRows = useMemo(() => {
    if (!profile) return [] as Array<{ label: string; value: string }>;
    const lic = profile.licenses;
    const rows: Array<[string, string]> = [
      ['GSTIN', lic.gstin],
      ['PAN', lic.pan],
      ['FSSAI licence', lic.fssai],
      ['Food licence', lic.foodLicense],
      ['Drug licence', lic.drugLicense],
      ['Trade licence', lic.tradeLicense],
      ['MSME / Udyam', lic.msme],
      ['Shop & Establishment', lic.shopEstablishment],
      ...lic.otherLicenses.map((l) => [l.name || 'Licence', l.number] as [string, string]),
    ];
    return rows
      .filter(([, value]) => String(value || '').trim())
      .map(([label, value]) => ({ label, value: String(value).trim() }));
  }, [profile]);

  const paymentRows = useMemo(() => {
    if (!profile) return [] as Array<{ label: string; value: string }>;
    const p = profile.payment;
    const rows: Array<[string, string]> = [
      ['Bank name', p.bankName],
      ['Account holder', p.accountHolder],
      ['Account number', p.accountNumber],
      ['IFSC code', p.ifsc],
      ['Branch', p.branch],
      ['Google Pay', p.googlePay],
      ['PhonePe', p.phonePe],
      ['Paytm', p.paytm],
    ];
    return rows.filter(([, value]) => String(value || '').trim()).map(([label, value]) => ({ label, value: value.trim() }));
  }, [profile]);

  const hasPayments = !!profile && (!!profile.payment.upiId.trim() || paymentRows.length > 0 || !!profile.payment.note.trim());
  const hasGallery = (business?.photos.length || 0) > 0 || !!business?.profilePhotoUrl;
  const hasLicences = licenseRows.length > 0;
  const visibleTabs = ALL_TABS.filter((tab) => {
    if (tab.id === 'overview' || tab.id === 'contact') return true;
    if (tab.id === 'products') return (business?.items.length || 0) > 0;
    if (tab.id === 'gallery') return hasGallery;
    if (tab.id === 'payments') return hasPayments;
    if (tab.id === 'licences') return hasLicences;
    return true;
  });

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

  const scrollToSection = (id: TabId) => {
    setActiveTab(id);
    const el = document.getElementById(`biz-${id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="text-center">
          <Loader2 className="mx-auto h-9 w-9 animate-spin text-indigo-600" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading business page...</p>
        </div>
      </div>
    );
  }

  if (error || !business || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Business page unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{error || 'This business page could not be found.'}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </div>
      </div>
    );
  }

  const biz = business;
  const pub = profile;
  const catalogPath = publicCatalogPath(biz.slug);
  const catalogAcceptsOrders = pub.catalog?.acceptOrders !== false;
  const storeProducts: CatalogProduct[] = biz.items.map((item, idx) => {
    const photos = productPhotos(item);
    return {
      id: String(idx),
      index: idx,
      name: item.name,
      company: String(item.company || ''),
      category: String(item.category || ''),
      details: String(item.details || ''),
      price: String(item.price || ''),
      mrp: String(item.mrp || ''),
      rate: parseRate(item.price),
      mrpValue: parseRate(item.mrp),
      photos,
      photoUrl: photos[0] || '',
      productUrl: String(item.productUrl || ''),
    };
  });
  const storeCategories = Array.from(new Set(storeProducts.map((p) => p.category).filter(Boolean))).sort();
  const storeCompanies = Array.from(new Set(storeProducts.map((p) => p.company).filter(Boolean))).sort();
  const filteredStoreProducts = filterCatalogProducts(storeProducts, catalogFilter);
  const catalogFilterActive = Boolean(
    catalogFilter.q.trim() ||
      catalogFilter.category ||
      catalogFilter.company ||
      catalogFilter.minRate.trim() ||
      catalogFilter.maxRate.trim() ||
      catalogFilter.sort !== 'relevance'
  );
  const layout = normalizeBusinessLayout(pub.layout);
  const heroDescription = pub.tagline || biz.businessCategory || biz.businessType || '';
  const logo = biz.logoUrl ? resolvePublicMedia(biz.logoUrl) : '';
  const ownerPhoto = biz.profilePhotoUrl ? resolvePublicMedia(biz.profilePhotoUrl) : '';
  const aboutText = biz.about || '';
  const addressText = biz.address || biz.location || '';
  const upiId = pub.payment.upiId.trim();
  const upiName = pub.payment.upiName.trim() || biz.businessName;
  const upiPayLink = upiId ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}` : '';

  const mainWidthClass =
    layout === 'compact'
      ? 'mx-auto max-w-3xl px-4 sm:px-6'
      : layout === 'showcase'
        ? 'mx-auto max-w-7xl px-4 sm:px-6'
        : 'mx-auto max-w-6xl px-4 sm:px-6';
  const mainSpacingClass =
    layout === 'compact'
      ? 'space-y-8 py-6 sm:py-8'
      : layout === 'editorial'
        ? 'space-y-12 py-10 sm:py-12'
        : layout === 'spotlight'
          ? 'space-y-10 pb-10 pt-20 sm:pt-24'
          : 'space-y-10 py-8 sm:py-10';
  const tabsWidthClass =
    layout === 'compact' ? 'mx-auto max-w-3xl' : layout === 'showcase' ? 'mx-auto max-w-7xl' : 'mx-auto max-w-6xl';
  const productVariant: 'grid' | 'row' =
    layout === 'sidebar' || layout === 'editorial' || layout === 'compact' ? 'row' : 'grid';
  const overviewGridClass =
    layout === 'classic' || layout === 'showcase' || layout === 'spotlight'
      ? 'grid grid-cols-1 gap-5 lg:grid-cols-3'
      : layout === 'editorial'
        ? 'grid grid-cols-1 gap-6 lg:grid-cols-2'
        : 'grid grid-cols-1 gap-5';
  const overviewAboutSpan =
    layout === 'classic' || layout === 'showcase' || layout === 'spotlight' ? 'lg:col-span-2' : '';
  const paymentsGridClass =
    layout === 'compact' || layout === 'sidebar' ? 'grid grid-cols-1 gap-5' : 'grid grid-cols-1 gap-5 lg:grid-cols-2';
  const contactGridClass =
    layout === 'classic' || layout === 'showcase' || layout === 'spotlight'
      ? 'grid grid-cols-1 gap-5 lg:grid-cols-5'
      : 'grid grid-cols-1 gap-5';
  const contactMainSpan =
    layout === 'classic' || layout === 'showcase' || layout === 'spotlight' ? 'lg:col-span-3' : '';
  const contactSideSpan =
    layout === 'classic' || layout === 'showcase' || layout === 'spotlight' ? 'lg:col-span-2' : '';

  const heroProps: HeroProps = {
    biz,
    pub,
    layout,
    logo,
    ownerPhoto,
    heroDescription,
    addressText,
    callNumber,
    callLink,
    waChatLink,
    waGroupLink,
    mapLink,
    hasLicences,
    licenseCount: licenseRows.length,
  };

  const tabsNav = (
    <nav
      aria-label="Business page sections"
      className="biz-tabs sticky top-0 z-30 border-b shadow-sm backdrop-blur"
      style={{ backgroundColor: 'var(--bp-surface)', borderColor: 'var(--bp-line)' }}
    >
      <div className={`${tabsWidthClass} flex items-center gap-1.5 overflow-x-auto px-3 py-2.5 sm:px-6`}>
        {visibleTabs.map((tab) => {
          const active = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              data-active={active}
              data-biz-tab={tab.id}
              onClick={() => scrollToSection(tab.id)}
              aria-current={active ? 'true' : undefined}
              className="biz-tab inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-all"
            >
              <Icon className="h-3.5 w-3.5" /> {tab.label}
            </button>
          );
        })}
      </div>
    </nav>
  );

  const floatingWhatsApp = waChatLink ? (
    <a
      href={waChatLink}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp"
      className="fixed bottom-5 right-5 z-40 inline-flex h-12 items-center gap-2 rounded-full px-4 py-3.5 text-sm font-bold text-white shadow-xl transition hover:scale-105 hover:brightness-110"
      style={{ backgroundColor: WA_GREEN }}
    >
      <WhatsAppGlyph className="h-5 w-5" />
      <span className="hidden sm:inline">WhatsApp</span>
    </a>
  ) : null;

  const lightboxNode = lightbox ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Photo preview"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={() => setLightbox(null)}
    >
      <button
        type="button"
        aria-label="Close photo preview"
        onClick={() => setLightbox(null)}
        className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
      >
        <X className="h-5 w-5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={lightbox}
        alt={`${biz.businessName} photo`}
        className="max-h-[88vh] max-w-full rounded-xl object-contain shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  ) : null;

  const sections = (
    <main className={`${mainWidthClass} ${mainSpacingClass}`}>
      {/* ONLINE STORE BANNER */}
      {biz.items.length > 0 && (
        <section className="biz-card biz-shadow overflow-hidden" data-biz-store-banner>
          <div className="flex flex-col gap-4 bg-gradient-to-r from-indigo-600 via-indigo-600 to-amber-500 p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-white/80">
                <Store className="h-3.5 w-3.5" /> Online Catalog
              </p>
              <h2 className="mt-1 text-xl font-extrabold sm:text-2xl">Shop {biz.businessName} online</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-white/85">
                Browse {biz.items.length} product{biz.items.length === 1 ? '' : 's'} with search by name, category, company or rate.
                Add items to your cart and place an order with your name and mobile number.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Link
                href={catalogPath}
                data-store-link
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50"
              >
                <ShoppingCart className="h-4 w-4" /> Open Catalog
              </Link>
              {catalogAcceptsOrders && cartCount > 0 && (
                <Link
                  href={`${catalogPath}?cart=1`}
                  data-store-cart-link
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-900/40 px-4 text-sm font-bold text-white ring-1 ring-white/30 transition hover:bg-indigo-900/60"
                >
                  <ShoppingCart className="h-4 w-4" /> Cart ({cartCount})
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      {/* OVERVIEW */}
      <section id="biz-overview" className="scroll-mt-20 space-y-5">
        <SectionHeader layout={layout} eyebrow="Welcome" title="About the Business" />
        <div className={overviewGridClass}>
          <div className={`biz-card biz-shadow p-5 sm:p-6 ${overviewAboutSpan}`}>
            <div className="flex items-start gap-4">
              {ownerPhoto && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={ownerPhoto}
                  alt={biz.businessName}
                  className="hidden h-20 w-20 shrink-0 rounded-2xl border object-cover sm:block"
                  style={{ borderColor: 'var(--bp-line)' }}
                />
              )}
              <div className="min-w-0">
                <h2 className="text-xl font-bold">{biz.businessName}</h2>
                {biz.businessCategory && <p className="biz-muted mt-0.5 text-sm font-medium">{biz.businessCategory}</p>}
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed" style={{ color: 'var(--bp-text)' }}>
                  {aboutText ||
                    `${biz.businessName} is a trusted ${biz.businessType || 'business'} serving customers with quality products and reliable service.`}
                </p>
              </div>
            </div>

            {biz.businessSegments.length > 0 && (
              <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--bp-line)' }}>
                <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">Who we serve</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {biz.businessSegments.map((segment) => (
                    <span key={segment} className="biz-chip rounded-full px-2.5 py-1 text-xs font-semibold">
                      {segment}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="biz-card p-5 sm:p-6">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Sparkles className="biz-primary-text h-4 w-4" /> Business Snapshot
            </h3>
            <dl className="mt-4 space-y-3 text-sm">
              {biz.businessType && (
                <div className="flex items-start justify-between gap-3">
                  <dt className="biz-muted">Business type</dt>
                  <dd className="text-right font-semibold">{biz.businessType}</dd>
                </div>
              )}
              {pub.hours && (
                <div className="flex items-start justify-between gap-3">
                  <dt className="biz-muted">Hours</dt>
                  <dd className="text-right font-semibold">{pub.hours}</dd>
                </div>
              )}
              <div className="flex items-start justify-between gap-3">
                <dt className="biz-muted">Products</dt>
                <dd className="text-right font-semibold">{biz.items.length}</dd>
              </div>
              {hasLicences && (
                <div className="flex items-start justify-between gap-3">
                  <dt className="biz-muted">Licences</dt>
                  <dd className="text-right font-semibold">{licenseRows.length}</dd>
                </div>
              )}
              {addressText && (
                <div className="border-t pt-3" style={{ borderColor: 'var(--bp-line)' }}>
                  <dt className="biz-muted mb-1">Location</dt>
                  <dd className="font-medium leading-relaxed">{addressText}</dd>
                  {mapLink && (
                    <a
                      href={mapLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="biz-primary-text mt-2 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    >
                      <MapPin className="h-3.5 w-3.5" /> Open in Google Maps <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </dl>
          </div>
        </div>

        {biz.faqs.length > 0 && (
          <div id="biz-faqs" className="biz-card p-5 sm:p-6">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <HelpCircle className="biz-primary-text h-4 w-4" /> Frequently Asked Questions
            </h3>
            <div className="mt-4 space-y-2">
              {biz.faqs.map((faq, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={`${faq.question}-${idx}`} className="overflow-hidden rounded-xl border" style={{ borderColor: 'var(--bp-line)' }}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      aria-expanded={open}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold transition"
                      style={{ backgroundColor: open ? 'var(--bp-soft)' : 'transparent' }}
                    >
                      <span>{faq.question}</span>
                      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <p className="whitespace-pre-line px-4 pb-4 pt-1 text-sm leading-relaxed" style={{ color: 'var(--bp-muted)' }}>
                        {faq.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {profile && profile.testimonials.length > 0 && (
          <div id="biz-testimonials" className="biz-card p-5 sm:p-6" data-public-testimonials>
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Star className="biz-primary-text h-4 w-4" /> Customer Testimonials
            </h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {profile.testimonials.map((t, idx) => (
                <figure
                  key={idx}
                  className="flex flex-col gap-2 rounded-xl border p-4"
                  style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-soft)' }}
                >
                  {t.rating > 0 && (
                    <div className="flex gap-0.5" aria-label={t.rating + ' out of 5 stars'}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={'h-3.5 w-3.5 ' + (i < t.rating ? 'fill-current biz-primary-text' : 'opacity-25')}
                        />
                      ))}
                    </div>
                  )}
                  <blockquote className="text-sm leading-relaxed" style={{ color: 'var(--bp-text)' }}>
                    {t.text}
                  </blockquote>
                  <figcaption className="mt-auto flex items-center gap-2 pt-2">
                    {t.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={resolvePublicMedia(t.photoUrl)}
                        alt={t.name || 'Customer'}
                        className="h-8 w-8 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                        style={{ backgroundColor: 'var(--bp-chip-bg)', color: 'var(--bp-text)' }}
                      >
                        {initialOf(t.name || 'Customer')}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{t.name}</p>
                      {t.role && <p className="biz-muted truncate text-[11px]">{t.role}</p>}
                    </div>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* PRODUCTS */}
      {biz.items.length > 0 && (
        <section id="biz-products" className="scroll-mt-20 space-y-5">
          <SectionHeader
            layout={layout}
            eyebrow="Catalog"
            title="Products & Services"
            subtitle={`Search and filter ${biz.items.length} item${biz.items.length === 1 ? '' : 's'} offered by ${biz.businessName} by name, category, company or rate.`}
          />
          <div className="biz-card p-4 sm:p-5" data-public-catalog-filters>
            <div className="flex flex-col gap-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50" />
                <input
                  type="search"
                  value={catalogFilter.q}
                  onChange={(event) => setCatalogFilter((prev) => ({ ...prev, q: event.target.value }))}
                  placeholder="Search by product name, company, category or rate"
                  aria-label="Search products"
                  data-catalog-search
                  className="biz-input h-11 w-full rounded-xl border pl-9 pr-3 text-sm"
                  style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-surface)', color: 'var(--bp-text)' }}
                />
              </div>
              {storeCategories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" data-catalog-categories>
                  <button
                    type="button"
                    onClick={() => setCatalogFilter((prev) => ({ ...prev, category: '' }))}
                    data-active={!catalogFilter.category}
                    data-catalog-category=""
                    className="biz-tab inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition"
                    style={{
                      borderColor: 'var(--bp-line)',
                      backgroundColor: !catalogFilter.category ? 'var(--bp-primary)' : 'transparent',
                      color: !catalogFilter.category ? '#fff' : 'var(--bp-text)',
                    }}
                  >
                    All categories
                  </button>
                  {storeCategories.map((category) => {
                    const active = catalogFilter.category === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setCatalogFilter((prev) => ({ ...prev, category: active ? '' : category }))}
                        data-active={active}
                        data-catalog-category={category}
                        className="biz-tab inline-flex h-8 items-center rounded-full border px-3 text-xs font-semibold transition"
                        style={{
                          borderColor: 'var(--bp-line)',
                          backgroundColor: active ? 'var(--bp-primary)' : 'transparent',
                          color: active ? '#fff' : 'var(--bp-text)',
                        }}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <select
                  value={catalogFilter.company}
                  onChange={(event) => setCatalogFilter((prev) => ({ ...prev, company: event.target.value }))}
                  aria-label="Filter by company"
                  data-catalog-company
                  className="biz-input h-10 rounded-xl border px-3 text-sm"
                  style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-surface)', color: 'var(--bp-text)' }}
                >
                  <option value="">All companies</option>
                  {storeCompanies.map((company) => (
                    <option key={company} value={company}>
                      {company}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={catalogFilter.minRate}
                  onChange={(event) => setCatalogFilter((prev) => ({ ...prev, minRate: event.target.value }))}
                  placeholder="Min rate (₹)"
                  aria-label="Minimum rate"
                  data-catalog-min-rate
                  className="biz-input h-10 rounded-xl border px-3 text-sm"
                  style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-surface)', color: 'var(--bp-text)' }}
                />
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={catalogFilter.maxRate}
                  onChange={(event) => setCatalogFilter((prev) => ({ ...prev, maxRate: event.target.value }))}
                  placeholder="Max rate (₹)"
                  aria-label="Maximum rate"
                  data-catalog-max-rate
                  className="biz-input h-10 rounded-xl border px-3 text-sm"
                  style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-surface)', color: 'var(--bp-text)' }}
                />
                <select
                  value={catalogFilter.sort}
                  onChange={(event) =>
                    setCatalogFilter((prev) => ({ ...prev, sort: event.target.value as CatalogFilter['sort'] }))
                  }
                  aria-label="Sort products"
                  className="biz-input h-10 rounded-xl border px-3 text-sm"
                  style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-surface)', color: 'var(--bp-text)' }}
                >
                  <option value="relevance">Sort: Default</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="rate-asc">Rate (low to high)</option>
                  <option value="rate-desc">Rate (high to low)</option>
                  <option value="company">Company (A–Z)</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="biz-muted text-xs font-medium" data-catalog-count>
                  Showing {filteredStoreProducts.length} of {storeProducts.length} product{storeProducts.length === 1 ? '' : 's'}
                </p>
                {catalogFilterActive && (
                  <button
                    type="button"
                    onClick={() => setCatalogFilter({ ...EMPTY_CATALOG_FILTER })}
                    data-catalog-clear
                    className="biz-btn-outline inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
                  >
                    <X className="h-3.5 w-3.5" /> Clear filters
                  </button>
                )}
              </div>
            </div>
          </div>
          {filteredStoreProducts.length === 0 ? (
            <div className="biz-card p-8 text-center" data-catalog-empty>
              <Package className="mx-auto h-8 w-8 opacity-40" />
              <p className="mt-2 text-sm font-semibold">No products match your search.</p>
              <p className="biz-muted mt-1 text-xs">Try a different name, company, category or rate range.</p>
              <button
                type="button"
                onClick={() => setCatalogFilter({ ...EMPTY_CATALOG_FILTER })}
                className="biz-btn-primary mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-bold"
              >
                Show all products
              </button>
            </div>
          ) : (
            <div className={productGridClass(layout)} data-public-product-grid>
              {filteredStoreProducts.map((product) => (
                <ProductCard
                  key={`${product.id}-${product.name}`}
                  item={biz.items[product.index]}
                  waNumber={waNumber}
                  businessName={biz.businessName}
                  variant={productVariant}
                  slug={catalogAcceptsOrders ? biz.slug : undefined}
                  productId={product.id}
                  detailHref={publicCatalogProductPath(biz.slug, product.id)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* GALLERY */}
      {hasGallery && (
        <section id="biz-gallery" className="scroll-mt-20 space-y-5">
          <SectionHeader layout={layout} eyebrow="Gallery" title="Business Photos" />
          <div className={galleryGridClass(layout)}>
            {ownerPhoto && (
              <button
                type="button"
                onClick={() => setLightbox(ownerPhoto)}
                className="biz-card group relative aspect-square overflow-hidden text-left"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ownerPhoto} alt={`${biz.businessName} owner`} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
              </button>
            )}
            {biz.photos.map((photo, idx) => {
              const url = resolvePublicMedia(photo);
              return (
                <button
                  key={`${photo}-${idx}`}
                  type="button"
                  onClick={() => setLightbox(url)}
                  className="biz-card group relative aspect-square overflow-hidden text-left"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`${biz.businessName} photo ${idx + 1}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-8 text-[11px] font-semibold text-white opacity-0 transition group-hover:opacity-100">
                    <ImageIcon className="h-3 w-3" /> View photo
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* PAYMENTS */}
      {hasPayments && (
        <section id="biz-payments" className="scroll-mt-20 space-y-5">
          <SectionHeader layout={layout} eyebrow="Payments" title="Payment Details" subtitle="Pay securely using UPI or bank transfer." />
          <div className={paymentsGridClass}>
            {upiId && (
              <div className="biz-card biz-shadow p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2 text-base font-bold">
                    <span className="biz-chip flex h-9 w-9 items-center justify-center rounded-xl">
                      <Banknote className="h-4 w-4" />
                    </span>
                    UPI Payment
                  </h3>
                  <span className="biz-chip rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">Instant</span>
                </div>
                <div className="mt-4 rounded-xl border border-dashed p-4" style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-soft)' }}>
                  <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">UPI ID</p>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <p className="break-all text-lg font-extrabold tracking-tight">{upiId}</p>
                    <button
                      type="button"
                      onClick={() => void copyText('upi', upiId)}
                      className="biz-btn-outline inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
                    >
                      {copied === 'upi' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied === 'upi' ? 'Copied' : 'Copy UPI ID'}
                    </button>
                  </div>
                  {pub.payment.upiName && <p className="biz-muted mt-2 text-sm">Account name: {pub.payment.upiName}</p>}
                </div>
                {upiPayLink && (
                  <a
                    href={upiPayLink}
                    className="biz-btn-primary mt-4 inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold transition"
                  >
                    <Banknote className="h-4 w-4" /> Pay via UPI App
                  </a>
                )}
                {pub.payment.note && <p className="biz-muted mt-4 text-xs leading-relaxed">{pub.payment.note}</p>}
              </div>
            )}

            {paymentRows.length > 0 && (
              <div className="biz-card p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base font-bold">Bank / Wallet Details</h3>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        'bank',
                        paymentRows.map((row) => `${row.label}: ${row.value}`).join('\n')
                      )
                    }
                    className="biz-btn-outline inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
                  >
                    {copied === 'bank' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === 'bank' ? 'Copied' : 'Copy all'}
                  </button>
                </div>
                <dl className="mt-4 divide-y" style={{ borderColor: 'var(--bp-line)' }}>
                  {paymentRows.map((row) => (
                    <div key={row.label} className="flex items-start justify-between gap-4 py-2.5 text-sm" style={{ borderColor: 'var(--bp-line)' }}>
                      <dt className="biz-muted">{row.label}</dt>
                      <dd className="break-all text-right font-semibold">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </section>
      )}

      {/* LICENCES */}
      {hasLicences && (
        <section id="biz-licences" className="scroll-mt-20 space-y-5">
          <SectionHeader
            layout={layout}
            eyebrow="Trust & Compliance"
            title="Licences & Registrations"
            subtitle="Official registrations that make this business verified and compliant."
          />
          <div className={licensesGridClass(layout)}>
            {licenseRows.map((row) => (
              <div key={`${row.label}-${row.value}`} className="biz-card flex items-start gap-3 p-4">
                <span className="biz-chip flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                  <FileBadge className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">{row.label}</p>
                  <p className="mt-0.5 break-all text-sm font-bold tracking-wide">{row.value}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* CONTACT */}
      <section id="biz-contact" className="scroll-mt-20 space-y-5">
        <SectionHeader layout={layout} eyebrow="Get in touch" title="Contact & Location" />
        <div className={contactGridClass}>
          <div className={`biz-card biz-shadow space-y-4 p-5 sm:p-6 ${contactMainSpan}`}>
            {addressText && (
              <div className="flex items-start gap-3">
                <span className="biz-chip flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                  <MapPin className="h-5 w-5" />
                </span>
                <div>
                  <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">Address</p>
                  <p className="mt-0.5 text-sm font-semibold leading-relaxed">{addressText}</p>
                  {mapLink && (
                    <a
                      href={mapLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="biz-primary-text mt-1.5 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    >
                      Open in Google Maps <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2" style={{ borderColor: 'var(--bp-line)' }}>
              {callNumber && (
                <div className="flex items-start gap-3">
                  <span className="biz-chip flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                    <Phone className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">Phone</p>
                    {callLink ? (
                      <a href={callLink} className="mt-0.5 block text-sm font-semibold hover:underline">
                        {callNumber}
                      </a>
                    ) : (
                      <p className="mt-0.5 text-sm font-semibold">{callNumber}</p>
                    )}
                  </div>
                </div>
              )}
              {emailAddr && (
                <div className="flex items-start gap-3">
                  <span className="biz-chip flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                    <Mail className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">Email</p>
                    <a href={mailLink(emailAddr)} className="mt-0.5 block break-all text-sm font-semibold hover:underline">
                      {emailAddr}
                    </a>
                  </div>
                </div>
              )}
              {primaryWebsite && (
                <div className="flex items-start gap-3">
                  <span className="biz-chip flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                    <Globe className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">Website</p>
                    <a
                      href={primaryWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 block break-all text-sm font-semibold hover:underline"
                    >
                      {primaryWebsite.replace(/^https?:\/\//i, '')}
                    </a>
                  </div>
                </div>
              )}
              {pub.hours && (
                <div className="flex items-start gap-3">
                  <span className="biz-chip flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">Business hours</p>
                    <p className="mt-0.5 text-sm font-semibold">{pub.hours}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className={`biz-card p-5 sm:p-6 ${contactSideSpan}`}>
            <h3 className="text-base font-bold">Quick Contact</h3>
            <p className="biz-muted mt-1 text-sm leading-relaxed">
              Have a question about a product or service? Reach out directly — we usually reply quickly.
            </p>
            <div className="mt-4 flex flex-col gap-2.5">
              {waChatLink && (
                <a
                  href={waChatLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition hover:brightness-110"
                  style={{ backgroundColor: WA_GREEN }}
                >
                  <WhatsAppGlyph className="h-4 w-4" /> Chat on WhatsApp
                </a>
              )}
              {waGroupLink && (
                <a
                  href={waGroupLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="biz-btn-primary inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition"
                >
                  <Users className="h-4 w-4" /> Join our Group
                </a>
              )}
              {callLink && (
                <a
                  href={callLink}
                  className="biz-btn-outline inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition"
                >
                  <Phone className="h-4 w-4" /> Call {callNumber}
                </a>
              )}
            </div>

            {socialLinks.length > 0 && (
              <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--bp-line)' }}>
                <p className="biz-muted text-[11px] font-bold uppercase tracking-wider">Follow us</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {socialLinks.map((link) => (
                    <a
                      key={link.label}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="biz-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:brightness-95"
                    >
                      {link.label} <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );

  const footer = (
    <footer className="border-t" style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-surface)' }}>
      <div className={`${tabsWidthClass} flex flex-col items-center justify-between gap-2 px-4 py-6 text-center text-xs sm:flex-row sm:px-6 sm:text-left`}>
        <p className="font-semibold">© {new Date().getFullYear()} {biz.businessName}. All rights reserved.</p>
        <p className="biz-muted">
          {biz.businessType || biz.businessCategory || 'Business'} · {addressText || 'India'}
        </p>
      </div>
    </footer>
  );

  if (layout === 'sidebar') {
    return (
      <div className="biz-root biz-layout-sidebar" data-biz-layout="sidebar" style={theme.vars as React.CSSProperties}>
        <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
          <SidebarPanel
            biz={biz}
            pub={pub}
            logo={logo}
            addressText={addressText}
            callNumber={callNumber}
            callLink={callLink}
            waChatLink={waChatLink}
            waGroupLink={waGroupLink}
            mapLink={mapLink}
            visibleTabs={visibleTabs}
            activeTab={activeTab}
            onTab={scrollToSection}
          />
          <div className="min-w-0 flex-1">
            <div className="lg:hidden">
              <CompactHero {...heroProps} mobileOnly />
            </div>
            {tabsNav}
            {sections}
            {footer}
          </div>
        </div>
        {floatingWhatsApp}
        {lightboxNode}
      </div>
    );
  }

  return (
    <div className={`biz-root biz-layout-${layout}`} data-biz-layout={layout} style={theme.vars as React.CSSProperties}>
      {layout === 'compact' ? <CompactHero {...heroProps} /> : <PublicHero {...heroProps} />}
      {tabsNav}
      {sections}
      {footer}
      {floatingWhatsApp}
      {lightboxNode}
    </div>
  );
}

interface HeroProps {
  biz: PublicBusinessPageData;
  pub: BusinessPublicProfile;
  layout: BusinessLayoutId;
  logo: string;
  ownerPhoto: string;
  heroDescription: string;
  addressText: string;
  callNumber: string;
  callLink: string;
  waChatLink: string;
  waGroupLink: string;
  mapLink: string;
  hasLicences: boolean;
  licenseCount: number;
  /** Rendered inside the sidebar layout on small screens only. */
  mobileOnly?: boolean;
}

function HeroChips({
  biz,
  pub,
  addressText,
  hasLicences,
  center = false,
}: {
  biz: PublicBusinessPageData;
  pub: BusinessPublicProfile;
  addressText: string;
  hasLicences: boolean;
  center?: boolean;
}) {
  return (
    <div className={`mt-4 flex flex-wrap items-center gap-2 text-xs font-medium ${center ? 'justify-center' : ''}`}>
      {biz.businessType && (
        <span className="rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">{biz.businessType}</span>
      )}
      {pub.hours && (
        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">
          <Clock className="h-3 w-3" /> {pub.hours}
        </span>
      )}
      {addressText && (
        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">
          <MapPin className="h-3 w-3" /> {addressText}
        </span>
      )}
      {biz.items.length > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">
          <Package className="h-3 w-3" /> {biz.items.length} product{biz.items.length === 1 ? '' : 's'}
        </span>
      )}
      {hasLicences && (
        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">
          <ShieldCheck className="h-3 w-3" /> Verified licences
        </span>
      )}
    </div>
  );
}

function HeroCtas({
  biz,
  waChatLink,
  waGroupLink,
  callLink,
  mapLink,
  center = false,
  compact = false,
}: {
  biz: PublicBusinessPageData;
  waChatLink: string;
  waGroupLink: string;
  callLink: string;
  mapLink: string;
  center?: boolean;
  compact?: boolean;
}) {
  const height = compact ? 'h-10 text-xs' : 'h-11 text-sm';
  const px = compact ? 'px-4' : 'px-5';
  return (
    <div className={`mt-7 flex flex-wrap items-center gap-2.5 ${center ? 'justify-center' : ''}`}>
      {waChatLink && (
        <a
          href={waChatLink}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex ${height} items-center gap-2 rounded-xl ${px} font-bold text-white shadow-lg transition hover:brightness-110`}
          style={{ backgroundColor: WA_GREEN }}
        >
          <WhatsAppGlyph className="h-4 w-4" /> Chat on WhatsApp
        </a>
      )}
      {waGroupLink && (
        <a
          href={waGroupLink}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex ${height} items-center gap-2 rounded-xl bg-white ${px} font-bold text-slate-900 shadow-lg transition hover:bg-white/90`}
        >
          <Users className="h-4 w-4" /> Join Group
        </a>
      )}
      {callLink && (
        <a
          href={callLink}
          className={`inline-flex ${height} items-center gap-2 rounded-xl bg-white/15 ${px} font-semibold ring-1 ring-white/30 backdrop-blur transition hover:bg-white/25`}
        >
          <Phone className="h-4 w-4" /> {biz.ctaText || 'Call Now'}
        </a>
      )}
      {mapLink && (
        <a
          href={mapLink}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex ${height} items-center gap-2 rounded-xl bg-white/15 ${px} font-semibold ring-1 ring-white/30 backdrop-blur transition hover:bg-white/25`}
        >
          <MapPin className="h-4 w-4" /> Get Directions
        </a>
      )}
    </div>
  );
}

function BrandMark({
  biz,
  logo,
  size = 'md',
}: {
  biz: PublicBusinessPageData;
  logo: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const box = size === 'lg' ? 'h-24 w-24 rounded-[2rem] text-4xl' : size === 'sm' ? 'h-11 w-11 rounded-xl text-base' : 'h-16 w-16 rounded-2xl text-2xl';
  const imgPad = size === 'lg' ? 'p-2.5' : size === 'sm' ? 'p-1' : 'p-1.5';
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-white/15 font-extrabold ring-1 ring-white/25 backdrop-blur ${box}`}
    >
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt={`${biz.businessName} logo`} className={`h-full w-full bg-white object-contain ${imgPad}`} />
      ) : (
        initialOf(biz.businessName)
      )}
    </div>
  );
}

function PublicHero(props: HeroProps) {
  const { biz, pub, layout, logo, ownerPhoto, heroDescription, addressText, callNumber, callLink, waChatLink, waGroupLink, mapLink, hasLicences, licenseCount } = props;

  if (layout === 'editorial') {
    return (
      <header className="biz-hero-editorial relative border-b" style={{ borderColor: 'var(--bp-line)' }}>
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <BrandMark biz={biz} logo={logo} size="sm" />
              <span className="truncate text-sm font-bold tracking-wide">{biz.businessName}</span>
            </div>
            <div className="flex items-center gap-2">
              {callLink && (
                <a
                  href={callLink}
                  className="hidden h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition hover:opacity-80 sm:inline-flex"
                  style={{ borderColor: 'var(--bp-line)' }}
                >
                  <Phone className="h-3.5 w-3.5" /> Call
                </a>
              )}
              {waChatLink && (
                <a
                  href={waChatLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
                  style={{ backgroundColor: WA_GREEN }}
                >
                  <WhatsAppGlyph className="h-3.5 w-3.5" /> WhatsApp
                </a>
              )}
            </div>
          </div>

          <div className="mt-8 grid items-center gap-8 pb-4 lg:mt-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="biz-primary-text flex items-center gap-3 text-[11px] font-extrabold uppercase tracking-[0.22em]">
                <span className="h-px w-8" style={{ backgroundColor: 'var(--bp-primary)' }} />
                {biz.businessCategory || biz.businessType || 'Business'}
              </p>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                {biz.businessName}
              </h1>
              {pub.tagline && <p className="biz-muted mt-4 max-w-xl text-base leading-relaxed sm:text-lg">{pub.tagline}</p>}
              {heroDescription && (
                <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-medium">
                  {biz.businessType && <span className="biz-chip rounded-full px-2.5 py-1 font-semibold">{biz.businessType}</span>}
                  {pub.hours && (
                    <span className="biz-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold">
                      <Clock className="h-3 w-3" /> {pub.hours}
                    </span>
                  )}
                  {addressText && (
                    <span className="biz-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold">
                      <MapPin className="h-3 w-3" /> {addressText}
                    </span>
                  )}
                  {biz.items.length > 0 && (
                    <span className="biz-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold">
                      <Package className="h-3 w-3" /> {biz.items.length} product{biz.items.length === 1 ? '' : 's'}
                    </span>
                  )}
                  {hasLicences && (
                    <span className="biz-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold">
                      <ShieldCheck className="h-3 w-3" /> Verified licences
                    </span>
                  )}
                </div>
              )}
              <div className="mt-7 flex flex-wrap items-center gap-2.5">
                {waChatLink && (
                  <a
                    href={waChatLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold text-white shadow-lg transition hover:brightness-110"
                    style={{ backgroundColor: WA_GREEN }}
                  >
                    <WhatsAppGlyph className="h-4 w-4" /> Chat on WhatsApp
                  </a>
                )}
                {waGroupLink && (
                  <a
                    href={waGroupLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="biz-btn-primary inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold shadow-sm transition"
                  >
                    <Users className="h-4 w-4" /> Join Group
                  </a>
                )}
                {callLink && (
                  <a
                    href={callLink}
                    className="biz-btn-outline inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition"
                  >
                    <Phone className="h-4 w-4" /> {biz.ctaText || 'Call Now'}
                  </a>
                )}
                {mapLink && (
                  <a
                    href={mapLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="biz-btn-outline inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition"
                  >
                    <MapPin className="h-4 w-4" /> Get Directions
                  </a>
                )}
              </div>
            </div>

            <div className="relative hidden lg:block">
              <div className="absolute -left-3 -top-3 h-full w-full rounded-2xl" style={{ backgroundColor: 'var(--bp-chip-bg)' }} />
              <div
                className="relative aspect-[4/3] overflow-hidden rounded-2xl border"
                style={{ borderColor: 'var(--bp-line)', backgroundColor: 'var(--bp-soft)' }}
              >
                {ownerPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={ownerPhoto} alt={`${biz.businessName} owner`} className="h-full w-full object-cover" />
                ) : logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo} alt={`${biz.businessName} logo`} className="h-full w-full object-contain p-12" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-7xl font-semibold" style={{ color: 'var(--bp-primary)' }}>
                    {initialOf(biz.businessName)}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>
    );
  }

  if (layout === 'spotlight') {
    return (
      <header className="biz-hero relative overflow-hidden pb-20 pt-8 sm:pt-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-black/10 blur-3xl" />
        <div className="relative mx-auto max-w-4xl px-4 text-center sm:px-6">
          <div className="flex justify-center">
            <BrandMark biz={biz} logo={logo} size="lg" />
          </div>
          {heroDescription && (
            <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.22em]" style={{ color: 'var(--bp-hero-muted)' }}>
              {biz.businessCategory || biz.businessType || 'Business'}
            </p>
          )}
          <h1 className="mt-2 text-4xl font-black leading-tight tracking-tight sm:text-5xl lg:text-6xl">{biz.businessName}</h1>
          {pub.tagline && (
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed sm:text-base" style={{ color: 'var(--bp-hero-muted)' }}>
              {pub.tagline}
            </p>
          )}
          <HeroChips biz={biz} pub={pub} addressText={addressText} hasLicences={hasLicences} center />
          <HeroCtas biz={biz} waChatLink={waChatLink} waGroupLink={waGroupLink} callLink={callLink} mapLink={mapLink} center />
        </div>

        <div className="relative mx-auto -mb-12 mt-10 max-w-5xl px-4 sm:px-6">
          <div className="biz-card biz-shadow grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5" data-biz-spotlight-facts>
            <div>
              <p className="biz-muted text-[10px] font-bold uppercase tracking-wider">Products</p>
              <p className="mt-0.5 text-lg font-extrabold">{biz.items.length}</p>
            </div>
            <div>
              <p className="biz-muted text-[10px] font-bold uppercase tracking-wider">Licences</p>
              <p className="mt-0.5 text-lg font-extrabold">{licenseCount}</p>
            </div>
            <div className="min-w-0">
              <p className="biz-muted text-[10px] font-bold uppercase tracking-wider">Hours</p>
              <p className="mt-0.5 truncate text-sm font-bold">{pub.hours || '—'}</p>
            </div>
            <div className="min-w-0">
              <p className="biz-muted text-[10px] font-bold uppercase tracking-wider">Location</p>
              <p className="mt-0.5 truncate text-sm font-bold">{addressText || 'India'}</p>
            </div>
          </div>
        </div>
      </header>
    );
  }

  if (layout === 'showcase') {
    return (
      <header className="biz-hero relative overflow-hidden">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-black/10 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 pb-12 pt-5 sm:px-6 sm:pb-16 sm:pt-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-sm font-extrabold ring-1 ring-white/25 backdrop-blur">
                {initialOf(biz.businessName)}
              </span>
              <span className="truncate text-sm font-semibold tracking-tight">{biz.businessName}</span>
            </div>
            <div className="flex items-center gap-2">
              {callLink && (
                <a
                  href={callLink}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-semibold ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25"
                >
                  <Phone className="h-3.5 w-3.5" /> Call
                </a>
              )}
              {waChatLink && (
                <a
                  href={waChatLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
                  style={{ backgroundColor: WA_GREEN }}
                >
                  <WhatsAppGlyph className="h-4 w-4" /> WhatsApp
                </a>
              )}
            </div>
          </div>

          <div className="mt-10 grid items-center gap-10 lg:mt-14 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              {heroDescription && (
                <p className="text-[11px] font-bold uppercase tracking-[0.22em]" style={{ color: 'var(--bp-hero-muted)' }}>
                  {biz.businessCategory || biz.businessType || 'Business'}
                </p>
              )}
              <h1 className="mt-2 text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                {biz.businessName}
              </h1>
              {pub.tagline && (
                <p className="mt-3 max-w-2xl text-sm leading-relaxed sm:text-lg" style={{ color: 'var(--bp-hero-muted)' }}>
                  {pub.tagline}
                </p>
              )}
              <HeroChips biz={biz} pub={pub} addressText={addressText} hasLicences={hasLicences} />
              <HeroCtas biz={biz} waChatLink={waChatLink} waGroupLink={waGroupLink} callLink={callLink} mapLink={mapLink} />
            </div>

            <div className="hidden lg:block">
              <div className="grid grid-cols-2 gap-3 rounded-3xl border border-white/20 bg-white/10 p-4 backdrop-blur">
                <div className="col-span-2 flex items-center gap-3 rounded-2xl bg-white/10 p-3">
                  <BrandMark biz={biz} logo={logo} size="md" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--bp-hero-muted)' }}>
                      Catalog
                    </p>
                    <p className="truncate text-sm font-bold">
                      {biz.items.length} product{biz.items.length === 1 ? '' : 's'} & services
                    </p>
                  </div>
                </div>
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--bp-hero-muted)' }}>
                    <ShieldCheck className="h-3.5 w-3.5" /> Licences
                  </p>
                  <p className="mt-1 text-2xl font-extrabold">{licenseCount}</p>
                </div>
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--bp-hero-muted)' }}>
                    <Clock className="h-3.5 w-3.5" /> Hours
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm font-bold">{pub.hours || 'Open for enquiries'}</p>
                </div>
                <div className="col-span-2 rounded-2xl bg-white/10 p-3">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--bp-hero-muted)' }}>
                    <MapPin className="h-3.5 w-3.5" /> Find us
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm font-semibold">{addressText || 'India'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>
    );
  }

  // Classic hero (also the fallback for any unknown layout id).
  return (
    <header className="biz-hero relative overflow-hidden">
      <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-16 h-72 w-72 rounded-full bg-black/10 blur-2xl" />

      <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-5 sm:px-6 sm:pb-14 sm:pt-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-sm font-extrabold ring-1 ring-white/25 backdrop-blur">
              {initialOf(biz.businessName)}
            </span>
            <span className="truncate text-sm font-semibold tracking-tight">{biz.businessName}</span>
          </div>
          <div className="flex items-center gap-2">
            {callLink && (
              <a
                href={callLink}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-semibold ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25"
              >
                <Phone className="h-3.5 w-3.5" /> Call
              </a>
            )}
            {waChatLink && (
              <a
                href={waChatLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
                style={{ backgroundColor: WA_GREEN }}
              >
                <WhatsAppGlyph className="h-4 w-4" /> WhatsApp
              </a>
            )}
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start gap-6 sm:mt-10 md:flex-row md:items-center">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/15 text-3xl font-extrabold ring-1 ring-white/30 backdrop-blur sm:h-24 sm:w-24">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logo}
                alt={`${biz.businessName} logo`}
                className="h-full w-full bg-white object-contain p-1.5"
              />
            ) : (
              initialOf(biz.businessName)
            )}
          </div>
          <div className="min-w-0 flex-1">
            {heroDescription && (
              <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: 'var(--bp-hero-muted)' }}>
                {biz.businessCategory || biz.businessType || 'Business'}
              </p>
            )}
            <h1 className="mt-1.5 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl md:text-[42px]">
              {biz.businessName}
            </h1>
            {pub.tagline && (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed sm:text-base" style={{ color: 'var(--bp-hero-muted)' }}>
                {pub.tagline}
              </p>
            )}
            <HeroChips biz={biz} pub={pub} addressText={addressText} hasLicences={hasLicences} />
          </div>
        </div>

        <HeroCtas biz={biz} waChatLink={waChatLink} waGroupLink={waGroupLink} callLink={callLink} mapLink={mapLink} />
      </div>
    </header>
  );
}

function CompactHero(props: HeroProps) {
  const { biz, pub, logo, heroDescription, addressText, callNumber, callLink, waChatLink, waGroupLink, mapLink, mobileOnly } = props;
  return (
    <header className={`biz-hero relative overflow-hidden ${mobileOnly ? '' : 'border-b'}`}>
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
        <div className="flex items-center gap-3">
          <BrandMark biz={biz} logo={logo} size="sm" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-extrabold leading-tight tracking-tight">{biz.businessName}</h1>
            {(pub.tagline || heroDescription) && (
              <p className="truncate text-xs" style={{ color: 'var(--bp-hero-muted)' }}>
                {pub.tagline || biz.businessCategory || biz.businessType}
              </p>
            )}
          </div>
          {waChatLink && (
            <a
              href={waChatLink}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat on WhatsApp"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition hover:brightness-110"
              style={{ backgroundColor: WA_GREEN }}
            >
              <WhatsAppGlyph className="h-4 w-4" />
            </a>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
          {(biz.businessCategory || biz.businessType) && (
            <span className="rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">{biz.businessCategory || biz.businessType}</span>
          )}
          {pub.hours && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">
              <Clock className="h-3 w-3" /> {pub.hours}
            </span>
          )}
          {addressText && (
            <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/20">
              <MapPin className="h-3 w-3 shrink-0" /> <span className="truncate">{addressText}</span>
            </span>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {waChatLink && (
            <a
              href={waChatLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
              style={{ backgroundColor: WA_GREEN }}
            >
              <WhatsAppGlyph className="h-3.5 w-3.5" /> Chat on WhatsApp
            </a>
          )}
          {callLink && (
            <a
              href={callLink}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-semibold ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25"
            >
              <Phone className="h-3.5 w-3.5" /> {callNumber ? `Call ${callNumber}` : 'Call'}
            </a>
          )}
          {waGroupLink && (
            <a
              href={waGroupLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-semibold ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25"
            >
              <Users className="h-3.5 w-3.5" /> Join Group
            </a>
          )}
          {mapLink && (
            <a
              href={mapLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-semibold ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25"
            >
              <MapPin className="h-3.5 w-3.5" /> Directions
            </a>
          )}
        </div>
      </div>
    </header>
  );
}

function SidebarPanel({
  biz,
  pub,
  logo,
  addressText,
  callNumber,
  callLink,
  waChatLink,
  waGroupLink,
  mapLink,
  visibleTabs,
  activeTab,
  onTab,
}: {
  biz: PublicBusinessPageData;
  pub: BusinessPublicProfile;
  logo: string;
  addressText: string;
  callNumber: string;
  callLink: string;
  waChatLink: string;
  waGroupLink: string;
  mapLink: string;
  visibleTabs: TabDef[];
  activeTab: TabId;
  onTab: (id: TabId) => void;
}) {
  return (
    <aside className="biz-sidebar biz-hero hidden w-80 shrink-0 lg:block" data-biz-sidebar>
      <div className="flex min-h-screen flex-col gap-5 p-7">
        <div className="flex items-center gap-3">
          <BrandMark biz={biz} logo={logo} size="md" />
          {pub.hours && (
            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-white/20">
              <Clock className="h-3 w-3" /> {pub.hours}
            </span>
          )}
        </div>

        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: 'var(--bp-hero-muted)' }}>
            {biz.businessCategory || biz.businessType || 'Business'}
          </p>
          <h1 className="mt-2 text-3xl font-extrabold leading-tight tracking-tight">{biz.businessName}</h1>
          {pub.tagline && (
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--bp-hero-muted)' }}>
              {pub.tagline}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          {waChatLink && (
            <a
              href={waChatLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition hover:brightness-110"
              style={{ backgroundColor: WA_GREEN }}
            >
              <WhatsAppGlyph className="h-4 w-4" /> Chat on WhatsApp
            </a>
          )}
          {callLink && (
            <a
              href={callLink}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white/15 px-4 text-sm font-semibold ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25"
            >
              <Phone className="h-4 w-4" /> {callNumber ? `Call ${callNumber}` : 'Call Now'}
            </a>
          )}
          {waGroupLink && (
            <a
              href={waGroupLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-slate-900 shadow-sm transition hover:bg-white/90"
            >
              <Users className="h-4 w-4" /> Join Group
            </a>
          )}
          {mapLink && (
            <a
              href={mapLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white/15 px-4 text-sm font-semibold ring-1 ring-white/25 backdrop-blur transition hover:bg-white/25"
            >
              <MapPin className="h-4 w-4" /> Get Directions
            </a>
          )}
        </div>

        <nav aria-label="Jump to section" className="border-t border-white/15 pt-4">
          <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--bp-hero-muted)' }}>
            On this page
          </p>
          <ul className="mt-2 space-y-0.5">
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <li key={tab.id}>
                  <button
                    type="button"
                    data-biz-sidebar-tab={tab.id}
                    data-active={active ? 'true' : 'false'}
                    onClick={() => onTab(tab.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-semibold transition ${
                      active ? 'bg-white/20 text-white' : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4" /> {tab.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {addressText && (
          <div
            className="mt-auto border-t border-white/15 pt-4 text-xs leading-relaxed"
            style={{ color: 'var(--bp-hero-muted)' }}
          >
            <span className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{addressText}</span>
            </span>
          </div>
        )}
      </div>
    </aside>
  );
}

function SectionHeader({
  eyebrow,
  title,
  subtitle,
  layout = 'classic',
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  layout?: BusinessLayoutId;
}) {
  const titleClass =
    layout === 'compact'
      ? 'mt-1 text-xl font-extrabold tracking-tight sm:text-2xl'
      : layout === 'editorial'
        ? 'mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl'
        : 'mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl';
  return (
    <div className={layout === 'editorial' ? 'border-b pb-4' : ''} style={layout === 'editorial' ? { borderColor: 'var(--bp-line)' } : undefined}>
      <p
        className={`biz-primary-text text-[11px] font-extrabold uppercase ${
          layout === 'editorial' ? 'tracking-[0.24em]' : 'tracking-[0.2em]'
        }`}
      >
        {eyebrow}
      </p>
      <h2 className={titleClass}>{title}</h2>
      {subtitle && <p className="biz-muted mt-1.5 text-sm leading-relaxed">{subtitle}</p>}
    </div>
  );
}

function ProductCard({
  item,
  waNumber,
  businessName,
  variant = 'grid',
  slug,
  productId,
  detailHref,
}: {
  item: BusinessProduct;
  waNumber: string;
  businessName: string;
  variant?: 'grid' | 'row';
  slug?: string;
  productId?: string;
  detailHref?: string;
}) {
  const photos = productPhotos(item).map(resolvePublicMedia).filter(Boolean);
  const [activePhoto, setActivePhoto] = useState(0);
  const [added, setAdded] = useState(false);
  const safeIndex = photos.length ? Math.min(activePhoto, photos.length - 1) : 0;
  const photo = photos[safeIndex] || '';
  const productLink = safeProductLink(item.productUrl);
  const price = String(item.price || '').trim();
  const mrp = String(item.mrp || '').trim();
  const hasPrice = Boolean(price || mrp);
  const enquiry = waNumber
    ? buildWhatsAppLink(waNumber, `Hello ${businessName}, I am interested in ${item.name}. Please share details.`)
    : '';
  const isRow = variant === 'row';

  return (
    <article
      className={`biz-card biz-shadow group flex overflow-hidden ${isRow ? 'flex-col sm:flex-row' : 'flex-col'}`}
      data-public-product-card
      data-product-variant={variant}
    >
      <div className={isRow ? 'sm:w-56 sm:shrink-0' : ''}>
        <div className="relative aspect-[4/3] w-full overflow-hidden" style={{ backgroundColor: 'var(--bp-soft)' }}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo}
              alt={`${item.name} photo ${safeIndex + 1}`}
              loading="lazy"
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Package className="h-10 w-10 opacity-30" />
            </div>
          )}
          {item.category && (
            <span className="biz-chip absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide shadow-sm">
              {item.category}
            </span>
          )}
          {photos.length > 1 && (
            <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
              {safeIndex + 1}/{photos.length}
            </span>
          )}
        </div>
        {photos.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto border-b p-2" style={{ borderColor: 'var(--bp-soft)' }} data-public-product-thumbs>
            {photos.map((p, idx) => (
              <button
                key={`${p}-${idx}`}
                type="button"
                onClick={() => setActivePhoto(idx)}
                aria-label={`Show photo ${idx + 1} of ${item.name}`}
                aria-pressed={idx === safeIndex}
                className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border-2 transition"
                style={{ borderColor: idx === safeIndex ? 'var(--bp-primary)' : 'transparent' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={`flex flex-1 flex-col ${isRow ? 'p-4 sm:p-5' : 'p-4'}`}>
        <h3 className="text-base font-bold leading-snug">
          {detailHref ? (
            <Link href={detailHref} className="hover:underline" data-public-product-detail-link>
              {item.name}
            </Link>
          ) : (
            item.name
          )}
        </h3>
        {item.company && (
          <p className="biz-muted mt-0.5 text-xs font-semibold uppercase tracking-wide" data-public-product-company>
            {item.company}
          </p>
        )}
        {hasPrice && (
          <div className="mt-1.5 flex flex-wrap items-baseline gap-2" data-public-product-price>
            {price && (
              <span className="text-lg font-extrabold" style={{ color: 'var(--bp-primary)' }}>
                {price}
              </span>
            )}
            {mrp && (
              <span className="text-sm font-medium line-through opacity-60" data-public-product-mrp>
                MRP {mrp}
              </span>
            )}
          </div>
        )}
        {item.details && (
          <p className="biz-muted mt-1.5 line-clamp-4 whitespace-pre-line text-sm leading-relaxed">{item.details}</p>
        )}
        <div className="mt-4 flex-1" />
        <div className={`flex flex-col gap-2 ${isRow ? 'sm:flex-row sm:flex-wrap sm:items-center' : ''}`}>
          {slug && productId !== undefined && (
            <button
              type="button"
              data-public-add-to-cart
              onClick={() => {
                addToCart(slug, productId, 1);
                setAdded(true);
                window.setTimeout(() => setAdded(false), 1800);
              }}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition hover:brightness-110"
              style={{ backgroundColor: 'var(--bp-primary)' }}
            >
              {added ? <Check className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
              {added ? 'Added to cart' : 'Add to cart'}
            </button>
          )}
          {detailHref && (
            <Link
              href={detailHref}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold transition hover:opacity-90"
              style={{ borderColor: 'var(--bp-line)', color: 'var(--bp-text)' }}
            >
              View details
            </Link>
          )}
          {productLink && (
            <a
              href={productLink}
              target="_blank"
              rel="noopener noreferrer"
              data-public-product-link
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold transition hover:opacity-90"
              style={{ borderColor: 'var(--bp-primary)', color: 'var(--bp-primary)' }}
            >
              View product <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {enquiry ? (
            <a
              href={enquiry}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition hover:brightness-110"
              style={{ backgroundColor: WA_GREEN }}
            >
              <WhatsAppGlyph className="h-4 w-4" /> Enquire on WhatsApp
            </a>
          ) : (
            !productLink && (
              <span className="biz-chip inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold">
                <LayoutGrid className="h-3.5 w-3.5" /> Ask at the store
              </span>
            )
          )}
        </div>
      </div>
    </article>
  );
}

function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}
