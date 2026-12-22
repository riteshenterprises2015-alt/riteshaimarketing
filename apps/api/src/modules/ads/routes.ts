import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../../lib/db';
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
import { googleAdsService } from '../../services/google-ads';
import { metaAdsService } from '../../services/meta-ads';

const router = Router();

// Helper to extract the authenticated user
function getUser(req: Request): AuthenticatedRequest['user'] {
  const authReq = req as AuthenticatedRequest;
  return authReq.user;
}

// ============================================================================
// Google Ads — Account & Info
// ============================================================================

router.get(
  '/google/account',
  authenticate,
  async (_req: Request, res: Response) => {
    try {
      const info = await googleAdsService.getAccountInfo();
      res.json({ info, configured: true });
    } catch (err: any) {
      // An unconfigured Ads integration is an expected state, not a client
      // error. Return 200 with configured:false so the UI can label it
      // truthfully without logging failed network requests.
      res.json({
        configured: false,
        error: err.message || 'Google Ads not configured',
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
  async (_req: Request, res: Response) => {
    const campaigns = await db.googleAdsCampaign.findMany({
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
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });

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
    // Conversion tracking setup guidance — stored as audit log entry
    await db.auditLog.create({
      data: {
        userId: getUser(req)!.id,
        action: 'google_ads_conversion_tracking_setup',
        resourceType: 'google_ads_conversion',
        resourceId: 0 as any,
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
  async (_req: Request, res: Response) => {
    const campaigns = await db.metaAdsCampaign.findMany({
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
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });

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
