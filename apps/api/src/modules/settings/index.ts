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
import {
  deleteIntegrationConfig,
  FAL_INTEGRATION_PROVIDER,
  getFalIntegrationSummary,
  getWhatsAppIntegrationSummary,
  readStoredWhatsAppConfig,
  resolveWhatsAppConfig,
  saveFalConfig,
  saveWhatsAppConfig,
  StoredWhatsAppConfig,
  WHATSAPP_INTEGRATION_PROVIDER,
  WhatsAppProviderId,
} from '../../services/integrations';
import { normalizePhoneNumber, toTwilioAddress, whatsAppService } from '../../services/whatsapp';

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
    const [whatsapp, fal] = await Promise.all([
      getWhatsAppIntegrationSummary(),
      getFalIntegrationSummary(),
    ]);
    res.json({
      meta,
      whatsapp,
      fal,
      docsUrl: META_DOCS_URL,
      message: 'Integration secrets are stored encrypted and are never returned by the API.',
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

// ============================================================================
// WhatsApp delivery setup (owner-only): Twilio WhatsApp or Meta Cloud API.
// Saved credentials are encrypted and override env/MOCK mode at runtime.
// ============================================================================

const WhatsAppSetupSchema = z.object({
  provider: z.enum(['twilio', 'meta-whatsapp-business']),
  twilioAccountSid: z.string().trim().max(80).optional().default(''),
  twilioAuthToken: z.string().trim().max(500).optional().default(''),
  twilioFrom: z.string().trim().max(60).optional().default(''),
  metaPhoneNumberId: z.string().trim().max(80).optional().default(''),
  metaAccessToken: z.string().trim().max(3000).optional().default(''),
  metaAppSecret: z.string().trim().max(500).optional().default(''),
  metaVerifyToken: z.string().trim().max(200).optional().default(''),
  metaBusinessAccountId: z.string().trim().max(80).optional().default(''),
  ownerWhatsAppNumber: z.string().trim().max(40).optional().default(''),
});

function isValidPhone(raw: string): boolean {
  return /^\+\d{8,15}$/.test(normalizePhoneNumber(raw));
}

router.put(
  '/settings/integrations/whatsapp',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = WhatsAppSetupSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid WhatsApp settings',
        details: parsed.error.issues,
      });
    }
    const input = parsed.data;
    const provider = input.provider as WhatsAppProviderId;
    const existing = await readStoredWhatsAppConfig();
    const sameProvider = existing?.provider === provider ? existing : null;

    let ownerWhatsAppNumber: string | undefined = existing?.ownerWhatsAppNumber;
    if (input.ownerWhatsAppNumber) {
      if (!isValidPhone(input.ownerWhatsAppNumber)) {
        return res.status(400).json({
          error: 'Owner WhatsApp number must include country code, e.g. +919604919747.',
        });
      }
      ownerWhatsAppNumber = normalizePhoneNumber(input.ownerWhatsAppNumber);
    } else if (Object.prototype.hasOwnProperty.call(req.body || {}, 'ownerWhatsAppNumber')) {
      // Blank input clears a saved override and falls back to the server env number.
      ownerWhatsAppNumber = undefined;
    }

    let payload: StoredWhatsAppConfig;
    if (provider === 'twilio') {
      const accountSid = (input.twilioAccountSid || sameProvider?.twilioAccountSid || '').trim();
      const authToken = (input.twilioAuthToken || sameProvider?.twilioAuthToken || '').trim();
      const fromRaw = (input.twilioFrom || sameProvider?.twilioFrom || '').trim();
      if (!/^AC[0-9a-fA-F]{32}$/.test(accountSid)) {
        return res.status(400).json({
          error: 'Twilio Account SID must start with "AC" and be 34 characters (copy it from Twilio Console).',
        });
      }
      if (authToken.length < 8) {
        return res.status(400).json({
          error: 'Twilio Auth Token is required. Copy it from Twilio Console → Account Info.',
        });
      }
      if (!fromRaw || !isValidPhone(fromRaw)) {
        return res.status(400).json({
          error: 'Twilio From number is required, e.g. whatsapp:+14155238886 (Twilio sandbox) or your WhatsApp sender number.',
        });
      }
      payload = {
        provider: 'twilio',
        twilioAccountSid: accountSid,
        twilioAuthToken: authToken,
        twilioFrom: toTwilioAddress(fromRaw),
        ownerWhatsAppNumber,
      };
    } else {
      const phoneNumberId = (input.metaPhoneNumberId || sameProvider?.metaPhoneNumberId || '').trim();
      const accessToken = (input.metaAccessToken || sameProvider?.metaAccessToken || '').trim();
      if (!/^\d{5,30}$/.test(phoneNumberId)) {
        return res.status(400).json({
          error: 'Meta Phone Number ID must be numeric (from Meta App → WhatsApp → API Setup).',
        });
      }
      if (accessToken.length < 12) {
        return res.status(400).json({
          error: 'Meta WhatsApp Access Token is required (permanent System User token recommended).',
        });
      }
      payload = {
        provider: 'meta-whatsapp-business',
        metaPhoneNumberId: phoneNumberId,
        metaAccessToken: accessToken,
        metaAppSecret: (input.metaAppSecret || sameProvider?.metaAppSecret || '').trim() || undefined,
        metaVerifyToken: (input.metaVerifyToken || sameProvider?.metaVerifyToken || '').trim() || undefined,
        metaBusinessAccountId:
          (input.metaBusinessAccountId || sameProvider?.metaBusinessAccountId || '').trim() || undefined,
        ownerWhatsAppNumber,
      };
    }

    const saved = await saveWhatsAppConfig(payload, req.user!.id);
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'integration_config_updated',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: {
          provider: WHATSAPP_INTEGRATION_PROVIDER,
          whatsappProvider: provider,
          ownerWhatsAppNumber: ownerWhatsAppNumber || null,
          secretsUpdated:
            provider === 'twilio'
              ? { twilioAuthToken: !!input.twilioAuthToken }
              : {
                  metaAccessToken: !!input.metaAccessToken,
                  metaAppSecret: !!input.metaAppSecret,
                  metaVerifyToken: !!input.metaVerifyToken,
                },
        },
      },
    });

    const summary = await getWhatsAppIntegrationSummary();
    const label = provider === 'twilio' ? 'Twilio WhatsApp' : 'Meta WhatsApp Cloud API';
    res.json({
      message: summary.configured
        ? `${label} credentials saved (encrypted). Live WhatsApp delivery is now active — send a test message to confirm.`
        : `${label} credentials saved, but they are incomplete. Please review and save again.`,
      whatsapp: summary,
    });
  }
);

router.delete(
  '/settings/integrations/whatsapp',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await db.integrationConfig.findUnique({
      where: { provider: WHATSAPP_INTEGRATION_PROVIDER },
    });
    if (existing) {
      await deleteIntegrationConfig(WHATSAPP_INTEGRATION_PROVIDER);
      await db.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'integration_config_deleted',
          resourceType: 'integration_config',
          resourceId: existing.id,
          details: { provider: WHATSAPP_INTEGRATION_PROVIDER },
        },
      });
    }
    const summary = await getWhatsAppIntegrationSummary();
    res.json({
      message: existing
        ? 'Saved WhatsApp credentials removed. Server env / MOCK mode is now used.'
        : 'No saved WhatsApp credentials were found.',
      whatsapp: summary,
    });
  }
);

router.post(
  '/settings/integrations/whatsapp/test',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const cfg = await resolveWhatsAppConfig();
    const requestedTo = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
    const toRaw = requestedTo || cfg.ownerWhatsAppNumber || '';
    if (!toRaw || !isValidPhone(toRaw)) {
      return res.status(400).json({
        success: false,
        error: 'Enter a valid WhatsApp number with country code (e.g. +919604919747) before testing.',
      });
    }
    if (cfg.mock) {
      return res.status(400).json({
        success: false,
        mock: true,
        error:
          'WhatsApp is still in MOCK mode, so no real message can be delivered. Save live Twilio or Meta credentials first.',
      });
    }
    if (!cfg.configured) {
      return res.status(400).json({
        success: false,
        error: cfg.error || 'Live WhatsApp credentials are incomplete. Save the provider credentials again.',
      });
    }

    const to = normalizePhoneNumber(toRaw);
    const result = await whatsAppService.sendTextMessage(
      to,
      '✅ Ritesh AI Marketing — WhatsApp test message.\nAapka approval channel live hai. Content approval requests isi number par aayengi; jab tak aap APPROVE nahi karenge, kuch publish nahi hoga.'
    );
    if (!result.success) {
      return res.status(502).json({
        success: false,
        provider: cfg.provider,
        to,
        error: result.error || 'WhatsApp provider rejected the test message.',
      });
    }
    res.json({
      success: true,
      provider: cfg.provider,
      to,
      messageSid: result.messageSid,
      message: `Test message sent via ${cfg.provider === 'twilio' ? 'Twilio' : 'Meta WhatsApp'} to ${to}. Check WhatsApp and reply if you received it.`,
    });
  }
);

// ============================================================================
// fal.ai image/video generation key (owner-only, encrypted, overrides FAL_KEY env)
// ============================================================================

const FalSetupSchema = z.object({
  apiKey: z.string().trim().min(8, 'fal.ai API key looks too short.').max(500, 'fal.ai API key is too long.'),
});

router.put(
  '/settings/integrations/fal',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = FalSetupSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid fal.ai API key' });
    }
    const apiKey = parsed.data.apiKey.replace(/^Key\s+/i, '').trim();
    if (/\s/.test(apiKey)) {
      return res.status(400).json({ error: 'fal.ai API key must not contain spaces.' });
    }
    const saved = await saveFalConfig(apiKey, req.user!.id);
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'integration_config_updated',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: { provider: FAL_INTEGRATION_PROVIDER, keySaved: true },
      },
    });
    res.json({
      message:
        'fal.ai API key saved (encrypted). Image & Video Studio can now use Wan 2.2, LTX Video and Nano Banana models. Generate one test image/video to confirm the key works.',
      fal: await getFalIntegrationSummary(),
    });
  }
);

router.delete(
  '/settings/integrations/fal',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await db.integrationConfig.findUnique({
      where: { provider: FAL_INTEGRATION_PROVIDER },
    });
    if (existing) {
      await deleteIntegrationConfig(FAL_INTEGRATION_PROVIDER);
      await db.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'integration_config_deleted',
          resourceType: 'integration_config',
          resourceId: existing.id,
          details: { provider: FAL_INTEGRATION_PROVIDER },
        },
      });
    }
    const fal = await getFalIntegrationSummary();
    res.json({
      message: existing
        ? fal.configured
          ? 'Saved fal.ai API key removed. The server FAL_KEY env is still active.'
          : 'Saved fal.ai API key removed. AI image/video generation is now disabled until a key is saved.'
        : 'No saved fal.ai API key was found.',
      fal,
    });
  }
);

export default router;
