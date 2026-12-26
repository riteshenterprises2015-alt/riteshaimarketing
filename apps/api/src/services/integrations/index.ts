/**
 * Owner-managed integration credentials (encrypted in Postgres).
 *
 * Saved settings in the IntegrationConfig table take precedence over server
 * env vars so the owner can go live from Settings without a redeploy:
 * - provider "whatsapp": Twilio WhatsApp or Meta WhatsApp Cloud API settings
 * - provider "fal": fal.ai API key for Wan 2.2 / LTX / Nano Banana models
 *
 * Secret values are stored encrypted via lib/encryption and are never returned
 * by summary helpers.
 */
import { env } from '../../config';
import { db } from '../../lib/db';
import { decrypt, encrypt } from '../../lib/encryption';
import { logger } from '../../lib/logger';

export const WHATSAPP_INTEGRATION_PROVIDER = 'whatsapp';
export const FAL_INTEGRATION_PROVIDER = 'fal';

export type WhatsAppProviderId = 'twilio' | 'meta-whatsapp-business';

export interface StoredWhatsAppConfig {
  provider: WhatsAppProviderId;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioFrom?: string;
  metaPhoneNumberId?: string;
  metaAccessToken?: string;
  metaAppSecret?: string;
  metaVerifyToken?: string;
  metaBusinessAccountId?: string;
  /** Optional override for the approval recipient (E.164, e.g. +919604919747). */
  ownerWhatsAppNumber?: string;
  savedAt?: string;
}

export interface StoredFalConfig {
  apiKey: string;
  savedAt?: string;
}

export interface ResolvedWhatsAppConfig {
  source: 'database' | 'environment' | 'none';
  provider: WhatsAppProviderId | 'mock';
  mock: boolean;
  /** True only when live (non-mock) provider credentials are complete. */
  configured: boolean;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioFrom?: string;
  metaPhoneNumberId?: string;
  metaAccessToken?: string;
  metaAppSecret?: string;
  metaVerifyToken?: string;
  metaBusinessAccountId?: string;
  ownerWhatsAppNumber: string;
  updatedAt?: string | null;
  error?: string;
}

export interface WhatsAppIntegrationSummary {
  provider: WhatsAppProviderId | 'mock';
  source: 'database' | 'environment' | 'none';
  mock: boolean;
  configured: boolean;
  twilioAccountSid: string | null;
  twilioFrom: string | null;
  twilioAuthTokenSaved: boolean;
  metaPhoneNumberId: string | null;
  metaBusinessAccountId: string | null;
  metaAccessTokenSaved: boolean;
  metaAppSecretSaved: boolean;
  metaVerifyTokenSaved: boolean;
  ownerWhatsAppNumber: string;
  webhookUrl: string;
  updatedAt: string | null;
  error: string | null;
}

export interface ResolvedFalConfig {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  apiKey?: string;
  updatedAt?: string | null;
  error?: string;
}

export interface FalIntegrationSummary {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  updatedAt: string | null;
  error: string | null;
}

interface StoredRow<T> {
  data: T | null;
  updatedAt?: Date | null;
  error?: string;
}

async function readStoredConfig<T>(provider: string): Promise<StoredRow<T>> {
  try {
    const row = await db.integrationConfig.findUnique({ where: { provider } });
    if (!row) return { data: null };
    try {
      const parsed = JSON.parse(decrypt(row.appSecretEncrypted)) as T;
      return { data: parsed, updatedAt: row.updatedAt };
    } catch (err: any) {
      logger.error({ provider, error: err?.message }, 'Saved integration credentials could not be decrypted');
      return {
        data: null,
        updatedAt: row.updatedAt,
        error: 'Saved credentials could not be decrypted. Please save them again.',
      };
    }
  } catch (err: any) {
    // Unit tests / temporary DB outages: fall back to environment config.
    logger.warn({ provider, error: err?.message }, 'Could not read integration config from database; using env fallback');
    return { data: null };
  }
}

function ownerNumber(): string {
  return String(env.OWNER_WHATSAPP_NUMBER || '').trim();
}

function metaEnvSecret(): string | undefined {
  return env.META_APP_SECRET || env.FACEBOOK_APP_SECRET || undefined;
}

/**
 * The Meta App Secret saved in Settings → Meta App Setup (provider "meta") is
 * stored as encrypted plain text (not JSON). Meta WhatsApp webhook signatures
 * are validated with the same app secret, so reuse it when no WhatsApp-specific
 * secret was entered.
 */
async function metaStoredAppSecret(): Promise<string | undefined> {
  try {
    const row = await db.integrationConfig.findUnique({ where: { provider: 'meta' } });
    if (!row?.appSecretEncrypted) return undefined;
    const secret = decrypt(row.appSecretEncrypted).trim();
    return secret || undefined;
  } catch (err: any) {
    logger.warn({ error: err?.message }, 'Could not read saved Meta App Secret for WhatsApp webhook verification');
    return undefined;
  }
}

async function effectiveMetaAppSecret(override?: string): Promise<string | undefined> {
  return (override || '').trim() || metaEnvSecret() || (await metaStoredAppSecret());
}

/** Decrypted stored WhatsApp config (used by Settings update merging and tests). */
export async function readStoredWhatsAppConfig(): Promise<StoredWhatsAppConfig | null> {
  const stored = await readStoredConfig<StoredWhatsAppConfig>(WHATSAPP_INTEGRATION_PROVIDER);
  return stored.data;
}

export function whatsAppWebhookUrl(): string {
  return `${String(env.API_URL || '').replace(/\/$/, '')}/api/whatsapp/webhook`;
}

/**
 * Resolve the active WhatsApp configuration.
 * Saved Settings credentials always win over env (and turn MOCK mode off).
 */
export async function resolveWhatsAppConfig(): Promise<ResolvedWhatsAppConfig> {
  const owner = ownerNumber();
  const stored = await readStoredConfig<StoredWhatsAppConfig>(WHATSAPP_INTEGRATION_PROVIDER);

  if (stored.data) {
    const c = stored.data;
    const storedOwner = (c.ownerWhatsAppNumber || '').trim() || owner;
    if (c.provider === 'twilio') {
      return {
        source: 'database',
        provider: 'twilio',
        mock: false,
        configured: !!(c.twilioAccountSid && c.twilioAuthToken && c.twilioFrom),
        twilioAccountSid: c.twilioAccountSid,
        twilioAuthToken: c.twilioAuthToken,
        twilioFrom: c.twilioFrom,
        metaAppSecret: await effectiveMetaAppSecret(c.metaAppSecret),
        metaVerifyToken: c.metaVerifyToken || env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
        ownerWhatsAppNumber: storedOwner,
        updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
      };
    }
    if (c.provider === 'meta-whatsapp-business') {
      return {
        source: 'database',
        provider: 'meta-whatsapp-business',
        mock: false,
        configured: !!(c.metaAccessToken && c.metaPhoneNumberId),
        metaPhoneNumberId: c.metaPhoneNumberId,
        metaAccessToken: c.metaAccessToken,
        metaAppSecret: await effectiveMetaAppSecret(c.metaAppSecret),
        metaVerifyToken: c.metaVerifyToken || env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
        metaBusinessAccountId: c.metaBusinessAccountId,
        ownerWhatsAppNumber: storedOwner,
        updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
      };
    }
    return {
      source: 'database',
      provider: 'twilio',
      mock: false,
      configured: false,
      ownerWhatsAppNumber: storedOwner,
      updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
      error: 'Saved WhatsApp configuration uses an unknown provider. Save credentials again.',
    };
  }

  if (stored.error) {
    return {
      source: 'database',
      provider: 'twilio',
      mock: false,
      configured: false,
      ownerWhatsAppNumber: owner,
      updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
      error: stored.error,
    };
  }

  if (env.MOCK_WHATSAPP) {
    return {
      source: 'environment',
      provider: 'mock',
      mock: true,
      configured: false,
      twilioFrom: env.TWILIO_FROM,
      metaPhoneNumberId: env.META_WHATSAPP_PHONE_NUMBER_ID,
      metaAppSecret: await effectiveMetaAppSecret(),
      metaVerifyToken: env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
      ownerWhatsAppNumber: owner,
    };
  }

  if (env.WHATSAPP_PROVIDER === 'meta-whatsapp-business') {
    return {
      source: 'environment',
      provider: 'meta-whatsapp-business',
      mock: false,
      configured: !!(env.META_WHATSAPP_TOKEN && env.META_WHATSAPP_PHONE_NUMBER_ID),
      metaPhoneNumberId: env.META_WHATSAPP_PHONE_NUMBER_ID,
      metaAccessToken: env.META_WHATSAPP_TOKEN,
      metaAppSecret: await effectiveMetaAppSecret(),
      metaVerifyToken: env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
      ownerWhatsAppNumber: owner,
    };
  }

  return {
    source: 'environment',
    provider: 'twilio',
    mock: false,
    configured: !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM),
    twilioAccountSid: env.TWILIO_ACCOUNT_SID,
    twilioAuthToken: env.TWILIO_AUTH_TOKEN,
    twilioFrom: env.TWILIO_FROM,
    metaAppSecret: await effectiveMetaAppSecret(),
    metaVerifyToken: env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    ownerWhatsAppNumber: owner,
  };
}

/** Safe WhatsApp setup summary for Settings UI (no secrets returned). */
export async function getWhatsAppIntegrationSummary(): Promise<WhatsAppIntegrationSummary> {
  const cfg = await resolveWhatsAppConfig();
  return {
    provider: cfg.provider,
    source: cfg.source,
    mock: cfg.mock,
    configured: cfg.configured && !cfg.mock,
    twilioAccountSid: cfg.twilioAccountSid || null,
    twilioFrom: cfg.twilioFrom || null,
    twilioAuthTokenSaved: !!cfg.twilioAuthToken,
    metaPhoneNumberId: cfg.metaPhoneNumberId || null,
    metaBusinessAccountId: cfg.metaBusinessAccountId || null,
    metaAccessTokenSaved: !!cfg.metaAccessToken,
    metaAppSecretSaved: !!cfg.metaAppSecret,
    metaVerifyTokenSaved: !!cfg.metaVerifyToken,
    ownerWhatsAppNumber: cfg.ownerWhatsAppNumber || '',
    webhookUrl: whatsAppWebhookUrl(),
    updatedAt: cfg.updatedAt ?? null,
    error: cfg.error ?? null,
  };
}

export async function saveWhatsAppConfig(config: StoredWhatsAppConfig, userId: string) {
  const payload: StoredWhatsAppConfig = { ...config, savedAt: new Date().toISOString() };
  return db.integrationConfig.upsert({
    where: { provider: WHATSAPP_INTEGRATION_PROVIDER },
    update: {
      appId: config.provider,
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
    create: {
      provider: WHATSAPP_INTEGRATION_PROVIDER,
      appId: config.provider,
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
  });
}

/** Resolve fal.ai key saved in Settings, falling back to FAL_KEY env. */
export async function resolveFalConfig(): Promise<ResolvedFalConfig> {
  const stored = await readStoredConfig<StoredFalConfig>(FAL_INTEGRATION_PROVIDER);
  if (stored.data?.apiKey) {
    return {
      configured: true,
      source: 'database',
      apiKey: stored.data.apiKey.trim(),
      updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
    };
  }
  if (stored.error) {
    return {
      configured: false,
      source: 'database',
      updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
      error: stored.error,
    };
  }
  if (env.FAL_KEY && env.FAL_KEY.trim()) {
    return {
      configured: true,
      source: 'environment',
      apiKey: env.FAL_KEY.trim(),
      updatedAt: null,
    };
  }
  return { configured: false, source: 'none', updatedAt: null };
}

export async function getFalIntegrationSummary(): Promise<FalIntegrationSummary> {
  const cfg = await resolveFalConfig();
  return {
    configured: cfg.configured,
    source: cfg.source,
    updatedAt: cfg.updatedAt ?? null,
    error: cfg.error ?? null,
  };
}

export async function saveFalConfig(apiKey: string, userId: string) {
  const payload: StoredFalConfig = { apiKey: apiKey.trim(), savedAt: new Date().toISOString() };
  return db.integrationConfig.upsert({
    where: { provider: FAL_INTEGRATION_PROVIDER },
    update: {
      appId: 'fal.ai',
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
    create: {
      provider: FAL_INTEGRATION_PROVIDER,
      appId: 'fal.ai',
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
  });
}

export async function deleteIntegrationConfig(provider: string): Promise<boolean> {
  const existing = await db.integrationConfig.findUnique({ where: { provider } });
  if (!existing) return false;
  await db.integrationConfig.delete({ where: { provider } });
  return true;
}
