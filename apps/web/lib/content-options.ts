export const CONTENT_FORMATS: Array<{ value: string; label: string; short: string; legacy?: boolean }> = [
  { value: 'image_post', label: 'Image Post', short: 'Image' },
  { value: 'text_post', label: 'Text Post', short: 'Text' },
  // Legacy format kept only so older saved items still show a readable label.
  { value: 'whatsapp_message', label: 'Message (legacy)', short: 'Message', legacy: true },
  { value: 'reel', label: 'Reel', short: 'Reel' },
  { value: 'short_video', label: 'Short Video', short: 'Short Video' },
  // Kept only so older saved items still display a readable label.
  { value: 'youtube_video', label: 'Video (legacy)', short: 'Video', legacy: true },
  { value: 'carousel', label: 'Carousel', short: 'Carousel' },
  { value: 'ad_copy', label: 'Ad Copy', short: 'Ad Copy' },
  { value: 'pdf', label: 'PDF (Brochure / Guide)', short: 'PDF' },
  { value: 'blog', label: 'Blog / Article', short: 'Blog' },
];

/** Formats offered when creating or editing content (excludes retired legacy formats). */
export const CONTENT_FORMAT_OPTIONS = CONTENT_FORMATS.filter((f) => !f.legacy);

export const SEGMENTS: Array<{ value: string; label: string }> = [
  { value: 'fmcg', label: 'FMCG' },
  { value: 'medical', label: 'Medical / Pharma' },
  { value: 'retail_trader', label: 'Retail Trader' },
  { value: 'wholesaler', label: 'Wholesaler' },
  { value: 'accountant', label: 'Accountant' },
  { value: 'manufacturer', label: 'Manufacturer' },
  { value: 'general', label: 'General' },
];

/** Platforms that are live for publishing and offered in content forms. */
export const PLATFORMS: Array<{ value: string; label: string }> = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
];

/** Readable labels for older saved items that may still reference retired platforms. */
export const LEGACY_PLATFORM_LABELS: Record<string, string> = {
  youtube: 'YouTube (legacy)',
  linkedin: 'LinkedIn (legacy)',
  google_ads: 'Google Ads (legacy)',
  meta_ads: 'Meta Ads (legacy)',
};

export function platformLabel(value?: string | null): string {
  if (!value) return '—';
  const key = String(value).trim().toLowerCase();
  return PLATFORMS.find((p) => p.value === key)?.label || LEGACY_PLATFORM_LABELS[key] || key;
}

export const CATEGORIES: Array<{ value: string; label: string }> = [
  { value: 'customer_problem', label: 'Customer Problem' },
  { value: 'product_feature', label: 'Product Feature' },
  { value: 'offer', label: 'Marketing Offer' },
  { value: 'general_businessman_topic', label: 'General Businessman Topic' },
];

export const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  DRAFT: { label: 'Draft', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  PENDING_APPROVAL: { label: 'Pending Approval', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Approved', color: 'bg-green-100 text-green-800 border-green-200' },
  REJECTED: { label: 'Rejected', color: 'bg-red-100 text-red-800 border-red-200' },
  MODIFICATION_REQUESTED: { label: 'Modification Requested', color: 'bg-orange-100 text-orange-800 border-orange-200' },
  PUBLISHED: { label: 'Published', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  FAILED: { label: 'Failed', color: 'bg-red-100 text-red-800 border-red-200' },
  ARCHIVED: { label: 'Archived', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export const STATUS_FILTERS = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PUBLISHED', 'REJECTED'];

export function formatLabel(value?: string | null): string {
  if (!value) return '—';
  return CONTENT_FORMATS.find((f) => f.value === value)?.label || value.replace(/_/g, ' ');
}

export function segmentLabel(value?: string | null): string {
  if (!value) return '—';
  return SEGMENTS.find((s) => s.value === value)?.label || value.replace(/_/g, ' ');
}

export function statusInfo(status?: string | null): { label: string; color: string } {
  const key = String(status || 'DRAFT').toUpperCase();
  return STATUS_CONFIG[key] || { label: key.replace(/_/g, ' '), color: 'bg-slate-100 text-slate-700 border-slate-200' };
}

export function categoryLabel(value?: string | null): string {
  if (!value) return '—';
  return CATEGORIES.find((c) => c.value === value)?.label || value.replace(/_/g, ' ');
}
