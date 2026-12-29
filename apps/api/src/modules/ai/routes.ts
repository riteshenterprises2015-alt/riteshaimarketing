import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../lib/db';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { AIGenerateSchema, AIApplyToContentSchema } from '../../shared';
import { aiService, AIGenerateInput } from '../../services/ai';
import { GeminiApiError } from '../../services/gemini';

const router = Router();

// Helper: map snake_case body to camelCase input
function mapToInput(body: any, currentUserId?: string): AIGenerateInput {
  const documents = Array.isArray(body.documents)
    ? body.documents.map((doc: any) => ({
        name: doc.name,
        mimeType: doc.mime_type,
        ...(doc.text ? { text: doc.text } : {}),
        ...(doc.data_base64 ? { dataBase64: doc.data_base64 } : {}),
      }))
    : undefined;
  return {
    contentType: body.content_type || (body.prompt ? undefined : 'all'),
    prompt: body.prompt,
    documents,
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
    userId: currentUserId,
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
    const input = mapToInput(req.body, (req as AuthenticatedRequest).user!.id);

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
            contentType: input.contentType || 'prompt',
            mock: output.mock,
            provider: output.provider,
            model: output.model,
            topic: input.topic || (input.prompt ? input.prompt.slice(0, 160) : undefined),
            documents: input.documents?.length || 0,
          },
        },
      });

      res.json({
        ...output,
        message: output.mock
          ? 'Generated with MOCK AI (simulated, not real AI). Paste a Google Gemini API key in Social → Setup & Keys → Google Gemini API Connection (or set NEMOTRON_API_KEY and MOCK_AI=false) for real generation.'
          : output.provider === 'gemini'
            ? `Generated with Google Gemini (${output.model}).`
            : `Generated with Nemotron (${output.model}).`,
      });
    } catch (err: any) {
      if (err instanceof GeminiApiError) {
        return res.status(err.httpStatus).json({ error: err.message, code: err.code });
      }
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

    const item = await db.contentItem.findFirst({
      where: { id: content_item_id, createdBy: req.user!.id },
    });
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

    // New AI version becomes the working draft; scheduled posts publish automatically.
    await db.contentItem.update({
      where: { id: content_item_id },
      data: {
        status: 'DRAFT',
        approvedVersionId: null,
        approvedAt: null,
        approvedBy: null,
        approvalExpiresAt: null,
        rejectionReason: null,
      },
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
      message: `Version ${nextVersion} created. It becomes the latest draft version for publishing.`,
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
    try {
      res.json(await aiService.getStatus());
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Could not load AI status' });
    }
  }
);

export default router;
