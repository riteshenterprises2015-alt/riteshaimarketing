import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { db } from '../../lib/db';
import { encrypt } from '../../lib/encryption';
import {
  META_PROVIDER,
  getMetaIntegrationSummary,
  isMetaEnvManaged,
  verifyMetaSetup,
} from '../../services/social-publishing';

const router = Router();

const META_DOCS_URL = 'https://developers.facebook.com/apps/';

const MetaSetupSchema = z.object({
  appId: z
    .string()
    .trim()
    .regex(/^\d{6,30}$/, 'App ID must be the numeric App ID from Meta (6–30 digits).'),
  appSecret: z
    .string()
    .trim()
    .min(8, 'App Secret looks too short. Copy the full App Secret from Meta → App Settings → Basic.')
    .max(256, 'App Secret is too long.')
    .optional()
    .or(z.literal('')),
});

// ============================================================================
// GET /api/settings/integrations — owner-only integration setup status
// Never returns secret values.
// ============================================================================
router.get(
  '/settings/integrations',
  authenticate,
  authorize('owner'),
  async (_req: Request, res: Response) => {
    const meta = await getMetaIntegrationSummary();
    res.json({
      meta,
      docsUrl: META_DOCS_URL,
      message: 'Meta App Secret is stored encrypted and is never returned by the API.',
    });
  }
);

// ============================================================================
// PUT /api/settings/integrations/meta — save Meta App ID + App Secret (owner)
// Stored encrypted; makes the Facebook Page & Instagram Connect buttons active.
// ============================================================================
router.put(
  '/settings/integrations/meta',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = MetaSetupSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid Meta app credentials',
        details: parsed.error.issues,
      });
    }

    if (isMetaEnvManaged()) {
      return res.status(409).json({
        error:
          'Facebook/Instagram OAuth is managed by server environment variables. Update FACEBOOK_APP_ID / FACEBOOK_APP_SECRET in Vercel instead.',
        envManaged: true,
      });
    }

    const existing = await db.integrationConfig.findUnique({ where: { provider: META_PROVIDER } });
    const appSecret = (parsed.data.appSecret || '').trim();
    if (!appSecret && !existing) {
      return res.status(400).json({
        error: 'App Secret is required the first time you save Meta credentials.',
      });
    }

    const saved = await db.integrationConfig.upsert({
      where: { provider: META_PROVIDER },
      update: {
        appId: parsed.data.appId,
        ...(appSecret ? { appSecretEncrypted: encrypt(appSecret) } : {}),
        updatedBy: req.user!.id,
      },
      create: {
        provider: META_PROVIDER,
        appId: parsed.data.appId,
        appSecretEncrypted: encrypt(appSecret),
        updatedBy: req.user!.id,
      },
    });

    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'integration_config_updated',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: { provider: META_PROVIDER, appId: saved.appId, secretUpdated: !!appSecret },
      },
    });

    res.json({
      message: 'Meta App credentials saved (encrypted). Facebook Page and Instagram Connect buttons are now active.',
      meta: await getMetaIntegrationSummary(),
    });
  }
);

// ============================================================================
// POST /api/settings/integrations/meta/verify — live check against Meta (owner)
// Confirms the App ID/Secret are valid and that both redirect URIs are
// whitelisted in the Meta app (returns a per-check checklist, never the secret).
// ============================================================================
router.post(
  '/settings/integrations/meta/verify',
  authenticate,
  authorize('owner'),
  async (_req: Request, res: Response) => {
    try {
      const result = await verifyMetaSetup();
      res.json(result);
    } catch (err: any) {
      res.status(502).json({
        ok: false,
        appName: null,
        checks: [],
        error: err?.message || 'Could not verify Meta setup right now',
      });
    }
  }
);

// ============================================================================
// DELETE /api/settings/integrations/meta — remove saved Meta app credentials
// ============================================================================
router.delete(
  '/settings/integrations/meta',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    if (isMetaEnvManaged()) {
      return res.status(409).json({
        error:
          'Facebook/Instagram OAuth is managed by server environment variables, so there is nothing saved in the app to remove.',
        envManaged: true,
      });
    }

    const existing = await db.integrationConfig.findUnique({ where: { provider: META_PROVIDER } });
    if (!existing) {
      return res.json({
        message: 'No saved Meta App credentials were found.',
        meta: await getMetaIntegrationSummary(),
      });
    }

    await db.integrationConfig.delete({ where: { provider: META_PROVIDER } });
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'integration_config_deleted',
        resourceType: 'integration_config',
        resourceId: existing.id,
        details: { provider: META_PROVIDER },
      },
    });

    res.json({
      message: 'Saved Meta App credentials removed. Facebook & Instagram are not configured until new credentials are saved.',
      meta: await getMetaIntegrationSummary(),
    });
  }
);

export default router;
