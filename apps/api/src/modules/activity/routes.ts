/**
 * Per-user Activity Log + Login Records API.
 *
 * Strictly self-scoped for every role (OWNER/ADMIN included): a signed-in user
 * only ever sees their own audit events and their own sign-in history.
 *
 * GET /api/activity         own activity log (what was added, edited, uploaded, deleted, published, ...)
 * GET /api/activity/logins  own login records (date, time, method, IP, device)
 */
import { Router, Response } from 'express';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth';
import { db } from '../../lib/db';

const router = Router();

// Scoped to /activity* so this router (mounted at /api) never intercepts other
// routes such as /api/cron/scheduled-posts.
router.use('/activity', authenticate);

const IST_OFFSET_MS = 330 * 60 * 1000;
const LOGIN_ACTION = 'user_login';

export type ActivityCategoryId =
  | 'orders'
  | 'catalog'
  | 'content'
  | 'media'
  | 'publishing'
  | 'leads'
  | 'ads'
  | 'settings'
  | 'account'
  | 'other';

export const ACTIVITY_CATEGORIES: Array<{ id: ActivityCategoryId; label: string }> = [
  { id: 'orders', label: 'Orders' },
  { id: 'catalog', label: 'Catalog & Products' },
  { id: 'content', label: 'Content' },
  { id: 'media', label: 'Media' },
  { id: 'publishing', label: 'Publishing & Social' },
  { id: 'leads', label: 'Leads' },
  { id: 'ads', label: 'Ads' },
  { id: 'settings', label: 'Settings & Integrations' },
  { id: 'account', label: 'Account & Login' },
  { id: 'other', label: 'Other' },
];

interface ActionMeta {
  label: string;
  category: ActivityCategoryId;
}

export const ACTIVITY_ACTIONS: Record<string, ActionMeta> = {
  // Orders
  order_placed: { label: 'New order received', category: 'orders' },
  order_status_updated: { label: 'Order status updated', category: 'orders' },
  orders_exported: { label: 'Orders exported', category: 'orders' },
  // Field Sales: Master + Deal
  outlet_created: { label: 'Outlet added', category: 'orders' },
  outlet_updated: { label: 'Outlet updated', category: 'orders' },
  outlet_deleted: { label: 'Outlet deleted', category: 'orders' },
  outlets_imported: { label: 'Outlets imported from Excel', category: 'orders' },
  staff_created: { label: 'Staff member added', category: 'orders' },
  staff_updated: { label: 'Staff member updated', category: 'orders' },
  staff_deleted: { label: 'Staff member deleted', category: 'orders' },
  task_master_created: { label: 'Task Master item added', category: 'orders' },
  task_master_updated: { label: 'Task Master item updated', category: 'orders' },
  task_master_deleted: { label: 'Task Master item deleted', category: 'orders' },
  complaint_master_created: { label: 'Complaint Master item added', category: 'orders' },
  complaint_master_updated: { label: 'Complaint Master item updated', category: 'orders' },
  complaint_master_deleted: { label: 'Complaint Master item deleted', category: 'orders' },
  deal_created: { label: 'Deal created', category: 'orders' },
  deal_updated: { label: 'Deal updated', category: 'orders' },
  deal_deleted: { label: 'Deal deleted', category: 'orders' },
  // Catalog & products
  product_master_updated: { label: 'Products saved', category: 'catalog' },
  business_profile_updated: { label: 'Business profile saved', category: 'catalog' },
  business_profile_asset_uploaded: { label: 'Image uploaded', category: 'catalog' },
  business_profile_asset_deleted: { label: 'Image deleted', category: 'catalog' },
  // Content
  content_create: { label: 'Content created', category: 'content' },
  content_edit: { label: 'Content edited', category: 'content' },
  content_delete: { label: 'Content deleted', category: 'content' },
  content_archive: { label: 'Content archived', category: 'content' },
  content_topic_updated: { label: 'Topic updated', category: 'content' },
  content_topic_deleted: { label: 'Topic deleted', category: 'content' },
  content_revision_created: { label: 'Content revision created', category: 'content' },
  ai_apply_to_content: { label: 'AI draft applied to content', category: 'content' },
  ai_content_generate: { label: 'AI content generated', category: 'content' },
  // Media
  media_upload: { label: 'Media uploaded', category: 'media' },
  media_generate: { label: 'Media generated', category: 'media' },
  media_delete: { label: 'Media deleted', category: 'media' },
  media_attach: { label: 'Media attached', category: 'media' },
  media_attach_url: { label: 'Media linked', category: 'media' },
  media_remove: { label: 'Media removed', category: 'media' },
  media_ai_generate_submitted: { label: 'AI media generation started', category: 'media' },
  media_ai_generate_ready: { label: 'AI media ready', category: 'media' },
  media_ai_generate_failed: { label: 'AI media generation failed', category: 'media' },
  // Publishing / social / approvals
  social_publish: { label: 'Post published', category: 'publishing' },
  social_publish_retry: { label: 'Post publish retried', category: 'publishing' },
  social_publish_cancel: { label: 'Scheduled post cancelled', category: 'publishing' },
  social_oauth_connect: { label: 'Social account connected', category: 'publishing' },
  social_oauth_started: { label: 'Social connect started', category: 'publishing' },
  social_account_disconnect: { label: 'Social account disconnected', category: 'publishing' },
  scheduled_publish_lock: { label: 'Scheduled publishing run', category: 'publishing' },
  approval_invalidated: { label: 'Approval invalidated', category: 'publishing' },
  whatsapp_approval_sent: { label: 'WhatsApp approval sent', category: 'publishing' },
  whatsapp_approval_resent: { label: 'WhatsApp approval resent', category: 'publishing' },
  whatsapp_approval_manual_requested: { label: 'Manual approval requested', category: 'publishing' },
  whatsapp_approval_send_failed: { label: 'WhatsApp approval failed to send', category: 'publishing' },
  whatsapp_approval_resend_failed: { label: 'WhatsApp approval failed to resend', category: 'publishing' },
  whatsapp_approval_expired_stale_version: { label: 'Stale approval expired', category: 'publishing' },
  whatsapp_delivery_failed: { label: 'WhatsApp delivery failed', category: 'publishing' },
  whatsapp_approval_mode_updated: { label: 'WhatsApp approval mode updated', category: 'settings' },
  // Leads
  lead_response_approved_sent: { label: 'Lead response sent', category: 'leads' },
  // Ads
  google_ads_oauth_connect: { label: 'Google Ads connected', category: 'ads' },
  google_ads_campaign_draft: { label: 'Google Ads campaign drafted', category: 'ads' },
  google_ads_campaign_update: { label: 'Google Ads campaign updated', category: 'ads' },
  google_ads_campaign_approve: { label: 'Google Ads campaign approved', category: 'ads' },
  google_ads_conversion_tracking_setup: { label: 'Google Ads conversion tracking set up', category: 'ads' },
  meta_ads_campaign_draft: { label: 'Meta Ads campaign drafted', category: 'ads' },
  meta_ads_campaign_update: { label: 'Meta Ads campaign updated', category: 'ads' },
  meta_ads_campaign_approve: { label: 'Meta Ads campaign approved', category: 'ads' },
  analytics_metrics_sync: { label: 'Analytics metrics synced', category: 'ads' },
  analytics_weekly_report_sent: { label: 'Weekly analytics report sent', category: 'ads' },
  metrics_sync: { label: 'Metrics synced', category: 'ads' },
  // Settings
  integration_config_updated: { label: 'Integration settings saved', category: 'settings' },
  integration_config_deleted: { label: 'Integration settings removed', category: 'settings' },
  integration_config_verified: { label: 'Integration connection verified', category: 'settings' },
  // Account
  user_login: { label: 'Signed in', category: 'account' },
};

function parsePositiveInt(value: unknown, fallback: number, max: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function parseDateBoundary(value: unknown, endOfDay = false): Date | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map((n) => Number.parseInt(n, 10));
    const startUtc = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - IST_OFFSET_MS;
    return new Date(endOfDay ? startUtc + 24 * 60 * 60 * 1000 - 1 : startUtc);
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function startOfIndiaDay(now = new Date()): Date {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  istNow.setUTCHours(0, 0, 0, 0);
  return new Date(istNow.getTime() - IST_OFFSET_MS);
}

function actionMeta(action: string): ActionMeta {
  return ACTIVITY_ACTIONS[action] || { label: action.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), category: 'other' };
}

function cleanText(value: unknown, max = 140): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function listNames(value: unknown, max = 3): string {
  if (!Array.isArray(value)) return '';
  const names = value.map((v) => cleanText(v, 60)).filter(Boolean);
  if (!names.length) return '';
  return names.slice(0, max).join(', ') + (names.length > max ? ` +${names.length - max} more` : '');
}

/** Build a short, human-readable, secret-free summary for an activity entry. */
export function summarizeActivity(action: string, detailsRaw: unknown): string {
  const d = detailsRaw && typeof detailsRaw === 'object' ? (detailsRaw as Record<string, any>) : {};
  switch (action) {
    case 'order_placed':
      return `Order ${cleanText(d.orderNo, 40)} placed by ${cleanText(d.customerName, 60) || 'customer'} (${Number(d.totalQuantity) || 0} item(s))`;
    case 'order_status_updated':
      return `Order ${cleanText(d.orderNo, 40)}: ${cleanText(d.from, 20)} → ${cleanText(d.to, 20)}${d.remark ? ` — ${cleanText(d.remark, 100)}` : ''}`;
    case 'orders_exported':
      return `Exported ${Number(d.count) || 0} order(s) as ${cleanText(d.format, 10).toUpperCase() || 'XLSX'}`;
    case 'product_master_updated': {
      const total = Number(d.items) || 0;
      const bits: string[] = [];
      const added = listNames(d.added);
      const updated = listNames(d.updated);
      const removed = listNames(d.removed);
      if (added) bits.push(`Added: ${added}`);
      if (updated) bits.push(`Updated: ${updated}`);
      if (removed) bits.push(`Removed: ${removed}`);
      return `${total} product(s) in catalog${bits.length ? ` — ${bits.join('; ')}` : ''}`;
    }
    case 'business_profile_updated':
      return `Business profile ${cleanText(d.businessName, 80) || 'saved'}`;
    case 'business_profile_asset_uploaded':
      return `${cleanText(d.kind, 24) || 'Image'} uploaded${d.originalName ? `: ${cleanText(d.originalName, 80)}` : ''}`;
    case 'business_profile_asset_deleted':
      return `${cleanText(d.kind, 24) || 'Image'} deleted`;
    case 'content_create':
    case 'content_edit':
    case 'content_delete':
    case 'content_archive': {
      const title = cleanText(d.title || d.topic || d.headline || '', 80);
      return title || cleanText(d.platform, 40) || '';
    }
    case 'social_publish': {
      const platform = cleanText(d.platform, 30);
      const id = cleanText(d.externalId || d.postId || d.remoteId || '', 40);
      return `${platform ? `${platform} ` : ''}${id ? `post ${id}` : 'post published'}`;
    }
    case 'user_login':
      return `Signed in with ${cleanText(d.method, 20) || 'password'}`;
    case 'integration_config_updated':
    case 'integration_config_deleted':
    case 'integration_config_verified':
      return cleanText(d.provider || d.integration || d.name, 60);
    default: {
      // Generic safe summary: first few short string fields, skipping secrets.
      const skip = /(password|secret|token|key|credential|authorization|cookie)/i;
      const parts: string[] = [];
      for (const [k, v] of Object.entries(d)) {
        if (skip.test(k)) continue;
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          const text = cleanText(v, 60);
          if (text) parts.push(`${k}: ${text}`);
        }
        if (parts.length >= 3) break;
      }
      return parts.join(', ');
    }
  }
}

function serializeActivity(row: any) {
  const action = String(row.action || '');
  const meta = actionMeta(action);
  const category = ACTIVITY_CATEGORIES.find((c) => c.id === meta.category);
  return {
    id: row.id,
    action,
    label: meta.label,
    category: meta.category,
    categoryLabel: category?.label || 'Other',
    resourceType: row.resourceType || '',
    resourceId: row.resourceId || null,
    details: row.details && typeof row.details === 'object' ? row.details : null,
    summary: summarizeActivity(action, row.details),
    ipAddress: row.ipAddress || null,
    userAgent: row.userAgent || null,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
  };
}

// ============================================================================
// GET /api/activity/logins — own sign-in history (declared before /activity params)
// ============================================================================
router.get('/activity/logins', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const page = parsePositiveInt(req.query.page, 1, 100000);
  const limit = parsePositiveInt(req.query.limit, 20, 100);
  const where = { userId: user.id, action: LOGIN_ACTION };
  const now = new Date();
  const startToday = startOfIndiaDay(now);
  const startLast7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [total, rows, todayLogins, last7DaysLogins, latest] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        userId: true,
        details: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
      },
    }),
    db.auditLog.count({ where: { ...where, createdAt: { gte: startToday } } }),
    db.auditLog.count({ where: { ...where, createdAt: { gte: startLast7Days } } }),
    db.auditLog.findFirst({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { createdAt: true },
    }),
  ]);

  const records = (Array.isArray(rows) ? rows : [])
    // Defensive: never return another user's row even if a query mock misbehaves.
    .filter((row: any) => !row?.userId || row.userId === user.id)
    .map((row: any) => {
      const details = (row.details || {}) as Record<string, unknown>;
      return {
        id: row.id,
        createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
        method: typeof details.method === 'string' ? details.method : 'password',
        ipAddress: row.ipAddress || null,
        userAgent: row.userAgent || null,
      };
    });

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    records,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    todayLogins,
    last7DaysLogins,
    lastLoginAt: latest?.createdAt ? new Date(latest.createdAt).toISOString() : null,
    trackingNote: total === 0 ? 'No sign-ins have been recorded for your account yet.' : null,
  });
});

// ============================================================================
// GET /api/activity — own activity log
// ============================================================================
router.get('/activity', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const page = parsePositiveInt(req.query.page, 1, 100000);
  const limit = parsePositiveInt(req.query.limit, 20, 100);

  const categoryRaw = String(req.query.category ?? '').trim().toLowerCase();
  const actionRaw = String(req.query.action ?? '').trim();
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const from = parseDateBoundary(req.query.from, false);
  const to = parseDateBoundary(req.query.to, true);
  if (String(req.query.from ?? '').trim() && !from) return res.status(400).json({ error: 'Invalid "from" date filter.' });
  if (String(req.query.to ?? '').trim() && !to) return res.status(400).json({ error: 'Invalid "to" date filter.' });

  const where: Record<string, any> = { userId: user.id };

  if (categoryRaw && categoryRaw !== 'all') {
    const valid = ACTIVITY_CATEGORIES.some((c) => c.id === categoryRaw);
    if (!valid) return res.status(400).json({ error: 'Unknown activity category.' });
    const actions = Object.entries(ACTIVITY_ACTIONS)
      .filter(([, meta]) => meta.category === categoryRaw)
      .map(([action]) => action);
    if (categoryRaw === 'other') {
      where.NOT = { action: { in: Object.keys(ACTIVITY_ACTIONS) } };
    } else {
      where.action = { in: actions };
    }
  } else if (actionRaw) {
    where.action = actionRaw;
  }

  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    };
  }
  if (q) {
    where.OR = [
      { action: { contains: q, mode: 'insensitive' } },
      { resourceType: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [total, rows, grouped] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        userId: true,
        action: true,
        resourceType: true,
        resourceId: true,
        details: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
      },
    }),
    db.auditLog.groupBy({
      by: ['action'],
      where: { userId: user.id },
      _count: { _all: true },
    }),
  ]);

  const countsByCategory: Record<string, number> = {};
  for (const c of ACTIVITY_CATEGORIES) countsByCategory[c.id] = 0;
  let allCount = 0;
  for (const row of (Array.isArray(grouped) ? grouped : []) as any[]) {
    const count = Number(row?._count?._all ?? 0);
    const cat = actionMeta(String(row?.action || '')).category;
    countsByCategory[cat] = (countsByCategory[cat] || 0) + count;
    allCount += count;
  }

  const entries = (Array.isArray(rows) ? rows : [])
    .filter((row: any) => !row?.userId || row.userId === user.id)
    .map(serializeActivity);

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    entries,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    categories: ACTIVITY_CATEGORIES.map((c) => ({
      id: c.id,
      label: c.label,
      count: countsByCategory[c.id] || 0,
    })),
    allCount,
  });
});

export default router;
