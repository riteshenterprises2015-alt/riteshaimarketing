import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize, AuthenticatedRequest } from '../../middleware/auth';
import { db } from '../../lib/db';
import { encrypt } from '../../lib/encryption';
import {
  META_PROVIDER,
  getMetaIntegrationSummary,
  isMetaEnvManaged,
  verifyGoogleSetup,
  verifyLinkedInSetup,
  verifyMetaSetup,
} from '../../services/social-publishing';
import {
  deleteIntegrationConfig,
  FAL_INTEGRATION_PROVIDER,
  GEMINI_INTEGRATION_PROVIDER,
  getFalIntegrationSummary,
  getGeminiIntegrationSummary,
  getGoogleAdsIntegrationSummary,
  getGoogleIntegrationSummary,
  getLinkedInIntegrationSummary,
  getWhatsAppIntegrationSummary,
  GOOGLE_ADS_INTEGRATION_PROVIDER,
  GOOGLE_INTEGRATION_PROVIDER,
  LINKEDIN_INTEGRATION_PROVIDER,
  normalizeGoogleAdsCustomerId,
  readStoredGoogleConfig,
  readStoredLinkedInConfig,
  readStoredWhatsAppConfig,
  readWhatsAppApprovalMode,
  resolveGeminiConfig,
  resolveWhatsAppConfig,
  saveFalConfig,
  saveGeminiConfig,
  saveGoogleAdsConfig,
  saveGoogleConfig,
  saveLinkedInConfig,
  saveWhatsAppApprovalMode,
  saveWhatsAppConfig,
  StoredGoogleAdsConfig,
  StoredWhatsAppConfig,
  WHATSAPP_APPROVAL_MODE_PROVIDER,
  WHATSAPP_INTEGRATION_PROVIDER,
  WhatsAppProviderId,
} from '../../services/integrations';
import { normalizePhoneNumber, toTwilioAddress, whatsAppService } from '../../services/whatsapp';
import {
  geminiDefaultImageModel,
  geminiDefaultTextModel,
  verifyGeminiConnection,
} from '../../services/gemini';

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
    const [whatsapp, fal, gemini, google, googleAds, linkedin] = await Promise.all([
      getWhatsAppIntegrationSummary(),
      getFalIntegrationSummary(),
      getGeminiIntegrationSummary(),
      getGoogleIntegrationSummary(),
      getGoogleAdsIntegrationSummary(),
      getLinkedInIntegrationSummary(),
    ]);
    res.json({
      meta,
      whatsapp,
      fal,
      gemini,
      google,
      googleAds,
      linkedin,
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
        ? summary.manual
          ? `${label} credentials saved (encrypted). Approval mode is currently Manual, so no automatic WhatsApp API request is sent until you switch to Automatic mode.`
          : `${label} credentials saved (encrypted). Live WhatsApp delivery is now active — send a test message to confirm.`
        : `${label} credentials saved, but they are incomplete. Please review and save again.`,
      whatsapp: summary,
    });
  }
);

const WhatsAppApprovalModeSchema = z.object({
  approvalMode: z.enum(['auto', 'manual']),
});

// Owner-only toggle between Automatic (Twilio/Meta API) and Manual WhatsApp
// Business App approval delivery. Stored in a separate IntegrationConfig row so
// saved provider credentials are never overwritten or deleted by switching.
router.put(
  '/settings/integrations/whatsapp/approval-mode',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = WhatsAppApprovalModeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'approvalMode must be "auto" (automatic WhatsApp API) or "manual" (send from your own WhatsApp).',
      });
    }
    const previous = await readWhatsAppApprovalMode();
    const approvalMode = parsed.data.approvalMode;
    const saved = await saveWhatsAppApprovalMode(approvalMode, req.user!.id);
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'whatsapp_approval_mode_updated',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: { provider: WHATSAPP_APPROVAL_MODE_PROVIDER, from: previous, to: approvalMode },
      },
    });
    const summary = await getWhatsAppIntegrationSummary();
    res.json({
      message:
        approvalMode === 'manual'
          ? 'Manual WhatsApp mode saved. No automatic WhatsApp API messages will be sent; use Open WhatsApp / copy message on the content or Approvals page, then Approve or Reject on the website.'
          : summary.configured && !summary.mock
            ? 'Automatic WhatsApp mode saved. Approval requests will be sent via the saved provider.'
            : summary.mock
              ? 'Automatic WhatsApp mode saved, but no live provider is configured yet — messages would be MOCK only. Save Twilio/Meta credentials or switch back to Manual.'
              : 'Automatic WhatsApp mode saved, but WhatsApp credentials are incomplete. Review the provider settings.',
      approvalMode: summary.approvalMode,
      manual: summary.manual,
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

// ============================================================================
// Google Gemini API key — AI Generator text + image generation
// Owner-only, stored encrypted, overrides GEMINI_API_KEY env. The key is never
// returned by any endpoint (only a masked summary + live verification checks).
// ============================================================================

const GeminiSetupSchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(10, 'Gemini API key looks too short. Copy the full key from Google AI Studio.')
    .max(500, 'Gemini API key is too long.'),
});

router.put(
  '/settings/integrations/gemini',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = GeminiSetupSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Gemini API key' });
    }
    const apiKey = parsed.data.apiKey.replace(/^["']|["']$/g, '').trim();
    if (/\s/.test(apiKey)) {
      return res.status(400).json({ error: 'Gemini API key must not contain spaces or line breaks.' });
    }
    const saved = await saveGeminiConfig(apiKey, req.user!.id);
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'integration_config_updated',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: { provider: GEMINI_INTEGRATION_PROVIDER, keySaved: true },
      },
    });
    res.json({
      message:
        'Gemini API key saved (encrypted). AI Generator can now use Google Gemini for text and image generation. Run "Verify connection" in Social → Setup & Keys → Google Gemini API Connection to confirm it works.',
      gemini: await getGeminiIntegrationSummary(),
    });
  }
);

router.post(
  '/settings/integrations/gemini/verify',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const cfg = await resolveGeminiConfig();
      const result = await verifyGeminiConnection({
        apiKey: cfg.apiKey || '',
        textModel: geminiDefaultTextModel(),
        imageModel: geminiDefaultImageModel().id,
      });
      // AuditLog.resourceId is a UUID column: use the saved integration row id
      // (or the owner's user id when the key comes from env), never "gemini".
      const savedRow = await db.integrationConfig
        .findUnique({ where: { provider: GEMINI_INTEGRATION_PROVIDER }, select: { id: true } })
        .catch(() => null);
      const textOk = result.checks.find((c) => c.id === 'text_model')?.ok ?? false;
      const imageOk = result.checks.find((c) => c.id === 'image_model')?.ok ?? false;
      await db.auditLog
        .create({
          data: {
            userId: req.user!.id,
            action: 'integration_config_verified',
            resourceType: 'integration_config',
            resourceId: savedRow?.id || req.user!.id,
            details: {
              provider: GEMINI_INTEGRATION_PROVIDER,
              ok: result.ok,
              keyValid: result.keyValid,
              textOk,
              imageOk,
              source: cfg.source,
              textModel: result.textModel,
              imageModel: result.imageModel,
            },
          },
        })
        .catch(() => {});
      res.json({
        ...result,
        source: cfg.source,
        configured: cfg.configured,
        message: result.ok
          ? `Google Gemini connection verified — live text generation (${result.textModel}) and live image generation (${result.imageModel}) succeeded.`
          : result.error || 'Google Gemini connection could not be verified.',
      });
    } catch (err: any) {
      res.status(502).json({
        ok: false,
        keyValid: false,
        checks: [],
        error: err?.message || 'Could not verify Google Gemini connection right now',
      });
    }
  }
);

router.delete(
  '/settings/integrations/gemini',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await db.integrationConfig.findUnique({
      where: { provider: GEMINI_INTEGRATION_PROVIDER },
    });
    if (existing) {
      await deleteIntegrationConfig(GEMINI_INTEGRATION_PROVIDER);
      await db.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'integration_config_deleted',
          resourceType: 'integration_config',
          resourceId: existing.id,
          details: { provider: GEMINI_INTEGRATION_PROVIDER },
        },
      });
    }
    const gemini = await getGeminiIntegrationSummary();
    res.json({
      message: existing
        ? gemini.configured
          ? 'Saved Gemini API key removed. The server GEMINI_API_KEY env is still active.'
          : 'Saved Gemini API key removed. Google Gemini text & image generation is now disabled until a key is saved.'
        : 'No saved Gemini API key was found.',
      gemini,
    });
  }
);

// ============================================================================
// Google OAuth client (owner-only, encrypted). Shared by YouTube Connect on
// /social and the Google Ads "Connect Google Ads" flow on /ads.
// ============================================================================

const GoogleSetupSchema = z.object({
  clientId: z
    .string()
    .trim()
    .min(8, 'Google OAuth Client ID looks too short. Copy it from Google Cloud Console → Credentials → OAuth 2.0 Client IDs.')
    .max(300, 'Google OAuth Client ID is too long.'),
  clientSecret: z
    .string()
    .trim()
    .max(500, 'Google OAuth Client Secret is too long.')
    .optional()
    .or(z.literal('')),
});

router.put(
  '/settings/integrations/google',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = GoogleSetupSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid Google OAuth credentials',
        details: parsed.error.issues,
      });
    }
    const clientId = parsed.data.clientId;
    if (/\s/.test(clientId)) {
      return res.status(400).json({ error: 'Google OAuth Client ID must not contain spaces.' });
    }
    const existing = await readStoredGoogleConfig();
    const newSecret = (parsed.data.clientSecret || '').trim();
    if (!newSecret && !existing?.clientSecret) {
      return res.status(400).json({
        error: 'Google OAuth Client Secret is required the first time you save credentials.',
      });
    }
    const saved = await saveGoogleConfig(clientId, newSecret || existing!.clientSecret, req.user!.id);
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'integration_config_updated',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: { provider: GOOGLE_INTEGRATION_PROVIDER, appId: saved.appId, secretUpdated: !!newSecret },
      },
    });
    const google = await getGoogleIntegrationSummary();
    const googleAds = await getGoogleAdsIntegrationSummary();
    res.json({
      message: google.configured
        ? 'Google OAuth credentials saved (encrypted). YouTube Connect is now active on /social, and Google Ads can be connected from /ads.'
        : 'Google OAuth credentials saved, but they are incomplete. Please review and save again.',
      google,
      googleAds,
    });
  }
);

router.post(
  '/settings/integrations/google/verify',
  authenticate,
  authorize('owner'),
  async (_req: Request, res: Response) => {
    try {
      const result = await verifyGoogleSetup();
      res.json(result);
    } catch (err: any) {
      res.status(502).json({
        ok: false,
        clientId: null,
        checks: [],
        error: err?.message || 'Could not verify Google setup right now',
      });
    }
  }
);

router.delete(
  '/settings/integrations/google',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await db.integrationConfig.findUnique({
      where: { provider: GOOGLE_INTEGRATION_PROVIDER },
    });
    if (existing) {
      await deleteIntegrationConfig(GOOGLE_INTEGRATION_PROVIDER);
      await db.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'integration_config_deleted',
          resourceType: 'integration_config',
          resourceId: existing.id,
          details: { provider: GOOGLE_INTEGRATION_PROVIDER },
        },
      });
    }
    const google = await getGoogleIntegrationSummary();
    const googleAds = await getGoogleAdsIntegrationSummary();
    res.json({
      message: existing
        ? google.configured
          ? 'Saved Google OAuth credentials removed. Server env Google credentials are still active.'
          : 'Saved Google OAuth credentials removed. YouTube and Google Ads connection stay disabled until credentials are saved again.'
        : 'No saved Google OAuth credentials were found.',
      google,
      googleAds,
    });
  }
);

// ============================================================================
// Google Ads account settings (owner-only, encrypted): customer id, optional
// manager (MCC) login-customer-id and optional legacy developer token. The
// OAuth refresh token is added by the Connect Google Ads flow (GET
// /api/ads/google/oauth/start → callback). No campaign is created or changed.
// ============================================================================

const GoogleAdsSetupSchema = z.object({
  developerToken: z.string().trim().max(200, 'Google Ads developer token is too long.').optional(),
  loginCustomerId: z.string().trim().max(30, 'Login Customer ID is too long.').optional(),
  customerId: z.string().trim().max(30, 'Customer ID is too long.').optional(),
});

function nextGoogleAdsStep(summary: Awaited<ReturnType<typeof getGoogleAdsIntegrationSummary>>): string {
  if (!summary.oauthClientConfigured) {
    return 'Next: save a Google OAuth Client ID & Client Secret in Social → Setup & Keys → Google OAuth Setup.';
  }
  if (!summary.connected) {
    return 'Next: click "Connect Google Ads" in Social → Setup & Keys → Google Ads (or on the /ads page) to authorize your Google account.';
  }
  if (!summary.customerId) {
    return 'Next: enter your 10-digit Google Ads Customer ID here.';
  }
  return '';
}

router.put(
  '/settings/integrations/google-ads',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const body = req.body || {};
    const parsed = GoogleAdsSetupSchema.safeParse(body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid Google Ads settings',
        details: parsed.error.issues,
      });
    }

    const patch: Partial<StoredGoogleAdsConfig> = {};
    for (const key of ['developerToken', 'loginCustomerId', 'customerId'] as const) {
      if (!Object.prototype.hasOwnProperty.call(body, key)) continue;
      const value = String(parsed.data[key] ?? '').trim();
      if ((key === 'loginCustomerId' || key === 'customerId') && value) {
        const digits = normalizeGoogleAdsCustomerId(value);
        if (!/^\d{10}$/.test(digits)) {
          return res.status(400).json({
            error: `${key === 'customerId' ? 'Google Ads Customer ID' : 'Login Customer ID (MCC)'} must be 10 digits, e.g. 123-456-7890.`,
          });
        }
        patch[key] = digits;
      } else {
        patch[key] = value;
      }
    }

    if (Object.keys(patch).length === 0) {
      return res.status(400).json({
        error: 'Enter your 10-digit Google Ads Customer ID (and optionally a Manager account Login Customer ID) to save.',
      });
    }

    const saved = await saveGoogleAdsConfig(patch, req.user!.id);
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'integration_config_updated',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: { provider: GOOGLE_ADS_INTEGRATION_PROVIDER, fields: Object.keys(patch) },
      },
    });

    const googleAds = await getGoogleAdsIntegrationSummary();
    const step = nextGoogleAdsStep(googleAds);
    res.json({
      message: googleAds.configured
        ? 'Google Ads settings saved (encrypted). Read-only account checks are active; campaigns still need explicit owner approval and no spend is launched automatically.'
        : `Google Ads settings saved (encrypted). ${step}`.trim(),
      googleAds,
    });
  }
);

router.delete(
  '/settings/integrations/google-ads',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await db.integrationConfig.findUnique({
      where: { provider: GOOGLE_ADS_INTEGRATION_PROVIDER },
    });
    if (existing) {
      await deleteIntegrationConfig(GOOGLE_ADS_INTEGRATION_PROVIDER);
      await db.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'integration_config_deleted',
          resourceType: 'integration_config',
          resourceId: existing.id,
          details: { provider: GOOGLE_ADS_INTEGRATION_PROVIDER },
        },
      });
    }
    const googleAds = await getGoogleAdsIntegrationSummary();
    res.json({
      message: existing
        ? googleAds.configured
          ? 'Saved Google Ads settings removed. Server env GOOGLE_ADS_* settings are still active.'
          : 'Saved Google Ads settings and connection removed. No campaigns were changed and no spend occurred.'
        : 'No saved Google Ads settings were found.',
      googleAds,
    });
  }
);

// ============================================================================
// LinkedIn OAuth app (owner-only, encrypted): Client ID + Client Secret so the
// LinkedIn Connect button on /social becomes active without a server deploy.
// ============================================================================

const LinkedInSetupSchema = z.object({
  clientId: z
    .string()
    .trim()
    .min(6, 'LinkedIn Client ID looks too short. Copy it from the LinkedIn Developer app → Auth tab.')
    .max(200, 'LinkedIn Client ID is too long.'),
  clientSecret: z
    .string()
    .trim()
    .max(500, 'LinkedIn Client Secret is too long.')
    .optional()
    .or(z.literal('')),
});

router.put(
  '/settings/integrations/linkedin',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = LinkedInSetupSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid LinkedIn credentials',
        details: parsed.error.issues,
      });
    }
    const clientId = parsed.data.clientId;
    if (/\s/.test(clientId)) {
      return res.status(400).json({ error: 'LinkedIn Client ID must not contain spaces.' });
    }
    const existing = await readStoredLinkedInConfig();
    const newSecret = (parsed.data.clientSecret || '').trim();
    if (!newSecret && !existing?.clientSecret) {
      return res.status(400).json({
        error: 'LinkedIn Client Secret is required the first time you save credentials.',
      });
    }
    const saved = await saveLinkedInConfig(clientId, newSecret || existing!.clientSecret, req.user!.id);
    await db.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'integration_config_updated',
        resourceType: 'integration_config',
        resourceId: saved.id,
        details: { provider: LINKEDIN_INTEGRATION_PROVIDER, appId: saved.appId, secretUpdated: !!newSecret },
      },
    });
    const linkedin = await getLinkedInIntegrationSummary();
    res.json({
      message: linkedin.configured
        ? 'LinkedIn OAuth credentials saved (encrypted). Connect LinkedIn is now active on /social.'
        : 'LinkedIn OAuth credentials saved, but they are incomplete. Please review and save again.',
      linkedin,
    });
  }
);

router.post(
  '/settings/integrations/linkedin/verify',
  authenticate,
  authorize('owner'),
  async (_req: Request, res: Response) => {
    try {
      const result = await verifyLinkedInSetup();
      res.json(result);
    } catch (err: any) {
      res.status(502).json({
        ok: false,
        clientId: null,
        redirectUri: '',
        checks: [],
        error: err?.message || 'Could not verify LinkedIn setup right now',
      });
    }
  }
);

router.delete(
  '/settings/integrations/linkedin',
  authenticate,
  authorize('owner'),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await db.integrationConfig.findUnique({
      where: { provider: LINKEDIN_INTEGRATION_PROVIDER },
    });
    if (existing) {
      await deleteIntegrationConfig(LINKEDIN_INTEGRATION_PROVIDER);
      await db.auditLog.create({
        data: {
          userId: req.user!.id,
          action: 'integration_config_deleted',
          resourceType: 'integration_config',
          resourceId: existing.id,
          details: { provider: LINKEDIN_INTEGRATION_PROVIDER },
        },
      });
    }
    const linkedin = await getLinkedInIntegrationSummary();
    res.json({
      message: existing
        ? linkedin.configured
          ? 'Saved LinkedIn credentials removed. Server env LinkedIn credentials are still active.'
          : 'Saved LinkedIn credentials removed. LinkedIn Connect stays disabled until credentials are saved again.'
        : 'No saved LinkedIn credentials were found.',
      linkedin,
    });
  }
);

export default router;
