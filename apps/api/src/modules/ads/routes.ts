import { Router, Request, Response } from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import { env } from '../../config';
import { db } from '../../lib/db';
import { logger } from '../../lib/logger';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import {
  GoogleAdsCampaignCreateSchema,
  GoogleAdsCampaignUpdateSchema,
  MetaAdsCampaignCreateSchema,
  MetaAdsCampaignUpdateSchema,
  MetaAdsAudienceSuggestionsSchema,
  MetaAdsCreativeSuggestionsSchema,
  MetaAdsBudgetRecommendationSchema,
  MetaAdsCampaignPerformanceSchema,
  GoogleAdsKeywordResearchSchema,
  GoogleAdsAdCopySchema,
  GoogleAdsBudgetRecommendationSchema,
  GoogleAdsConversionTrackingSchema,
  GoogleAdsCampaignPerformanceSchema,
  GoogleAdsLandingPageSuggestionsSchema,
} from '../../shared';
import { googleAdsNotConfiguredMessage, googleAdsService } from '../../services/google-ads';
import { metaAdsService } from '../../services/meta-ads';
import {
  GOOGLE_ADS_INTEGRATION_PROVIDER,
  getGoogleAdsIntegrationSummary,
  readStoredGoogleAdsConfig,
  resolveGoogleAdsConfig,
  saveGoogleAdsConfig,
} from '../../services/integrations';

const router = Router();

// Helper to extract the authenticated user
function getUser(req: Request): AuthenticatedRequest['user'] {
  const authReq = req as AuthenticatedRequest;
  return authReq.user;
}

function webBaseUrl(): string {
  const cors = (env.CORS_ORIGIN || '').split(',')[0].trim();
  return (cors || env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
}

function redirectToWeb(res: Response, pathname: string, params: Record<string, string> = {}) {
  const qs = new URLSearchParams(params).toString();
  return res.redirect(`${webBaseUrl()}${pathname}${qs ? `?${qs}` : ''}`);
}

type GoogleAdsOAuthReturn = '/social' | '/ads';

/** Signed OAuth state decides where the browser returns. Anything else goes to /ads. */
function googleAdsReturnToFromState(state: unknown): GoogleAdsOAuthReturn {
  if (typeof state !== 'string' || !state) return '/ads';
  try {
    const decoded = jwt.verify(state, env.JWT_SECRET) as { typ?: string; returnTo?: string };
    return decoded.typ === 'google_ads_oauth' && decoded.returnTo === '/social' ? '/social' : '/ads';
  } catch {
    return '/ads';
  }
}

function redirectGoogleAdsResult(
  res: Response,
  target: GoogleAdsOAuthReturn,
  kind: 'connected' | 'error',
  code: string,
  detail?: string | null
) {
  if (target === '/social') {
    return kind === 'connected'
      ? redirectToWeb(res, '/social', { connected: 'google_ads' })
      : redirectToWeb(res, '/social', {
          error: code,
          platform: 'google_ads',
          ...(detail ? { detail } : {}),
        });
  }
  return kind === 'connected'
    ? redirectToWeb(res, '/ads', { google: 'connected' })
    : redirectToWeb(res, '/ads', { google_error: code, ...(detail ? { detail } : {}) });
}

/** Safe, short OAuth failure detail for the /ads page (never leaks tokens). */
function safeOAuthDetail(message: unknown): string | null {
  if (typeof message !== 'string') return null;
  const cleaned = message
    .replace(/access_token=[^&\s]+/gi, 'access_token=[redacted]')
    .replace(/refresh_token=[^&\s]+/gi, 'refresh_token=[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 280) : null;
}

// ============================================================================
// Google Ads — Connection status + OAuth (owner connects their Google account)
// ============================================================================

router.get(
  '/google/connection',
  authenticate,
  async (_req: Request, res: Response) => {
    const summary = await getGoogleAdsIntegrationSummary();
    res.json({
      ...summary,
      message: summary.configured
        ? 'Google Ads is connected. Read-only account calls are active; campaigns still require owner approval before any change and no spend is launched automatically.'
        : summary.error ||
          'Google Ads is not connected yet. Save a Google OAuth client in Social → Setup & Keys → Google OAuth Setup, add your Google Ads Customer ID and click Connect Google Ads.',
    });
  }
);

// GET /api/ads/google/oauth/start — returns { authUrl } for the owner's Google account.
router.get(
  '/google/oauth/start',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const cfg = await resolveGoogleAdsConfig();
    if (!cfg.clientId || !cfg.clientSecret) {
      return res.status(400).json({
        error:
          'Google OAuth Client ID & Client Secret are not configured yet. Save them in Social → Setup & Keys → Google OAuth Setup (the same Google OAuth client works for YouTube and Google Ads).',
        code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
      });
    }
    // The Social page connects Google Ads inline and wants the browser back on
    // /social after consent; /ads remains the default for the Ads page button.
    const returnTo = req.query.returnTo === '/social' ? '/social' : '/ads';
    try {
      const state = jwt.sign(
        { typ: 'google_ads_oauth', userId: req.user!.id, returnTo },
        env.JWT_SECRET,
        { expiresIn: '15m' }
      );
      const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: cfg.redirectUri,
        response_type: 'code',
        scope: 'https://www.googleapis.com/auth/adwords',
        access_type: 'offline',
        prompt: 'consent',
        state,
      });
      res.json({
        authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        redirectUri: cfg.redirectUri,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Could not start Google Ads OAuth' });
    }
  }
);

// GET /api/ads/google/oauth/callback — Google redirects the browser here (no Bearer token).
router.get('/google/oauth/callback', async (req: Request, res: Response) => {
  const { code, error, state, error_description: errorDescription } = req.query as {
    code?: string;
    error?: string;
    state?: string;
    error_description?: string;
  };

  let target: GoogleAdsOAuthReturn = googleAdsReturnToFromState(state);

  if (error) {
    const detail = safeOAuthDetail(errorDescription);
    const code = `oauth_${String(error).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 60)}`;
    return redirectGoogleAdsResult(res, target, 'error', code, detail);
  }
  if (!code || typeof code !== 'string') {
    return redirectGoogleAdsResult(res, target, 'error', 'no_code');
  }
  if (!state || typeof state !== 'string') {
    return redirectGoogleAdsResult(res, '/ads', 'error', 'missing_state');
  }

  let userId = '';
  try {
    const decoded = jwt.verify(state, env.JWT_SECRET) as {
      typ?: string;
      userId?: string;
      returnTo?: string;
    };
    if (decoded.typ !== 'google_ads_oauth' || !decoded.userId) throw new Error('state mismatch');
    userId = decoded.userId;
    target = decoded.returnTo === '/social' ? '/social' : '/ads';
  } catch {
    return redirectGoogleAdsResult(res, googleAdsReturnToFromState(state), 'error', 'invalid_state');
  }

  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive || user.deletedAt) {
    return redirectGoogleAdsResult(res, target, 'error', 'invalid_user');
  }

  try {
    const cfg = await resolveGoogleAdsConfig();
    if (!cfg.clientId || !cfg.clientSecret) {
      throw new Error('Google OAuth Client ID & Client Secret are not configured.');
    }
    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const data = (await resp.json().catch(() => null)) as {
      access_token?: string;
      refresh_token?: string;
      error?: string;
      error_description?: string;
    } | null;
    if (!resp.ok || !data?.access_token) {
      throw new Error(
        `Google token exchange failed: ${data?.error_description || data?.error || `HTTP ${resp.status}`}`
      );
    }
    const existing = await readStoredGoogleAdsConfig();
    const refreshToken = data.refresh_token || existing?.refreshToken || cfg.refreshToken;
    if (!refreshToken) {
      throw new Error(
        'Google did not return a refresh token. Remove this app from myaccount.google.com/permissions and click Connect Google Ads again (offline consent is required).'
      );
    }
    const saved = await saveGoogleAdsConfig({ refreshToken }, user.id);
    await db.auditLog.create({
      data: {
        userId: user.id,
        action: 'google_ads_oauth_connect',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: { provider: 'google_ads', connected: true },
      },
    });
    return redirectGoogleAdsResult(res, target, 'connected', 'connected');
  } catch (err: any) {
    logger.error({ error: err?.message, userId: user.id }, 'Google Ads OAuth callback failed');
    const detail = safeOAuthDetail(err?.message);
    return redirectGoogleAdsResult(res, target, 'error', 'exchange_failed', detail);
  }
});

// ============================================================================
// Google Ads — Account & Info
// ============================================================================

router.get(
  '/google/account',
  authenticate,
  async (_req: Request, res: Response) => {
    const summary = await getGoogleAdsIntegrationSummary();
    if (!summary.configured) {
      // Unconfigured is an expected state, not a server error. Explain exactly
      // which settings are still missing so the /ads page can show next steps.
      const cfg = await resolveGoogleAdsConfig();
      return res.json({
        configured: false,
        info: null,
        error: summary.error || googleAdsNotConfiguredMessage(cfg),
      });
    }
    try {
      const info = await googleAdsService.getAccountInfo();
      res.json({ info, configured: true });
    } catch (err: any) {
      res.status(502).json({
        configured: true,
        info: null,
        error: err?.message || 'Google Ads account request failed',
      });
    }
  }
);

// ============================================================================
// Google Ads — Campaigns (CRUD + approval-gated writes)
// ============================================================================

router.get(
  '/google/campaigns',
  authenticate,
  async (req: Request, res: Response) => {
    const campaigns = await db.googleAdsCampaign.findMany({
      where: { createdBy: (req as AuthenticatedRequest).user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        creator: { select: { id: true, fullName: true, email: true } },
        approver: { select: { id: true, fullName: true } },
      },
    });
    res.json({ campaigns });
  }
);

router.post(
  '/google/campaigns',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(GoogleAdsCampaignCreateSchema),
  async (req: Request, res: Response) => {
    const user = getUser(req);

    // Validate budget against hard cap
    const budgetCheck = googleAdsService.validateBudget(
      req.body.budget_amount_cents
    );
    if (!budgetCheck.valid) {
      return res.status(400).json({ error: budgetCheck.error });
    }

    // Draft creation only — requires owner approval before enable
    const campaign = await db.googleAdsCampaign.create({
      data: {
        ...req.body,
        customerId: process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || '',
        status: 'DRAFT',
        requiresOwnerApproval: true,
        createdBy: user!.id,
      },
      include: { creator: { select: { id: true, fullName: true } } },
    });

    // Audit log
    await db.auditLog.create({
      data: {
        userId: user!.id,
        action: 'google_ads_campaign_draft',
        resourceType: 'google_ads_campaign',
        resourceId: campaign.id,
        details: { campaignName: campaign.campaignName },
      },
    });

    res.status(201).json({
      campaign,
      message: 'Draft created. Owner approval required before enabling.',
      approvalRequired: googleAdsService.requiresOwnerApproval(),
    });
  }
);

router.patch(
  '/google/campaigns/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(GoogleAdsCampaignUpdateSchema),
  async (req: Request, res: Response) => {
    const user = getUser(req);
    const campaign = await db.googleAdsCampaign.findUnique({
      where: { id: req.params.id },
    });
    if (!campaign || campaign.createdBy !== user!.id) {
      return res.status(404).json({ error: 'Campaign not found' });
    }

    // Validate budget if being changed
    if (req.body.budget_amount_cents) {
      const budgetCheck = googleAdsService.validateBudget(
        req.body.budget_amount_cents
      );
      if (!budgetCheck.valid) {
        return res.status(400).json({ error: budgetCheck.error });
      }
    }

    // Status changes require owner approval
    if (req.body.status && campaign.status !== req.body.status) {
      if (googleAdsService.requiresOwnerApproval()) {
        return res.status(403).json({
          error: 'Owner approval required to change campaign status',
          requiresApproval: true,
          campaignId: campaign.id,
        });
      }
    }

    const updated = await db.googleAdsCampaign.update({
      where: { id: req.params.id },
      data: req.body,
      include: {
        creator: { select: { id: true, fullName: true } },
        approver: { select: { id: true, fullName: true } },
      },
    });

    await db.auditLog.create({
      data: {
        userId: user!.id,
        action: 'google_ads_campaign_update',
        resourceType: 'google_ads_campaign',
        resourceId: campaign.id,
        details: req.body,
      },
    });

    res.json({ campaign: updated });
  }
);

router.post(
  '/google/campaigns/:id/approve',
  authenticate,
  authorize('owner'),
  async (req, res) => {
    const user = getUser(req);
    const existing = await db.googleAdsCampaign.findFirst({
      where: { id: req.params.id, createdBy: user!.id },
      select: { id: true },
    });
    if (!existing) return res.status(404).json({ error: 'Campaign not found' });
    const campaign = await db.googleAdsCampaign.update({
      where: { id: req.params.id },
      data: {
        status: 'APPROVED',
        approvedBy: user!.id,
        approvedAt: new Date(),
      },
      include: { creator: { select: { id: true, fullName: true } } },
    });

    await db.auditLog.create({
      data: {
        userId: user!.id,
        action: 'google_ads_campaign_approve',
        resourceType: 'google_ads_campaign',
        resourceId: campaign.id,
        details: { campaignName: campaign.campaignName },
      },
    });

    res.json({
      campaign,
      message: 'Campaign approved. Not yet enabled — no spend occurred.',
    });
  }
);

// ============================================================================
// Google Ads — Keyword Research
// ============================================================================

router.post(
  '/google/keywords/research',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(GoogleAdsKeywordResearchSchema),
  async (req, res) => {
    const ideas = await googleAdsService.researchKeywords(req.body);
    res.json({ ideas, count: ideas.length });
  }
);

// ============================================================================
// Google Ads — Ad Copy Generation
// ============================================================================

router.post(
  '/google/ad-copy/generate',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(GoogleAdsAdCopySchema),
  async (req, res) => {
    const variants = await googleAdsService.generateAdCopy(req.body);
    res.json({ variants, count: variants.length });
  }
);

// ============================================================================
// Google Ads — Budget & Bid Recommendations
// ============================================================================

router.post(
  '/google/budget/recommend',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(GoogleAdsBudgetRecommendationSchema),
  async (req, res) => {
    const rec = googleAdsService.getBudgetRecommendation(req.body);
    res.json(rec);
  }
);

// ============================================================================
// Google Ads — Landing Page Suggestions
// ============================================================================

router.post(
  '/google/landing-pages/suggest',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(GoogleAdsLandingPageSuggestionsSchema),
  async (req, res) => {
    const suggestions = googleAdsService.getLandingPageSuggestions(req.body.theme);
    res.json({ suggestions, count: suggestions.length });
  }
);

// ============================================================================
// Google Ads — Conversion Tracking
// ============================================================================

router.post(
  '/google/conversion-tracking/setup',
  authenticate,
  authorize('owner'),
  validateBody(GoogleAdsConversionTrackingSchema),
  async (req, res) => {
    // Conversion tracking setup guidance — stored as audit log entry.
    // AuditLog.resourceId is a UUID column, so use the saved Google Ads row id
    // (or the owner's user id when nothing is saved yet), never 0.
    const owner = getUser(req)!;
    const savedAds = await db.integrationConfig
      .findUnique({ where: { provider: GOOGLE_ADS_INTEGRATION_PROVIDER }, select: { id: true } })
      .catch(() => null);
    await db.auditLog.create({
      data: {
        userId: owner.id,
        action: 'google_ads_conversion_tracking_setup',
        resourceType: 'google_ads_conversion',
        resourceId: savedAds?.id || owner.id,
        details: req.body,
      },
    });

    res.json({
      message: 'Conversion tracking setup guidance recorded.',
      instructions: [
        '1. Create the conversion action in Google Ads UI',
        '2. Install the Google Ads tag (gtag.js) on your website',
        '3. Add the conversion tracking snippet to your thank-you page',
        '4. Verify conversion tracking is recording data',
      ],
      note: 'No spend occurs until campaigns are explicitly enabled by owner approval.',
    });
  }
);

// ============================================================================
// Google Ads — Campaign Performance
// ============================================================================

router.get(
  '/google/performance',
  authenticate,
  validateBody(GoogleAdsCampaignPerformanceSchema),
  async (_req, res) => {
    const performance = await googleAdsService.getCampaignPerformance(
      (_req as any).query?.customer_id
    );
    res.json({ performance, count: performance.length });
  }
);

// ============================================================================
// Meta Ads — Campaigns (existing, kept for reference)
// ============================================================================

router.get(
  '/meta/campaigns',
  authenticate,
  async (req: Request, res: Response) => {
    const campaigns = await db.metaAdsCampaign.findMany({
      where: { createdBy: (req as AuthenticatedRequest).user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        creator: { select: { id: true, fullName: true, email: true } },
        approver: { select: { id: true, fullName: true } },
      },
    });
    res.json({ campaigns });
  }
);

router.post(
  '/meta/campaigns',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(MetaAdsCampaignCreateSchema),
  async (req, res) => {
    const user = getUser(req);
    const campaign = await db.metaAdsCampaign.create({
      data: {
        ...req.body,
        adAccountId: process.env.META_AD_ACCOUNT_ID || '',
        status: 'DRAFT',
        requiresOwnerApproval: true,
        createdBy: user!.id,
      },
      include: { creator: { select: { id: true, fullName: true } } },
    });

    await db.auditLog.create({
      data: {
        userId: user!.id,
        action: 'meta_ads_campaign_draft',
        resourceType: 'meta_ads_campaign',
        resourceId: campaign.id,
        details: { campaignName: campaign.campaignName },
      },
    });

    res.status(201).json({
      campaign,
      message: 'Draft created. Owner approval required before launching.',
    });
  }
);

router.post(
  '/meta/campaigns/:id/approve',
  authenticate,
  authorize('owner'),
  async (req, res) => {
    const user = getUser(req);
    const existing = await db.metaAdsCampaign.findFirst({
      where: { id: req.params.id, createdBy: user!.id },
      select: { id: true },
    });
    if (!existing) return res.status(404).json({ error: 'Campaign not found' });
    const campaign = await db.metaAdsCampaign.update({
      where: { id: req.params.id },
      data: {
        status: 'APPROVED',
        approvedBy: user!.id,
        approvedAt: new Date(),
      },
    });

    await db.auditLog.create({
      data: {
        userId: user!.id,
        action: 'meta_ads_campaign_approve',
        resourceType: 'meta_ads_campaign',
        resourceId: campaign.id,
        details: { campaignName: campaign.campaignName },
      },
    });

    res.json({
      campaign,
      message: 'Campaign approved. Not yet launched — no spend occurred.',
    });
  }
);

// ============================================================================
// Meta Ads — Account Info
// ============================================================================

router.get(
  '/meta/account',
  authenticate,
  async (_req: Request, res: Response) => {
    try {
      const info = await metaAdsService.getAccountInfo();
      res.json({ info, configured: true });
    } catch (err: any) {
      // Unconfigured state is reported honestly without an error status.
      res.json({
        configured: false,
        error: err.message || 'Meta Ads not configured',
      });
    }
  }
);

// ============================================================================
// Meta Ads — Campaign Update (approval-gated)
// ============================================================================

router.patch(
  '/meta/campaigns/:id',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(MetaAdsCampaignUpdateSchema),
  async (req: Request, res: Response) => {
    const user = getUser(req);
    const campaign = await db.metaAdsCampaign.findUnique({
      where: { id: req.params.id },
    });
    if (!campaign || campaign.createdBy !== user!.id) {
      return res.status(404).json({ error: 'Campaign not found' });
    }

    // Validate budget if being changed
    if (req.body.budget_amount_cents) {
      const budgetCheck = metaAdsService.validateBudget(
        req.body.budget_amount_cents
      );
      if (!budgetCheck.valid) {
        return res.status(400).json({ error: budgetCheck.error });
      }
    }

    // Status changes require owner approval
    if (req.body.status && campaign.status !== req.body.status) {
      if (metaAdsService.requiresOwnerApproval()) {
        return res.status(403).json({
          error: 'Owner approval required to change campaign status',
          requiresApproval: true,
          campaignId: campaign.id,
        });
      }
    }

    const updated = await db.metaAdsCampaign.update({
      where: { id: req.params.id },
      data: req.body,
      include: {
        creator: { select: { id: true, fullName: true } },
        approver: { select: { id: true, fullName: true } },
      },
    });

    await db.auditLog.create({
      data: {
        userId: user!.id,
        action: 'meta_ads_campaign_update',
        resourceType: 'meta_ads_campaign',
        resourceId: campaign.id,
        details: req.body,
      },
    });

    res.json({ campaign: updated });
  }
);

// ============================================================================
// Meta Ads — Audience Suggestions
// ============================================================================

router.post(
  '/meta/audiences/suggest',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(MetaAdsAudienceSuggestionsSchema),
  async (req, res) => {
    const suggestions = await metaAdsService.getAudienceSuggestions(req.body);
    res.json({ suggestions, count: suggestions.length });
  }
);

// ============================================================================
// Meta Ads — Creative Suggestions
// ============================================================================

router.post(
  '/meta/creatives/suggest',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(MetaAdsCreativeSuggestionsSchema),
  async (req, res) => {
    const suggestions = await metaAdsService.getCreativeSuggestions(req.body);
    res.json({ suggestions, count: suggestions.length });
  }
);

// ============================================================================
// Meta Ads — Budget & Bid Recommendations
// ============================================================================

router.post(
  '/meta/budget/recommend',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(MetaAdsBudgetRecommendationSchema),
  async (req, res) => {
    const rec = metaAdsService.getBudgetRecommendation(req.body);
    res.json(rec);
  }
);

// ============================================================================
// Meta Ads — Campaign Performance
// ============================================================================

router.get(
  '/meta/performance',
  authenticate,
  async (_req: Request, res: Response) => {
    const performance = await metaAdsService.getCampaignPerformance();
    res.json({ performance, count: performance.length });
  }
);

export default router;
