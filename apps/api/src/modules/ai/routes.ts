import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { AIGenerateSchema, AIApplyToContentSchema } from '../../shared';
import { aiService, AIGenerateInput } from '../../services/ai';

const router = Router();

// Helper: map snake_case body to camelCase input
function mapToInput(body: any): AIGenerateInput {
  return {
    contentType: body.content_type,
    topic: body.topic,
    customerProblem: body.customer_problem,
    productFeature: body.product_feature,
    businessSegment: body.business_segment,
    marketingOffer: body.marketing_offer,
    cta: body.cta,
    brandVoice: body.brand_voice,
    platform: body.platform,
    tone: body.tone,
    language: body.language,
    numVariations: body.num_variations,
  };
}

/**
 * POST /api/ai/generate
 * Generate AI marketing content (hooks, scripts, captions, hashtags, etc.)
 */
router.post(
  '/generate',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(AIGenerateSchema),
  async (req: Request, res: Response) => {
    const input = mapToInput(req.body);

    try {
      const output = await aiService.generate(input);

      // Audit log
      await db.auditLog.create({
        data: {
          userId: (req as AuthenticatedRequest).user!.id,
          action: 'ai_content_generate',
          resourceType: 'ai_generation',
          resourceId: randomUUID(),
          details: {
            contentType: input.contentType,
            mock: output.mock,
            model: output.model,
            topic: input.topic,
          },
        },
      });

      res.json({
        ...output,
        message: output.mock
          ? 'Generated with MOCK AI. Set NEMOTRON_API_KEY and MOCK_AI=false for real generation.'
          : 'Generated with Nemotron 3.5 Lightning.',
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'AI generation failed' });
    }
  }
);

/**
 * POST /api/ai/apply-to-content
 * Save AI-generated content as a new version of a content item
 */
router.post(
  '/apply-to-content',
  authenticate,
  authorize('owner', 'admin', 'marketer'),
  validateBody(AIApplyToContentSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    const {
      content_item_id,
      version_number,
      hook,
      script,
      image_prompt,
      caption,
      hashtags,
      youtube_title,
      youtube_description,
      facebook_caption,
      instagram_caption,
      linkedin_post,
      cta,
    } = req.body;

    const item = await db.contentItem.findUnique({ where: { id: content_item_id } });
    if (!item) return res.status(404).json({ error: 'Content item not found' });

    // Determine version number
    const last = await db.contentVersion.findFirst({
      where: { contentItemId: content_item_id },
      orderBy: { versionNumber: 'desc' },
    });
    const nextVersion = version_number || (last?.versionNumber || 0) + 1;

    const version = await db.contentVersion.create({
      data: {
        contentItemId: content_item_id,
        versionNumber: nextVersion,
        hook,
        script,
        imagePrompt: image_prompt,
        caption,
        hashtags: hashtags ?? [],
        youtubeTitle: youtube_title,
        youtubeDescription: youtube_description,
        facebookCaption: facebook_caption,
        instagramCaption: instagram_caption,
        linkedinPost: linkedin_post,
        cta,
        createdBy: req.user!.id,
      },
    });

    // Move item to pending_approval so it goes through WhatsApp approval
    await db.contentItem.update({
      where: { id: content_item_id },
      data: { status: 'PENDING_APPROVAL' },
    });

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'ai_apply_to_content',
        resourceType: 'content_version',
        resourceId: version.id,
        details: { contentItemId: content_item_id, versionNumber: nextVersion },
      },
    });

    res.status(201).json({
      version,
      message: `Version ${nextVersion} created. Content is now pending WhatsApp approval.`,
    });
  }
);

/**
 * GET /api/ai/status
 * AI service configuration status
 */
router.get(
  '/status',
  authenticate,
  async (_req, res) => {
    res.json({
      provider: aiService.isMock() ? 'mock' : 'nemotron',
      model: aiService.isMock() ? 'mock-ai-v1' : 'nemotron-3.5-lightning',
      mock: aiService.isMock(),
      configured: !aiService.isMock(),
      message: aiService.isMock()
        ? 'Running in MOCK mode. Set NEMOTRON_API_KEY and MOCK_AI=false for real generation.'
        : 'Connected to Nemotron 3.5 Lightning.',
    });
  }
);

export default router;
