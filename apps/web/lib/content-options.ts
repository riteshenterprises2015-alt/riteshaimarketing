import { COMING_SOON } from './feature-flags';

export const CONTENT_FORMATS: Array<{ value: string; label: string; short: string }> = [
  { value: 'image_post', label: 'Image Post', short: 'Image' },
  { value: 'text_post', label: 'Text Post', short: 'Text' },
  { value: 'whatsapp_message', label: 'WhatsApp Message', short: 'WhatsApp Msg' },
  { value: 'reel', label: 'Reel', short: 'Reel' },
  { value: 'short_video', label: 'Short Video', short: 'Short Video' },
  { value: 'youtube_video', label: 'YouTube Video', short: 'YouTube Video' },
  { value: 'carousel', label: 'Carousel', short: 'Carousel' },
  { value: 'ad_copy', label: 'Ad Copy', short: 'Ad Copy' },
  { value: 'pdf', label: 'PDF (Brochure / Guide)', short: 'PDF' },
  { value: 'blog', label: 'Blog / Article', short: 'Blog' },
];

export const SEGMENTS: Array<{ value: string; label: string }> = [
  { value: 'fmcg', label: 'FMCG' },
  { value: 'medical', label: 'Medical / Pharma' },
  { value: 'retail_trader', label: 'Retail Trader' },
  { value: 'wholesaler', label: 'Wholesaler' },
  { value: 'accountant', label: 'Accountant' },
  { value: 'manufacturer', label: 'Manufacturer' },
  { value: 'general', label: 'General' },
];

export const PLATFORMS: Array<{ value: string; label: string; comingSoon?: boolean }> = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'linkedin', label: 'LinkedIn', comingSoon: COMING_SOON.linkedinConnection },
  { value: 'google_ads', label: 'Google Ads' },
  { value: 'meta_ads', label: 'Meta Ads' },
];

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
