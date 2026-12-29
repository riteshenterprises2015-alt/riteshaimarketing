import { normalizeBusinessLayout, type BusinessLayoutId } from './business-themes';

export interface BusinessSocialLinks {
  facebook: string;
  instagram: string;
  youtube: string;
  linkedin: string;
  twitter: string;
  website: string;
}

export interface BusinessPaymentDetails {
  upiId: string;
  upiName: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
  googlePay: string;
  phonePe: string;
  paytm: string;
  note: string;
}

export interface BusinessOtherLicense {
  name: string;
  number: string;
}

export interface BusinessLicenses {
  gstin: string;
  pan: string;
  fssai: string;
  foodLicense: string;
  drugLicense: string;
  tradeLicense: string;
  msme: string;
  shopEstablishment: string;
  otherLicenses: BusinessOtherLicense[];
}

export interface BusinessTestimonial {
  name: string;
  role: string;
  text: string;
  rating: number;
  photoUrl: string;
}

/** Storefront (catalog) design + link visibility settings, stored additively in publicProfile.catalog. */
export interface BusinessCatalogSettings {
  theme: string;
  heading: string;
  showTypeLinks: boolean;
  showPaymentLink: boolean;
  showProfileLink: boolean;
  acceptOrders: boolean;
}

export const DEFAULT_CATALOG_SETTINGS: BusinessCatalogSettings = {
  theme: 'classic-bazaar',
  heading: '',
  showTypeLinks: true,
  showPaymentLink: true,
  showProfileLink: true,
  acceptOrders: true,
};

export interface BusinessPublicProfile {
  slug: string;
  theme: string;
  layout: BusinessLayoutId;
  /** Public catalog (ecommerce storefront) design + settings. */
  catalog: BusinessCatalogSettings;
  tagline: string;
  whatsapp: string;
  whatsappLink: string;
  hours: string;
  mapUrl: string;
  social: BusinessSocialLinks;
  payment: BusinessPaymentDetails;
  licenses: BusinessLicenses;
  testimonials: BusinessTestimonial[];
}

export interface BusinessProduct {
  name: string;
  /** Brand / company / manufacturer name of the product (optional). */
  company?: string;
  category?: string;
  details?: string;
  price?: string;
  mrp?: string;
  /** Primary photo (kept for compatibility; mirrors photos[0]). */
  photoUrl?: string;
  /** All product photos in display order; the first one is the main photo. */
  photos?: string[];
  productUrl?: string;
}

/** All gallery photos for a product (photos[] with legacy photoUrl fallback). */
export function productPhotos(item: Pick<BusinessProduct, 'photos' | 'photoUrl'>): string[] {
  const list = Array.isArray(item.photos) ? item.photos : [];
  const merged = [...list, item.photoUrl || '']
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean);
  return Array.from(new Set(merged));
}

/** Only allow http(s) product links from catalog data. */
export function safeProductLink(raw: string | null | undefined): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

export interface PublicBusinessPageData {
  slug: string;
  businessName: string;
  businessType: string;
  businessCategory: string;
  about: string;
  address: string;
  location: string;
  mobile: string;
  email: string;
  website: string;
  ctaText: string;
  ctaPhone: string;
  ctaWebsite: string;
  logoUrl: string;
  profilePhotoUrl: string;
  photos: string[];
  items: BusinessProduct[];
  faqs: Array<{ question: string; answer: string }>;
  businessSegments: string[];
  topics: string[];
  publicProfile: BusinessPublicProfile;
}

export const EMPTY_PUBLIC_PROFILE: BusinessPublicProfile = {
  slug: '',
  theme: 'royal-indigo',
  layout: 'classic',
  catalog: { ...DEFAULT_CATALOG_SETTINGS },
  tagline: '',
  whatsapp: '',
  whatsappLink: '',
  hours: '',
  mapUrl: '',
  social: {
    facebook: '',
    instagram: '',
    youtube: '',
    linkedin: '',
    twitter: '',
    website: '',
  },
  payment: {
    upiId: '',
    upiName: '',
    bankName: '',
    accountHolder: '',
    accountNumber: '',
    ifsc: '',
    branch: '',
    googlePay: '',
    phonePe: '',
    paytm: '',
    note: '',
  },
  licenses: {
    gstin: '',
    pan: '',
    fssai: '',
    foodLicense: '',
    drugLicense: '',
    tradeLicense: '',
    msme: '',
    shopEstablishment: '',
    otherLicenses: [],
  },
  testimonials: [],
};

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Normalize arbitrary JSON from the API into the full public profile shape. */
export function normalizePublicProfile(raw: any): BusinessPublicProfile {
  const src = raw && typeof raw === 'object' ? raw : {};
  const social = src.social && typeof src.social === 'object' ? src.social : {};
  const payment = src.payment && typeof src.payment === 'object' ? src.payment : {};
  const licenses = src.licenses && typeof src.licenses === 'object' ? src.licenses : {};
  const otherLicenses = (Array.isArray(licenses.otherLicenses) ? licenses.otherLicenses : [])
    .filter((entry: any) => entry && typeof entry === 'object')
    .map((entry: any) => ({ name: str(entry.name), number: str(entry.number) }))
    .filter((entry: { name: string; number: string }) => entry.name || entry.number);
  const testimonials = (Array.isArray(src.testimonials) ? src.testimonials : [])
    .filter((entry: any) => entry && typeof entry === 'object')
    .map((entry: any) => {
      const rawRating = Number(entry.rating);
      const rating = Number.isFinite(rawRating) ? Math.max(0, Math.min(5, Math.round(rawRating))) : 0;
      return {
        name: str(entry.name),
        role: str(entry.role),
        text: str(entry.text),
        rating,
        photoUrl: str(entry.photoUrl),
      };
    })
    .filter((entry: BusinessTestimonial) => entry.name || entry.text)
    .slice(0, 30);
  const catalogRaw = src.catalog && typeof src.catalog === 'object' ? src.catalog : {};
  const catalogBool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  const catalog: BusinessCatalogSettings = {
    theme: str(catalogRaw.theme).toLowerCase().replace(/[^a-z0-9-]/g, '') || DEFAULT_CATALOG_SETTINGS.theme,
    heading: str(catalogRaw.heading).slice(0, 120),
    showTypeLinks: catalogBool(catalogRaw.showTypeLinks, DEFAULT_CATALOG_SETTINGS.showTypeLinks),
    showPaymentLink: catalogBool(catalogRaw.showPaymentLink, DEFAULT_CATALOG_SETTINGS.showPaymentLink),
    showProfileLink: catalogBool(catalogRaw.showProfileLink, DEFAULT_CATALOG_SETTINGS.showProfileLink),
    acceptOrders: catalogBool(catalogRaw.acceptOrders, DEFAULT_CATALOG_SETTINGS.acceptOrders),
  };
  return {
    slug: str(src.slug),
    theme: str(src.theme) || 'royal-indigo',
    layout: normalizeBusinessLayout(src.layout),
    catalog,
    tagline: str(src.tagline),
    whatsapp: str(src.whatsapp),
    whatsappLink: str(src.whatsappLink),
    hours: str(src.hours),
    mapUrl: str(src.mapUrl),
    social: {
      facebook: str(social.facebook),
      instagram: str(social.instagram),
      youtube: str(social.youtube),
      linkedin: str(social.linkedin),
      twitter: str(social.twitter),
      website: str(social.website),
    },
    payment: {
      upiId: str(payment.upiId),
      upiName: str(payment.upiName),
      bankName: str(payment.bankName),
      accountHolder: str(payment.accountHolder),
      accountNumber: str(payment.accountNumber),
      ifsc: str(payment.ifsc),
      branch: str(payment.branch),
      googlePay: str(payment.googlePay),
      phonePe: str(payment.phonePe),
      paytm: str(payment.paytm),
      note: str(payment.note),
    },
    licenses: {
      gstin: str(licenses.gstin),
      pan: str(licenses.pan),
      fssai: str(licenses.fssai),
      foodLicense: str(licenses.foodLicense),
      drugLicense: str(licenses.drugLicense),
      tradeLicense: str(licenses.tradeLicense),
      msme: str(licenses.msme),
      shopEstablishment: str(licenses.shopEstablishment),
      otherLicenses,
    },
    testimonials,
  };
}

/** URL-safe slug — mirrors the API's slugifyBusinessName(). */
export function slugifyBusinessSlug(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/** Effective public page slug from the saved profile (owner slug first, else business name). */
export function effectivePublicSlug(publicSlug: string | null | undefined, publicProfileSlug: string, businessName: string): string {
  return (
    slugifyBusinessSlug(publicSlug || '') ||
    slugifyBusinessSlug(publicProfileSlug) ||
    slugifyBusinessSlug(businessName) ||
    'business'
  );
}

/** Public path served by the web app. */
export function publicBusinessPath(slug: string): string {
  return `/business/${encodeURIComponent(slug || 'business')}`;
}

/** Public ecommerce catalog (storefront) path for a business. */
export function publicCatalogPath(slug: string): string {
  return `${publicBusinessPath(slug)}/catalog`;
}

/** Public product detail page path inside a catalog. */
export function publicCatalogProductPath(slug: string, productId: string | number): string {
  return `${publicCatalogPath(slug)}/products/${encodeURIComponent(String(productId))}`;
}

/** Catalog section anchors (payment link, profile link, type filters). */
export function publicCatalogPaymentPath(slug: string): string {
  return `${publicCatalogPath(slug)}#payment`;
}

export function publicCatalogTypePath(slug: string, category: string): string {
  return `${publicCatalogPath(slug)}?category=${encodeURIComponent(category)}`;
}

/** Digits-only phone number accepted by wa.me (defaults to India country code for 10-digit numbers). */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/** Build a wa.me link with an optional prefilled message. */
export function buildWhatsAppLink(number: string | null | undefined, message?: string): string {
  const digits = normalizeWhatsAppNumber(number);
  if (!digits) return '';
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/** Normalize a social/website link entered with or without https://. */
export function normalizeExternalLink(raw: string | null | undefined): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(value)) return `https://${value}`;
  return value;
}

/** Convert an address to a Google Maps search URL (owner mapUrl wins when provided). */
export function buildMapLink(address: string, explicitMapUrl?: string | null): string {
  const explicit = normalizeExternalLink(explicitMapUrl || '');
  if (explicit) return explicit;
  const query = String(address || '').trim();
  if (!query) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function telLink(phone: string | null | undefined): string {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

export function mailLink(email: string | null | undefined): string {
  const value = String(email || '').trim();
  return value ? `mailto:${value}` : '';
}
