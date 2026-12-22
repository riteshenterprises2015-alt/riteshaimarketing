export * from './schemas';

// ============================================================================
// Shared Types
// ============================================================================

export type UserRole = 'owner' | 'admin' | 'marketer' | 'viewer';

export type ContentStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'modification_requested'
  | 'published'
  | 'failed'
  | 'archived';

export type ContentFormat =
  | 'short_video'
  | 'image_post'
  | 'carousel'
  | 'text_post'
  | 'reel'
  | 'youtube_video'
  | 'ad_copy'
  | 'pdf'
  | 'blog'
  | 'whatsapp_message';

export type MediaType = 'image' | 'video' | 'thumbnail' | 'voiceover' | 'subtitle';

export type MediaStatus = 'queued' | 'processing' | 'ready' | 'failed';

export type SocialPlatform = 'youtube' | 'facebook' | 'instagram' | 'linkedin';

export type AdsPlatform = 'google_ads' | 'meta_ads';

export type JobType =
  | 'publish'
  | 'media_generate'
  | 'metrics_sync'
  | 'ads_sync'
  | 'weekly_report';

export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'retried';

export type ApprovalDecision = 'approved' | 'rejected' | 'modification_requested' | 'pending' | 'expired';

export type BusinessSegment =
  | 'retail_trader'
  | 'wholesaler'
  | 'accountant'
  | 'manufacturer'
  | 'fmcg'
  | 'medical'
  | 'general';

export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiError {
  code: string;
  message: string;
  statusCode: number;
  details?: unknown;
}

// ============================================================================
// Constants
// ============================================================================

export const APP_NAME = 'Ritesh AI Marketing';
export const BUSINESS_NAME = 'Ritesh Enterprises';
export const BUSINESS_DESCRIPTION = 'MargERP accounting & inventory software sales & service — India';

export const CONTENT_FORMATS: ContentFormat[] = [
  'short_video',
  'image_post',
  'carousel',
  'text_post',
  'reel',
  'youtube_video',
  'ad_copy',
  'pdf',
  'blog',
  'whatsapp_message',
];

export const SOCIAL_PLATFORMS: SocialPlatform[] = ['youtube', 'facebook', 'instagram', 'linkedin'];

export const ADS_PLATFORMS: AdsPlatform[] = ['google_ads', 'meta_ads'];

export const USER_ROLES: UserRole[] = ['owner', 'admin', 'marketer', 'viewer'];

export const CONTENT_STATUSES: ContentStatus[] = [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'modification_requested',
  'published',
  'failed',
  'archived',
];

export const APPROVAL_EXPIRY_HOURS = 48; // Approval expires after 48 hours

export const MAX_ADS_BUDGET_INR = 1000000; // ₹10 lakh hard cap per campaign

export const AI_MODEL = 'nemotron-3.5-lightning';
