import { z } from 'zod';

// ============================================================================
// Content Schemas
// ============================================================================

export const ContentTopicSchema = z.object({
  title: z.string().min(1).max(200),
  category: z.enum([
    'customer_problem',
    'product_feature',
    'offer',
    'general_businessman_topic',
  ]),
  description: z.string().optional(),
  business_segment: z.enum([
    'retail_trader',
    'wholesaler',
    'accountant',
    'manufacturer',
    'fmcg',
    'medical',
    'general',
  ]).optional(),
  keywords: z.array(z.string()).optional(),
  is_active: z.boolean().optional(),
});

/** Partial update payload for PATCH /api/content/topics/:id (all fields optional). */
export const ContentTopicUpdateSchema = ContentTopicSchema.partial();

export const CONTENT_SEGMENT_VALUES = [
  'retail_trader',
  'wholesaler',
  'accountant',
  'manufacturer',
  'fmcg',
  'medical',
  'general',
] as const;

export const CONTENT_FORMAT_VALUES = [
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
] as const;

const HttpUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .url('Must be a valid URL')
  .refine((value) => /^https?:\/\//i.test(value), 'Only http(s) URLs are allowed');

export const ContentItemCreateSchema = z.object({
  topic_id: z.string().uuid().optional().nullable(),
  title: z.string().min(1).max(300),
  format: z.enum(CONTENT_FORMAT_VALUES),
  target_platforms: z.array(z.enum(['youtube', 'facebook', 'instagram', 'linkedin', 'google_ads', 'meta_ads'])).min(1),
  business_segment: z.enum(CONTENT_SEGMENT_VALUES).optional(),
  scheduled_for: z.string().datetime().optional().nullable(),
  priority: z.number().int().min(0).max(10).optional(),
  // Optional first version fields so a post can be composed (message + URL) in one call.
  caption: z.string().trim().max(5000).optional(),
  hook: z.string().trim().max(500).optional(),
  script: z.string().max(10000).optional(),
  cta: z.string().trim().max(500).optional(),
  hashtags: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  target_url: HttpUrlSchema.optional().nullable(),
  // Optional externally hosted image/video URL (useful for videos above the upload size limit).
  media_url: HttpUrlSchema.optional().nullable(),
  media_type: z.enum(['image', 'video']).optional(),
});

export const ContentItemUpdateSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  format: z.enum(CONTENT_FORMAT_VALUES).optional(),
  target_platforms: z.array(z.enum(['youtube', 'facebook', 'instagram', 'linkedin', 'google_ads', 'meta_ads'])).optional(),
  status: z.enum([
    'draft', 'pending_approval', 'approved', 'rejected', 'modification_requested', 'published', 'failed', 'archived'
  ]).optional(),
  scheduled_for: z.string().datetime().optional().nullable(),
  priority: z.number().int().min(0).max(10).optional(),
  business_segment: z.enum(CONTENT_SEGMENT_VALUES).optional(),
  target_url: HttpUrlSchema.optional().nullable(),
  // Attach externally hosted media (e.g. a large video uploaded to a CDN/Drive direct link).
  media_url: HttpUrlSchema.optional().nullable(),
  media_type: z.enum(['image', 'video']).optional(),
});

const NullableEditText = (max: number) => z.string().trim().max(max).nullable().optional();

/**
 * Full content edit (post settings + latest version text + optional per-platform
 * captions). Any edit that changes what would be published invalidates earlier
 * approvals. Editing already PUBLISHED content creates a new DRAFT revision so
 * the live post is never silently changed.
 */
export const ContentItemEditSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    format: z.enum(CONTENT_FORMAT_VALUES).optional(),
    target_platforms: z
      .array(z.enum(['youtube', 'facebook', 'instagram', 'linkedin', 'google_ads', 'meta_ads']))
      .min(1)
      .optional(),
    business_segment: z.enum(CONTENT_SEGMENT_VALUES).optional(),
    priority: z.number().int().min(0).max(10).optional(),
    target_url: HttpUrlSchema.nullable().optional(),
    scheduled_for: z.string().datetime().nullable().optional(),
    // Version text (applied to the latest version)
    caption: NullableEditText(5000),
    hook: NullableEditText(500),
    script: NullableEditText(10000),
    cta: NullableEditText(500),
    hashtags: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
    image_prompt: NullableEditText(2000),
    youtube_title: NullableEditText(300),
    youtube_description: NullableEditText(5000),
    facebook_caption: NullableEditText(5000),
    instagram_caption: NullableEditText(5000),
    linkedin_post: NullableEditText(5000),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Provide at least one field to update',
  });

export const ContentScheduleQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const ContentScheduleSchema = z.object({
  content_item_id: z.string().uuid(),
  scheduled_for: z.string().datetime().nullable().optional(),
  send_for_approval: z.boolean().optional(),
  whatsapp_to: z.string().trim().min(1).max(40).optional(),
});

export const ContentItemScheduleSchema = ContentScheduleSchema.omit({ content_item_id: true });

export const ContentVersionCreateSchema = z.object({
  content_item_id: z.string().uuid().optional(),
  hook: z.string().optional(),
  script: z.string().optional(),
  image_prompt: z.string().optional(),
  caption: z.string().optional(),
  hashtags: z.array(z.string()).optional(),
  youtube_title: z.string().optional(),
  youtube_description: z.string().optional(),
  facebook_caption: z.string().optional(),
  instagram_caption: z.string().optional(),
  linkedin_post: z.string().optional(),
  cta: z.string().optional(),
  platform_metadata: z.record(z.string(), z.any()).optional(),
  target_url: HttpUrlSchema.optional().nullable(),
});

// ============================================================================
// Auth Schemas
// ============================================================================

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8),
});

export const RegisterSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8),
  full_name: z.string().min(1).max(100),
  role: z.enum(['owner', 'admin', 'marketer', 'viewer']).optional(),
  phone: z.string().optional(),
});

export const ChangePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8).max(200),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const ResetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(256),
  password: z.string().min(8).max(200),
});

export const RecoverPasswordSchema = z.object({
  email: z.string().trim().email(),
  recovery_code: z.string().trim().min(4).max(100),
  new_password: z.string().min(8).max(200),
});

// ============================================================================
// WhatsApp Approval Schemas
// ============================================================================

export const ApprovalDecisionSchema = z.object({
  content_item_id: z.string().uuid(),
  approval_id: z.string().uuid().optional(),
  decision: z.enum(['approved', 'rejected', 'modification_requested']),
  modification_notes: z.string().optional(),
});

export const WhatsAppWebhookSchema = z.object({
  message_sid: z.string(),
  from: z.string(),
  body: z.string(),
  timestamp: z.string(),
});

// ============================================================================
// Social Media Schemas
// ============================================================================

export const SocialAccountConnectSchema = z.object({
  platform: z.enum(['youtube', 'facebook', 'instagram', 'linkedin']),
  code: z.string(),
});

export const PublishContentSchema = z.object({
  content_item_id: z.string().uuid(),
  platform: z.enum(['youtube', 'facebook', 'instagram', 'linkedin']),
  scheduled_for: z.string().datetime().optional().nullable(),
});

// ============================================================================
// Google Ads Schemas
// ============================================================================

export const GoogleAdsCampaignCreateSchema = z.object({
  campaign_name: z.string().min(1).max(200),
  campaign_type: z.enum(['search', 'display', 'performance_max', 'shopping']),
  budget_amount_cents: z.number().int().positive(),
  targeting: z.record(z.string(), z.any()).optional(),
  keywords: z.array(z.object({
    keyword: z.string(),
    match_type: z.enum(['broad', 'phrase', 'exact']),
  })).optional(),
  ad_copy: z.record(z.string(), z.any()).optional(),
  landing_page_url: z.string().url().optional(),
});

export const GoogleAdsKeywordResearchSchema = z.object({
  seed_keywords: z.array(z.string()).min(1),
  location_id: z.string().optional(),
  language_id: z.string().optional(),
});

// ============================================================================
// Meta Ads Schemas
// ============================================================================

export const MetaAdsCampaignCreateSchema = z.object({
  campaign_name: z.string().min(1).max(200),
  objective: z.enum(['awareness', 'traffic', 'leads', 'sales']),
  budget_amount_cents: z.number().int().positive(),
  targeting: z.record(z.string(), z.any()).optional(),
  creatives: z.array(z.record(z.string(), z.any())).optional(),
});

// ============================================================================
// Meta Ads Schemas (Phase 7)
// ============================================================================

export const MetaAdsAudienceSuggestionsSchema = z.object({
  product_or_service: z.string().min(1),
  target_segment: z.enum(['retail_trader', 'wholesaler', 'accountant', 'manufacturer', 'general']).optional(),
  location: z.string().optional(),
  age_range: z.string().optional(),
});

export const MetaAdsCreativeSuggestionsSchema = z.object({
  campaign_goal: z.string().min(1),
  product_or_service: z.string().min(1),
  target_segment: z.enum(['retail_trader', 'wholesaler', 'accountant', 'manufacturer', 'general']).optional(),
  call_to_action: z.string().min(1),
});

export const MetaAdsBudgetRecommendationSchema = z.object({
  daily_budget_cents: z.number().int().positive(),
  target_reach: z.number().int().positive(),
  average_cpm_cents: z.number().int().positive(),
});

export const MetaAdsCampaignUpdateSchema = z.object({
  campaign_name: z.string().min(1).max(200).optional(),
  status: z.enum(['active', 'paused', 'archived']).optional(),
  budget_amount_cents: z.number().int().positive().optional(),
});

export const MetaAdsCampaignPerformanceSchema = z.object({
  ad_account_id: z.string().optional(),
  campaign_id: z.string().optional(),
  start_date: z.string().date().optional(),
  end_date: z.string().date().optional(),
});

// ============================================================================
// Business Profile Schema
// ============================================================================

export const BusinessProfileSchema = z.object({
  business_name: z.string().min(1).max(200),
  business_type: z.string().min(1).max(200),
  location: z.string().min(1).max(200),
  website: z.string().url().optional().nullable(),
  brand_voice: z.string().optional(),
  cta_text: z.string().optional(),
  cta_phone: z.string().optional(),
  cta_website: z.string().url().optional().nullable(),
  brand_colors: z.record(z.string(), z.string()).optional(),
  logo_url: z.string().url().optional().nullable(),
  about: z.string().optional(),
});

// ============================================================================
// Analytics Query Schema
// ============================================================================

export const AnalyticsQuerySchema = z.object({
  platform: z.enum(['youtube', 'facebook', 'instagram', 'linkedin', 'google_ads', 'meta_ads']).optional(),
  start_date: z.string().date().optional(),
  end_date: z.string().date().optional(),
  group_by: z.enum(['day', 'week', 'month', 'platform', 'topic']).optional(),
});

// ============================================================================
// AI Content Generation Schemas
// ============================================================================

/** Optional reference document attached to a simple-mode AI prompt. */
export const AIDocumentSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    mime_type: z.string().trim().min(1).max(120),
    /** Plain text extracted from txt/md/csv/json files. */
    text: z.string().max(200000).optional(),
    /** Base64 bytes for PDF/image files (no data: prefix). */
    data_base64: z.string().max(8000000).optional(),
  })
  .refine((doc) => !!(doc.text && doc.text.trim()) || !!(doc.data_base64 && doc.data_base64.trim()), {
    message: 'Each document needs text or data_base64 content.',
  });

export const AIGenerateSchema = z
  .object({
    content_type: z
      .enum([
        'hook',
        'script',
        'image_prompt',
        'caption',
        'hashtags',
        'youtube',
        'facebook',
        'instagram',
        'linkedin',
        'variation',
        'all',
      ])
      .optional(),
    /** Simple mode: free-form prompt from the AI Generator. */
    prompt: z.string().trim().max(6000, 'Prompt is too long (max 6000 characters).').optional(),
    /** Simple mode: optional documents attached to the prompt. */
    documents: z.array(AIDocumentSchema).max(8, 'You can attach up to 8 documents.').optional(),
    topic: z.string().optional(),
    customer_problem: z.string().optional(),
    product_feature: z.string().optional(),
    business_segment: z.enum(CONTENT_SEGMENT_VALUES).optional(),
    marketing_offer: z.string().optional(),
    cta: z.string().optional(),
    brand_voice: z.string().optional(),
    platform: z.string().optional(),
    tone: z.enum(['professional', 'engaging', 'friendly', 'urgent', 'trustworthy']).optional(),
    language: z.string().optional(),
    num_variations: z.number().int().min(1).max(10).optional(),
  })
  .refine((value) => !!(value.prompt && value.prompt.trim()) || !!(value.topic && value.topic.trim()) || !!value.content_type, {
    message: 'Write a prompt (or topic) to generate content.',
  });

export const AIApplyToContentSchema = z.object({
  content_item_id: z.string().uuid(),
  version_number: z.number().int().positive().optional(),
  hook: z.string().optional(),
  script: z.string().optional(),
  image_prompt: z.string().optional(),
  caption: z.string().optional(),
  hashtags: z.array(z.string()).optional(),
  youtube_title: z.string().optional(),
  youtube_description: z.string().optional(),
  facebook_caption: z.string().optional(),
  instagram_caption: z.string().optional(),
  linkedin_post: z.string().optional(),
  cta: z.string().optional(),
});

// ============================================================================
// WhatsApp Approval Schemas
// ============================================================================

export const WhatsAppSendForApprovalSchema = z.object({
  content_item_id: z.string().uuid(),
  whatsapp_to: z.string().trim().min(1).max(40).optional(),
});

// ============================================================================
// Social Publishing Schemas
// ============================================================================

export const SocialConnectSchema = z.object({
  platform: z.enum(['youtube', 'facebook', 'instagram', 'linkedin']),
  code: z.string(),
});

export const SocialPublishSchema = z.object({
  content_item_id: z.string().uuid(),
  platform: z.enum(['youtube', 'facebook', 'instagram', 'linkedin']),
  social_account_id: z.string().uuid(),
  scheduled_for: z.string().datetime().optional().nullable(),
});

// ============================================================================
// Google Ads Schemas
// ============================================================================

export const GoogleAdsAccountInfoSchema = z.object({
  customerId: z.string(),
  currency: z.string(),
  timeZone: z.string(),
  canManageCustomers: z.boolean(),
});

export const GoogleAdsAdCopySchema = z.object({
  headline_theme: z.string().min(1),
  description_theme: z.string().optional(),
  call_to_action: z.string().min(1),
  business_segment: z.enum(['retail_trader', 'wholesaler', 'accountant', 'manufacturer', 'general']).optional(),
});

export const GoogleAdsBudgetRecommendationSchema = z.object({
  daily_budget_cents: z.number().int().positive(),
  target_clicks_per_day: z.number().int().positive(),
  average_cpc_cents: z.number().int().positive(),
});

export const GoogleAdsCampaignUpdateSchema = z.object({
  campaign_name: z.string().min(1).max(200).optional(),
  status: z.enum(['enabled', 'paused', 'removed']).optional(),
  budget_amount_cents: z.number().int().positive().optional(),
});

export const GoogleAdsConversionTrackingSchema = z.object({
  conversion_name: z.string().min(1),
  conversion_type: z.enum(['purchase', 'lead', 'sign_up', 'add_to_cart', 'phone_call']),
  category: z.enum(['purchase', 'lead', 'sign_up', 'add_to_cart', 'phone_call']).optional(),
  value: z.number().optional(),
  count_type: z.enum(['one_per_click', 'every_per_click']).optional(),
});

export const GoogleAdsCampaignPerformanceSchema = z.object({
  customer_id: z.string().optional(),
  campaign_id: z.string().optional(),
  start_date: z.string().date().optional(),
  end_date: z.string().date().optional(),
});

export const GoogleAdsLandingPageSuggestionsSchema = z.object({
  theme: z.string().min(1),
});

// ============================================================================
// Lead Management Schemas
// ============================================================================

export const LeadCreateSchema = z.object({
  name: z.string().min(1).max(200),
  phone: z.string().min(5).max(20),
  email: z.string().email().optional(),
  source: z.enum([
    'FACEBOOK_COMMENT',
    'INSTAGRAM_COMMENT',
    'INSTAGRAM_DM',
    'META_LEAD_AD',
    'WHATSAPP_DIRECT',
    'WEBSITE',
    'REFERRAL',
    'OTHER',
  ]),
  sourcePlatform: z.string().optional(),
  sourcePostId: z.string().optional(),
  sourceCommentId: z.string().optional(),
  sourceAdId: z.string().optional(),
  interest: z.string().optional(),
  budget: z.string().optional(),
  timeline: z.string().optional(),
  notes: z.string().optional(),
});

export const LeadUpdateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  phone: z.string().min(5).max(20).optional(),
  email: z.string().email().optional(),
  status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'CLOSED_WON', 'CLOSED_LOST']).optional(),
  interest: z.string().optional(),
  budget: z.string().optional(),
  timeline: z.string().optional(),
  notes: z.string().optional(),
  assignedTo: z.string().uuid().optional(),
  nextFollowUpAt: z.string().datetime().optional().nullable(),
});

export const LeadActivityCreateSchema = z.object({
  leadId: z.string().uuid(),
  type: z.enum([
    'MESSAGE_RECEIVED',
    'AUTO_RESPONSE_SENT',
    'MANUAL_RESPONSE_SENT',
    'STATUS_CHANGED',
    'CALL_MADE',
    'MEETING_BOOKED',
    'SALE_CLOSED',
    'NOTE_ADDED',
  ]),
  direction: z.enum(['inbound', 'outbound']),
  message: z.string().optional(),
  whatsappMessageSid: z.string().optional(),
  autoResponded: z.boolean().optional(),
  requiresApproval: z.boolean().optional(),
});

export const LeadStatsSchema = z.object({
  period: z.enum(['7d', '30d', '90d']).optional().default('30d'),
});
