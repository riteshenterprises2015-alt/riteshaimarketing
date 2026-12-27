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
  details?: string;
  price?: string;
  photoUrl?: string;
}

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

function parseItems(value: unknown): BusinessItem[] {
  if (!Array.isArray(value)) return [];
  const out: BusinessItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const name = asString((entry as any).name);
    if (!name) continue;
    const details = asString((entry as any).details);
    const price = asString((entry as any).price);
    const photoUrl = asString((entry as any).photoUrl);
    out.push({
      name,
      ...(details ? { details } : {}),
      ...(price ? { price } : {}),
      ...(photoUrl ? { photoUrl } : {}),
    });
  }
  return out;
}

/** Convert a Prisma BusinessProfile row into the normalized profile shape. */
export function serializeBusinessProfile(row: any): BusinessProfileData {
  if (!row) return { ...DEFAULT_BUSINESS_PROFILE };
  const address = asString(row.address) || asString(row.location) || '';
  const location = asString(row.location) || address || DEFAULT_BUSINESS_PROFILE.location;
  return {
    businessName: asString(row.businessName) || DEFAULT_BUSINESS_PROFILE.businessName,
    businessType: asString(row.businessType) || DEFAULT_BUSINESS_PROFILE.businessType,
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
  };
}

export interface LoadedBusinessProfile {
  profile: BusinessProfileData;
  /** true when a saved BusinessProfile row exists in the database. */
  saved: boolean;
  updatedAt: string | null;
}

async function findProfileRow(): Promise<any | null> {
  try {
    const delegate = (db as any)?.businessProfile;
    if (!delegate || typeof delegate.findFirst !== 'function') return null;
    return await delegate.findFirst({ orderBy: { updatedAt: 'desc' } });
  } catch {
    return null;
  }
}

/** Load the owner-managed business profile, falling back to safe defaults. */
export async function getBusinessProfile(): Promise<LoadedBusinessProfile> {
  const row = await findProfileRow();
  if (!row) {
    return { profile: { ...DEFAULT_BUSINESS_PROFILE }, saved: false, updatedAt: null };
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
      if (item.details) bits.push(truncate(item.details, 500));
      if (item.price) bits.push(`Price: ${truncate(item.price, 120)}`);
      if (item.photoUrl) bits.push(`Photo: ${item.photoUrl}`);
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
