/**
 * Business Profile knowledge base — single source of truth for the AI Generator.
 *
 * The owner maintains business details, contact info, logo/photos, items,
 * segments, topics and FAQs from Settings → Business Profile. Every AI prompt
 * (Gemini or Nemotron) receives this context automatically.
 *
 * Reads are defensive: if the table/row is unavailable (fresh install, DB
 * hiccup, mocked tests) callers get the built-in Ritesh Enterprises / MargERP
 * defaults instead of a crash. Writes only happen through the owner-only
 * PUT /api/settings/business-profile route.
 */
import { db } from '../../lib/db';

export interface BusinessFaq {
  question: string;
  answer: string;
}

export interface BusinessItem {
  name: string;
  /** Brand / company / manufacturer name of the product (optional). */
  company?: string;
  category?: string;
  details?: string;
  /** Selling price (e.g. "16000" or "₹16,000"). */
  price?: string;
  /** Maximum retail price, shown struck through next to the selling price. */
  mrp?: string;
  /** Primary photo URL, kept for backward compatibility (mirrors photos[0]). */
  photoUrl?: string;
  /** All product photos; the first photo is the main/primary photo. */
  photos?: string[];
  /** Optional product detail / buy link. */
  productUrl?: string;
  // ---- Extended Product Master fields (bulk item import, stock, billing) ----
  itemCode?: string;
  barcode?: string;
  partNo?: string;
  group?: string;
  rackNo?: string;
  /** Wholesale rate. */
  wholeRate?: string;
  /** Purchase rate. */
  purchaseRate?: string;
  hsn?: string;
  /** GST percentage, e.g. "18". */
  gst?: string;
  unit1?: string;
  unit2?: string;
  /** Current stock quantity (numeric string). */
  stock?: string;
  remark?: string;
}

const EXTRA_ITEM_STRING_FIELDS = [
  'itemCode',
  'barcode',
  'partNo',
  'group',
  'rackNo',
  'wholeRate',
  'purchaseRate',
  'hsn',
  'gst',
  'unit1',
  'unit2',
  'stock',
  'remark',
] as const;

/**
 * Visual layout variants for the public business page. Kept additive inside
 * the publicProfile JSON so existing rows without `layout` keep the classic
 * design by default.
 */
export const BUSINESS_LAYOUT_IDS = [
  'classic',
  'showcase',
  'spotlight',
  'editorial',
  'sidebar',
  'compact',
] as const;

export type BusinessLayoutId = (typeof BUSINESS_LAYOUT_IDS)[number];

export const DEFAULT_BUSINESS_LAYOUT: BusinessLayoutId = 'classic';

/** Normalize a stored/submitted layout id; unknown values fall back to classic. */
export function normalizeBusinessLayout(value: unknown): BusinessLayoutId {
  const raw = asString(value).toLowerCase();
  return (BUSINESS_LAYOUT_IDS as readonly string[]).includes(raw)
    ? (raw as BusinessLayoutId)
    : DEFAULT_BUSINESS_LAYOUT;
}

export interface BusinessTestimonial {
  name: string;
  role?: string;
  text: string;
  rating?: number;
  photoUrl?: string;
}

/**
 * Public catalog (storefront) design settings — additive inside publicProfile.
 * The catalog is the shareable, orderable product listing linked from the
 * public business page (`/business/<slug>/catalog`).
 */
export interface BusinessCatalogSettings {
  /** Catalog theme id (see apps/web/lib/catalog-themes.ts). */
  theme: string;
  /** Optional custom heading shown at the top of the catalog. */
  heading: string;
  /** Show quick links for each ecommerce type (category) in the catalog. */
  showTypeLinks: boolean;
  /** Show the payment link (UPI / bank details section) in the catalog. */
  showPaymentLink: boolean;
  /** Show the link back to the main business profile page. */
  showProfileLink: boolean;
  /** Accept customer orders from the catalog (name + mobile + items). */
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
  /** URL slug for the public business page (empty = auto-generated from business name). */
  slug: string;
  theme: string;
  /** Page design/layout variant (classic, showcase, spotlight, editorial, sidebar, compact). */
  layout: BusinessLayoutId;
  /** Public catalog design + link visibility settings. */
  catalog: BusinessCatalogSettings;
  tagline: string;
  whatsapp: string;
  whatsappLink: string;
  hours: string;
  mapUrl: string;
  social: {
    facebook: string;
    instagram: string;
    youtube: string;
    linkedin: string;
    twitter: string;
    website: string;
  };
  payment: {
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
  };
  licenses: {
    gstin: string;
    pan: string;
    fssai: string;
    foodLicense: string;
    drugLicense: string;
    tradeLicense: string;
    msme: string;
    shopEstablishment: string;
    otherLicenses: Array<{ name: string; number: string }>;
  };
  testimonials: BusinessTestimonial[];
}

export const DEFAULT_PUBLIC_PROFILE: BusinessPublicProfile = {
  slug: '',
  theme: 'royal-indigo',
  layout: DEFAULT_BUSINESS_LAYOUT,
  catalog: DEFAULT_CATALOG_SETTINGS,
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

export interface BusinessProfileData {
  businessName: string;
  businessType: string;
  businessCategory: string;
  address: string;
  location: string;
  mobile: string;
  email: string;
  website: string;
  brandVoice: string;
  ctaText: string;
  ctaPhone: string;
  ctaWebsite: string;
  logoUrl: string;
  profilePhotoUrl: string;
  about: string;
  businessSegments: string[];
  topics: string[];
  faqs: BusinessFaq[];
  items: BusinessItem[];
  photos: string[];
  publicProfile: BusinessPublicProfile;
}

/**
 * Built-in fallback (used until the owner saves a Business Profile). Keeps the
 * existing brand context so older flows and prompts stay coherent.
 */
export const DEFAULT_BUSINESS_PROFILE: BusinessProfileData = {
  businessName: 'Ritesh Enterprises',
  businessType: 'Software sales & service',
  businessCategory: 'MargERP accounting & inventory software partner',
  address: 'India',
  location: 'India',
  mobile: '',
  email: '',
  website: '',
  brandVoice: 'professional, trustworthy, helpful',
  ctaText: 'Call now for a free demo',
  ctaPhone: '',
  ctaWebsite: '',
  logoUrl: '',
  profilePhotoUrl: '',
  about:
    'Ritesh Enterprises is a MargERP accounting & inventory software sales & service partner in India, helping retail traders, wholesalers, distributors and manufacturers with GST billing, inventory and business automation.',
  businessSegments: [],
  topics: [],
  faqs: [],
  items: [],
  photos: [],
  publicProfile: DEFAULT_PUBLIC_PROFILE,
};

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function parseFaqs(value: unknown): BusinessFaq[] {
  if (!Array.isArray(value)) return [];
  const out: BusinessFaq[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const question = asString((entry as any).question);
    const answer = asString((entry as any).answer);
    if (question && answer) out.push({ question, answer });
  }
  return out;
}

function parseTestimonials(value: unknown): BusinessTestimonial[] {
  if (!Array.isArray(value)) return [];
  const out: BusinessTestimonial[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const name = asString((entry as any).name);
    const text = asString((entry as any).text);
    if (!name && !text) continue;
    const role = asString((entry as any).role);
    const photoUrl = asString((entry as any).photoUrl);
    const rawRating = Number((entry as any).rating);
    const rating = Number.isFinite(rawRating) ? Math.max(0, Math.min(5, Math.round(rawRating))) : 0;
    out.push({
      name,
      ...(role ? { role } : {}),
      text,
      ...(rating ? { rating } : {}),
      ...(photoUrl ? { photoUrl } : {}),
    });
    if (out.length >= 30) break;
  }
  return out;
}

function parseItems(value: unknown): BusinessItem[] {
  if (!Array.isArray(value)) return [];
  const out: BusinessItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const name = asString((entry as any).name);
    if (!name) continue;
    const company = asString((entry as any).company);
    const category = asString((entry as any).category);
    const details = asString((entry as any).details);
    const price = asString((entry as any).price);
    const mrp = asString((entry as any).mrp);
    const productUrl = asString((entry as any).productUrl);
    const legacyPhoto = asString((entry as any).photoUrl);
    const extras: Record<string, string> = {};
    for (const key of EXTRA_ITEM_STRING_FIELDS) {
      const v = asString((entry as any)[key]);
      if (v) extras[key] = v;
    }
    // Photos keep their order; the legacy single photoUrl is folded in as the
    // primary photo so older saved products render the same gallery.
    const photos = Array.from(
      new Set([...asStringArray((entry as any).photos), legacyPhoto].filter(Boolean))
    ).slice(0, 12);
    const photoUrl = legacyPhoto || photos[0] || '';
    out.push({
      name,
      ...(company ? { company } : {}),
      ...(category ? { category } : {}),
      ...(details ? { details } : {}),
      ...(price ? { price } : {}),
      ...(mrp ? { mrp } : {}),
      ...(photoUrl ? { photoUrl } : {}),
      ...(photos.length ? { photos } : {}),
      ...(productUrl ? { productUrl } : {}),
      ...extras,
    });
  }
  return out;
}

/** Normalize catalog design settings (additive, tolerant of missing/legacy values). */
export function parseCatalogSettings(value: unknown): BusinessCatalogSettings {
  const src = value && typeof value === 'object' ? (value as any) : {};
  const rawTheme = asString(src.theme).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 80);
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    theme: rawTheme || DEFAULT_CATALOG_SETTINGS.theme,
    heading: asString(src.heading).slice(0, 120),
    showTypeLinks: bool(src.showTypeLinks, DEFAULT_CATALOG_SETTINGS.showTypeLinks),
    showPaymentLink: bool(src.showPaymentLink, DEFAULT_CATALOG_SETTINGS.showPaymentLink),
    showProfileLink: bool(src.showProfileLink, DEFAULT_CATALOG_SETTINGS.showProfileLink),
    acceptOrders: bool(src.acceptOrders, DEFAULT_CATALOG_SETTINGS.acceptOrders),
  };
}

/** Normalize arbitrary stored JSON into the full public-profile shape. */
export function parsePublicProfile(value: unknown): BusinessPublicProfile {
  const src = value && typeof value === 'object' ? (value as any) : {};
  const social = src.social && typeof src.social === 'object' ? src.social : {};
  const payment = src.payment && typeof src.payment === 'object' ? src.payment : {};
  const licenses = src.licenses && typeof src.licenses === 'object' ? src.licenses : {};
  const otherRaw = Array.isArray(licenses.otherLicenses) ? licenses.otherLicenses : [];
  const otherLicenses = otherRaw
    .filter((entry: any) => entry && typeof entry === 'object')
    .map((entry: any) => ({ name: asString(entry.name), number: asString(entry.number) }))
    .filter((entry: { name: string; number: string }) => entry.name || entry.number)
    .slice(0, 20);
  return {
    slug: asString(src.slug),
    theme: asString(src.theme) || DEFAULT_PUBLIC_PROFILE.theme,
    layout: normalizeBusinessLayout(src.layout),
    catalog: parseCatalogSettings(src.catalog),
    tagline: asString(src.tagline),
    whatsapp: asString(src.whatsapp),
    whatsappLink: asString(src.whatsappLink),
    hours: asString(src.hours),
    mapUrl: asString(src.mapUrl),
    social: {
      facebook: asString(social.facebook),
      instagram: asString(social.instagram),
      youtube: asString(social.youtube),
      linkedin: asString(social.linkedin),
      twitter: asString(social.twitter),
      website: asString(social.website),
    },
    payment: {
      upiId: asString(payment.upiId),
      upiName: asString(payment.upiName),
      bankName: asString(payment.bankName),
      accountHolder: asString(payment.accountHolder),
      accountNumber: asString(payment.accountNumber),
      ifsc: asString(payment.ifsc),
      branch: asString(payment.branch),
      googlePay: asString(payment.googlePay),
      phonePe: asString(payment.phonePe),
      paytm: asString(payment.paytm),
      note: asString(payment.note),
    },
    licenses: {
      gstin: asString(licenses.gstin),
      pan: asString(licenses.pan),
      fssai: asString(licenses.fssai),
      foodLicense: asString(licenses.foodLicense),
      drugLicense: asString(licenses.drugLicense),
      tradeLicense: asString(licenses.tradeLicense),
      msme: asString(licenses.msme),
      shopEstablishment: asString(licenses.shopEstablishment),
      otherLicenses,
    },
    testimonials: parseTestimonials(src.testimonials),
  };
}

/**
 * Find the profile row behind a public slug (searching every user's profile).
 * An empty slug keeps pointing at the legacy owner page as before.
 * Returns null when no profile matches.
 */
export async function findPublicBusinessProfileRow(requestedRaw: unknown): Promise<any | null> {
  const requested = asString(requestedRaw).toLowerCase();
  const delegate: any = (db as any)?.businessProfile;
  let row: any = null;
  if (requested && delegate && typeof delegate.findMany === 'function') {
    const rows = await delegate.findMany({ orderBy: { updatedAt: 'desc' } });
    row =
      (rows || []).find((r: any) => resolvePublicSlug(serializeBusinessProfile(r)) === requested) || null;
  }
  if (!row) {
    if (requested) {
      const candidate = await delegate?.findFirst?.({ orderBy: { updatedAt: 'desc' } });
      if (candidate && resolvePublicSlug(serializeBusinessProfile(candidate)) === requested) {
        row = candidate;
      }
    } else {
      row =
        (await delegate?.findFirst?.({
          where: { userId: null },
          orderBy: { updatedAt: 'desc' },
        })) || (await delegate?.findFirst?.({ orderBy: { updatedAt: 'desc' } })) || null;
    }
  }
  if (!row) return null;
  const profile = serializeBusinessProfile(row);
  const slug = resolvePublicSlug(profile);
  if (requested && requested !== slug) return null;
  return row;
}

/**
 * Resolve which user owns a public profile row. Rows created after per-user
 * isolation carry `userId`; the single legacy row (userId NULL) belongs to the
 * business OWNER so its catalog orders still land in the owner's panel.
 */
export async function resolveProfileOwnerId(row: any): Promise<string | null> {
  if (row?.userId) return String(row.userId);
  try {
    const owner: any = await (db as any)?.user?.findFirst?.({
      where: { role: 'OWNER', deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return owner?.id ? String(owner.id) : null;
  } catch {
    return null;
  }
}

/** URL-safe slug from any text (used for public business page links). */
export function slugifyBusinessName(value: unknown): string {
  const slug = asString(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug;
}

/** Effective public slug: owner-defined slug, otherwise derived from the business name. */
export function resolvePublicSlug(profile: Pick<BusinessProfileData, 'businessName' | 'publicProfile'>): string {
  const custom = slugifyBusinessName(profile.publicProfile?.slug);
  if (custom) return custom;
  return slugifyBusinessName(profile.businessName) || 'business';
}

/**
 * Convert a Prisma BusinessProfile row into the normalized profile shape.
 * Never injects the legacy owner's (Ritesh Enterprises) defaults into a row —
 * each user's saved profile is shown exactly as stored.
 */
export function serializeBusinessProfile(row: any): BusinessProfileData {
  if (!row) return { ...DEFAULT_BUSINESS_PROFILE };
  const address = asString(row.address) || asString(row.location) || '';
  const location = asString(row.location) || address;
  return {
    businessName: asString(row.businessName),
    businessType: asString(row.businessType),
    businessCategory: asString(row.businessCategory),
    address,
    location,
    mobile: asString(row.mobile),
    email: asString(row.email),
    website: asString(row.website),
    brandVoice: asString(row.brandVoice),
    ctaText: asString(row.ctaText),
    ctaPhone: asString(row.ctaPhone),
    ctaWebsite: asString(row.ctaWebsite),
    logoUrl: asString(row.logoUrl),
    profilePhotoUrl: asString(row.profilePhotoUrl),
    about: asString(row.about),
    businessSegments: asStringArray(row.businessSegments),
    topics: asStringArray(row.topics),
    faqs: parseFaqs(row.faqs),
    items: parseItems(row.items),
    photos: asStringArray(row.photos),
    publicProfile: parsePublicProfile(row.publicProfile),
  };
}

export interface LoadedBusinessProfile {
  profile: BusinessProfileData;
  /** true when a saved BusinessProfile row exists in the database. */
  saved: boolean;
  updatedAt: string | null;
}

/** Neutral profile for a brand-new user who has not saved anything yet (never another user's data). */
export function emptyBusinessProfile(): BusinessProfileData {
  return {
    businessName: '',
    businessType: '',
    businessCategory: '',
    address: '',
    location: '',
    mobile: '',
    email: '',
    website: '',
    brandVoice: '',
    ctaText: '',
    ctaPhone: '',
    ctaWebsite: '',
    logoUrl: '',
    profilePhotoUrl: '',
    about: '',
    businessSegments: [],
    topics: [],
    faqs: [],
    items: [],
    photos: [],
    publicProfile: {
      ...DEFAULT_PUBLIC_PROFILE,
      catalog: { ...DEFAULT_CATALOG_SETTINGS },
      social: { ...DEFAULT_PUBLIC_PROFILE.social },
      payment: { ...DEFAULT_PUBLIC_PROFILE.payment },
      licenses: { ...DEFAULT_PUBLIC_PROFILE.licenses, otherLicenses: [] },
      testimonials: [],
    },
  };
}

async function findProfileRow(userId?: string, allowLegacyOwnerRow = false): Promise<any | null> {
  try {
    const delegate = (db as any)?.businessProfile;
    if (!delegate || typeof delegate.findFirst !== 'function') return null;
    if (!userId) {
      return await delegate.findFirst({ orderBy: { updatedAt: 'desc' } });
    }
    const own = await delegate.findFirst({ where: { userId }, orderBy: { updatedAt: 'desc' } });
    if (own) return own;
    if (allowLegacyOwnerRow) {
      // Legacy (pre-isolation) single row has no owner: only the business owner sees it.
      return await delegate.findFirst({ where: { userId: null }, orderBy: { updatedAt: 'desc' } });
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Load a user's business profile, falling back to safe defaults.
 * - With a userId: only that user's own row (plus the legacy unowned row for
 *   the business OWNER) is visible; new users get a neutral empty profile.
 * - Without a userId (legacy/internal callers): most recently updated row.
 */
export async function getBusinessProfile(userId?: string, role?: string): Promise<LoadedBusinessProfile> {
  const isOwner = String(role || '').toUpperCase() === 'OWNER';
  const row = await findProfileRow(userId, isOwner);
  if (!row) {
    return {
      profile:
        userId && !isOwner
          ? emptyBusinessProfile()
          : {
              ...DEFAULT_BUSINESS_PROFILE,
              publicProfile: {
                ...DEFAULT_PUBLIC_PROFILE,
                catalog: { ...DEFAULT_CATALOG_SETTINGS },
                social: { ...DEFAULT_PUBLIC_PROFILE.social },
                payment: { ...DEFAULT_PUBLIC_PROFILE.payment },
                licenses: { ...DEFAULT_PUBLIC_PROFILE.licenses, otherLicenses: [] },
                testimonials: [],
              },
            },
      saved: false,
      updatedAt: null,
    };
  }
  return {
    profile: serializeBusinessProfile(row),
    saved: true,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

function truncate(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

/** Full human-readable knowledge block injected into AI text prompts. */
export function buildBusinessKnowledgeText(profile: BusinessProfileData): string {
  const lines: string[] = [];
  const name = profile.businessName || DEFAULT_BUSINESS_PROFILE.businessName;
  lines.push(`Business name: ${name}`);
  if (profile.businessCategory) lines.push(`Business category: ${profile.businessCategory}`);
  if (profile.businessType) lines.push(`Business type: ${profile.businessType}`);
  if (profile.about) lines.push(`About: ${truncate(profile.about, 2000)}`);

  const contact: string[] = [];
  if (profile.address) contact.push(`Address: ${profile.address}`);
  if (profile.mobile) contact.push(`Mobile: ${profile.mobile}`);
  if (profile.email) contact.push(`Email: ${profile.email}`);
  if (profile.website) contact.push(`Website: ${profile.website}`);
  if (contact.length) lines.push(contact.join(' | '));

  const brand: string[] = [];
  if (profile.brandVoice) brand.push(`Brand voice: ${profile.brandVoice}`);
  if (profile.ctaText) brand.push(`Default CTA: ${profile.ctaText}`);
  if (profile.ctaPhone) brand.push(`CTA phone: ${profile.ctaPhone}`);
  if (profile.ctaWebsite) brand.push(`CTA website: ${profile.ctaWebsite}`);
  if (brand.length) lines.push(brand.join(' | '));

  if (profile.businessSegments.length) {
    lines.push(`Business segments: ${profile.businessSegments.slice(0, 30).join(', ')}`);
  }
  if (profile.topics.length) {
    lines.push(`Key topics: ${profile.topics.slice(0, 80).join('; ')}`);
  }
  if (profile.items.length) {
    lines.push('Products / items:');
    profile.items.slice(0, 60).forEach((item, idx) => {
      const bits: string[] = [];
      if (item.company) bits.push(`Company: ${truncate(item.company, 160)}`);
      if (item.category) bits.push(`Category: ${truncate(item.category, 120)}`);
      if (item.details) bits.push(truncate(item.details, 500));
      if (item.mrp) bits.push(`MRP: ${truncate(item.mrp, 120)}`);
      if (item.price) bits.push(`Price: ${truncate(item.price, 120)}`);
      if (item.productUrl) bits.push(`Product link: ${item.productUrl}`);
      const photos = item.photos && item.photos.length ? item.photos : item.photoUrl ? [item.photoUrl] : [];
      if (photos.length) bits.push(`Photos: ${photos.join(', ')}`);
      lines.push(`  ${idx + 1}. ${item.name}${bits.length ? ` — ${bits.join(' | ')}` : ''}`);
    });
  }
  if (profile.faqs.length) {
    lines.push('FAQs (use these answers for factual business questions):');
    profile.faqs.slice(0, 60).forEach((faq, idx) => {
      lines.push(`  Q${idx + 1}: ${truncate(faq.question, 300)}`);
      lines.push(`  A${idx + 1}: ${truncate(faq.answer, 900)}`);
    });
  }
  const visuals: string[] = [];
  if (profile.logoUrl) visuals.push(`Logo: ${profile.logoUrl}`);
  if (profile.profilePhotoUrl) visuals.push(`Profile photo: ${profile.profilePhotoUrl}`);
  if (profile.photos.length) visuals.push(`Photo gallery: ${profile.photos.slice(0, 20).join(', ')}`);
  if (visuals.length) lines.push(`Brand visuals: ${visuals.join(' | ')}`);

  return lines.join('\n');
}

/** System instruction tailored to the business profile. */
export function buildBusinessSystemPrompt(profile: BusinessProfileData): string {
  const name = profile.businessName || DEFAULT_BUSINESS_PROFILE.businessName;
  const descriptor = [profile.businessCategory || profile.businessType, profile.location]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(', ');
  return (
    `You are an expert AI marketing assistant for ${name}${descriptor ? ` (${descriptor})` : ''}. ` +
    'Always use the owner-provided business profile, items, FAQs, topics and attached documents as the source of truth. ' +
    'Never invent prices, contacts, addresses or offers that are not in the profile, documents or user request. ' +
    'Reply with ready-to-use content only, in the language and format the user asks for.'
  );
}
