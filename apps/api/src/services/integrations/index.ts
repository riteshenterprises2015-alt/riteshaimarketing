/**
 * Owner-managed integration credentials (encrypted in Postgres).
 *
 * Saved settings in the IntegrationConfig table take precedence over server
 * env vars so the owner can go live from Settings without a redeploy:
 * - provider "whatsapp": Twilio WhatsApp or Meta WhatsApp Cloud API settings
 * - provider "fal": fal.ai API key for Wan 2.2 / LTX / Nano Banana models
 * - provider "gemini": Google Gemini API key for AI Generator + image generation (saved in Social → Setup & Keys)
 * - provider "google": Google Cloud OAuth client used by YouTube + Google Ads
 * - provider "google_ads": Google Ads account/customer ids + OAuth refresh token
 * - provider "linkedin": LinkedIn app Client ID/Secret used by the LinkedIn Connect flow
 *
 * Secret values are stored encrypted via lib/encryption and are never returned
 * by summary helpers.
 */
import { env } from '../../config';
import { db } from '../../lib/db';
import { decrypt, encrypt } from '../../lib/encryption';
import { logger } from '../../lib/logger';
import {
  GEMINI_API_KEY_URL,
  GEMINI_IMAGE_MODELS,
  GEMINI_TEXT_MODELS,
  geminiDefaultImageModel,
  geminiDefaultTextModel,
} from '../gemini';

export const WHATSAPP_INTEGRATION_PROVIDER = 'whatsapp';
/** Separate row so switching approval mode never overwrites saved Twilio/Meta credentials. */
export const WHATSAPP_APPROVAL_MODE_PROVIDER = 'whatsapp_approval_mode';
export const FAL_INTEGRATION_PROVIDER = 'fal';
export const GEMINI_INTEGRATION_PROVIDER = 'gemini';
export const GOOGLE_INTEGRATION_PROVIDER = 'google';
export const GOOGLE_ADS_INTEGRATION_PROVIDER = 'google_ads';
export const LINKEDIN_INTEGRATION_PROVIDER = 'linkedin';

export type WhatsAppProviderId = 'twilio' | 'meta-whatsapp-business';
/** auto = Twilio/Meta API sends approval requests; manual = owner sends from WhatsApp Business App and decides on the website. */
export type WhatsAppApprovalMode = 'auto' | 'manual';

export interface StoredWhatsAppApprovalMode {
  approvalMode: WhatsAppApprovalMode;
  savedAt?: string;
}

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
  approvalMode: WhatsAppApprovalMode;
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
  approvalMode: WhatsAppApprovalMode;
  manual: boolean;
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

/** Saved approval mode; defaults to automatic when the owner has not chosen manual. */
export async function readWhatsAppApprovalMode(): Promise<WhatsAppApprovalMode> {
  const stored = await readStoredConfig<StoredWhatsAppApprovalMode>(WHATSAPP_APPROVAL_MODE_PROVIDER);
  return stored.data?.approvalMode === 'manual' ? 'manual' : 'auto';
}

export async function saveWhatsAppApprovalMode(
  approvalMode: WhatsAppApprovalMode,
  userId: string
) {
  const payload: StoredWhatsAppApprovalMode = { approvalMode, savedAt: new Date().toISOString() };
  return db.integrationConfig.upsert({
    where: { provider: WHATSAPP_APPROVAL_MODE_PROVIDER },
    update: {
      appId: approvalMode,
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
    create: {
      provider: WHATSAPP_APPROVAL_MODE_PROVIDER,
      appId: approvalMode,
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
  });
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
  const [stored, approvalMode] = await Promise.all([
    readStoredConfig<StoredWhatsAppConfig>(WHATSAPP_INTEGRATION_PROVIDER),
    readWhatsAppApprovalMode(),
  ]);

  if (stored.data) {
    const c = stored.data;
    const storedOwner = (c.ownerWhatsAppNumber || '').trim() || owner;
    if (c.provider === 'twilio') {
      return {
        source: 'database',
        provider: 'twilio',
        approvalMode,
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
        approvalMode,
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
      approvalMode,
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
      approvalMode,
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
      approvalMode,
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
      approvalMode,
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
    approvalMode,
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
    approvalMode: cfg.approvalMode,
    manual: cfg.approvalMode === 'manual',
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

// ============================================================================
// Google Gemini API key (AI Generator text + image generation)
// Saved encrypted by the owner; overrides GEMINI_API_KEY env at runtime.
// ============================================================================

export interface StoredGeminiConfig {
  apiKey: string;
  savedAt?: string;
}

export interface ResolvedGeminiConfig {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  apiKey?: string;
  updatedAt?: string | null;
  error?: string;
}

export interface GeminiIntegrationSummary {
  provider: typeof GEMINI_INTEGRATION_PROVIDER;
  name: string;
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  envManaged: boolean;
  textModel: string;
  imageModel: string;
  textModels: { id: string; label: string; description: string }[];
  imageModels: string[];
  apiKeyUrl: string;
  updatedAt: string | null;
  error: string | null;
}

/** Decrypted stored Gemini key (used by tests + summary helpers). */
export async function readStoredGeminiConfig(): Promise<StoredGeminiConfig | null> {
  const stored = await readStoredConfig<StoredGeminiConfig>(GEMINI_INTEGRATION_PROVIDER);
  return stored.data;
}

/** Resolve the active Gemini API key: saved IntegrationConfig first, then GEMINI_API_KEY env. */
export async function resolveGeminiConfig(): Promise<ResolvedGeminiConfig> {
  const stored = await readStoredConfig<StoredGeminiConfig>(GEMINI_INTEGRATION_PROVIDER);
  if (stored.data?.apiKey && stored.data.apiKey.trim()) {
    return {
      configured: true,
      source: 'database',
      apiKey: stored.data.apiKey.trim(),
      updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
    };
  }
  const envKey = (env.GEMINI_API_KEY || '').trim();
  if (envKey) {
    return { configured: true, source: 'environment', apiKey: envKey, updatedAt: null };
  }
  if (stored.error) {
    return {
      configured: false,
      source: 'database',
      updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
      error: stored.error,
    };
  }
  return { configured: false, source: 'none', updatedAt: null };
}

/** Safe Gemini connection summary for UI/status APIs (key is never returned). */
export async function getGeminiIntegrationSummary(): Promise<GeminiIntegrationSummary> {
  const cfg = await resolveGeminiConfig();
  return {
    provider: GEMINI_INTEGRATION_PROVIDER,
    name: 'Google Gemini API — Text + Image Generation',
    configured: cfg.configured,
    source: cfg.source,
    envManaged: cfg.source === 'environment',
    textModel: geminiDefaultTextModel(),
    imageModel: geminiDefaultImageModel().id,
    textModels: GEMINI_TEXT_MODELS.map((m) => ({ id: m.id, label: m.label, description: m.description })),
    imageModels: GEMINI_IMAGE_MODELS.map((m) => m.id),
    apiKeyUrl: GEMINI_API_KEY_URL,
    updatedAt: cfg.updatedAt ?? null,
    error: cfg.error ?? null,
  };
}

export async function saveGeminiConfig(apiKey: string, userId: string) {
  const payload: StoredGeminiConfig = { apiKey: apiKey.trim(), savedAt: new Date().toISOString() };
  return db.integrationConfig.upsert({
    where: { provider: GEMINI_INTEGRATION_PROVIDER },
    update: {
      appId: 'gemini',
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
    create: {
      provider: GEMINI_INTEGRATION_PROVIDER,
      appId: 'gemini',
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

// ============================================================================
// Google OAuth client (shared by YouTube login and the Google Ads connection)
// ============================================================================

export interface StoredGoogleConfig {
  clientId: string;
  clientSecret: string;
  savedAt?: string;
}

export interface ResolvedGoogleOAuthConfig {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  clientId?: string;
  clientSecret?: string;
  updatedAt?: string | null;
  error?: string;
}

export interface GoogleIntegrationSummary {
  provider: typeof GOOGLE_INTEGRATION_PROVIDER;
  name: string;
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  envManaged: boolean;
  clientId: string | null;
  clientSecretSaved: boolean;
  redirectUris: { youtube: string; googleAds: string };
  platforms: { youtube: boolean; googleAds: boolean };
  updatedAt: string | null;
  error: string | null;
}

function apiBaseUrl(): string {
  return String(env.API_URL || '').replace(/\/$/, '');
}

/** OAuth redirect URIs that must be whitelisted in the owner's Google Cloud OAuth client. */
export function getGoogleRedirectUris(): { youtube: string; googleAds: string } {
  const base = apiBaseUrl();
  return {
    youtube:
      env.YOUTUBE_REDIRECT_URI || `${base}/api/social/oauth/youtube/callback`,
    googleAds:
      env.GOOGLE_ADS_REDIRECT_URI || `${base}/api/ads/google/oauth/callback`,
  };
}

export function getGoogleAdsRedirectUri(): string {
  return getGoogleRedirectUris().googleAds;
}

/** Normalize a Google Ads customer id (accepts 123-456-7890 and returns 1234567890). */
export function normalizeGoogleAdsCustomerId(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '');
}

/** Decrypted stored Google OAuth client (used for merging updates + tests). */
export async function readStoredGoogleConfig(): Promise<StoredGoogleConfig | null> {
  const stored = await readStoredConfig<StoredGoogleConfig>(GOOGLE_INTEGRATION_PROVIDER);
  return stored.data;
}

/**
 * Effective Google OAuth client for YouTube: server env vars first
 * (YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET), then the owner-saved encrypted
 * "google" config from Settings.
 */
export async function resolveGoogleOAuthConfig(): Promise<ResolvedGoogleOAuthConfig> {
  const stored = await readStoredConfig<StoredGoogleConfig>(GOOGLE_INTEGRATION_PROVIDER);
  const envClientId = (env.YOUTUBE_CLIENT_ID || '').trim();
  const envClientSecret = (env.YOUTUBE_CLIENT_SECRET || '').trim();
  const updatedAt = stored.updatedAt ? stored.updatedAt.toISOString() : null;

  if (envClientId && envClientSecret) {
    return {
      configured: true,
      source: 'environment',
      clientId: envClientId,
      clientSecret: envClientSecret,
      updatedAt,
    };
  }
  if (stored.data?.clientId && stored.data?.clientSecret) {
    return {
      configured: true,
      source: 'database',
      clientId: stored.data.clientId.trim(),
      clientSecret: stored.data.clientSecret.trim(),
      updatedAt,
    };
  }
  if (stored.error) {
    return { configured: false, source: 'database', updatedAt, error: stored.error };
  }
  return { configured: false, source: 'none', updatedAt };
}

export async function saveGoogleConfig(clientId: string, clientSecret: string, userId: string) {
  const payload: StoredGoogleConfig = {
    clientId: clientId.trim(),
    clientSecret: clientSecret.trim(),
    savedAt: new Date().toISOString(),
  };
  return db.integrationConfig.upsert({
    where: { provider: GOOGLE_INTEGRATION_PROVIDER },
    update: {
      appId: payload.clientId,
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
    create: {
      provider: GOOGLE_INTEGRATION_PROVIDER,
      appId: payload.clientId,
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
  });
}

/** Safe Google OAuth setup summary for Settings UI (no secret returned). */
export async function getGoogleIntegrationSummary(): Promise<GoogleIntegrationSummary> {
  const cfg = await resolveGoogleOAuthConfig();
  return {
    provider: GOOGLE_INTEGRATION_PROVIDER,
    name: 'Google OAuth — YouTube + Google Ads',
    configured: cfg.configured,
    source: cfg.source,
    envManaged: cfg.source === 'environment',
    clientId: cfg.clientId ?? null,
    clientSecretSaved: !!cfg.clientSecret,
    redirectUris: getGoogleRedirectUris(),
    platforms: { youtube: cfg.configured, googleAds: cfg.configured },
    updatedAt: cfg.updatedAt ?? null,
    error: cfg.error ?? null,
  };
}

// ============================================================================
// Google Ads account connection (shared Google OAuth client + Ads specifics)
// ============================================================================

export interface StoredGoogleAdsConfig {
  developerToken?: string;
  /** Manager (MCC) account id used for the login-customer-id header. */
  loginCustomerId?: string;
  /** Google Ads customer account id to read/manage. Defaults to loginCustomerId. */
  customerId?: string;
  /** OAuth refresh token obtained from the Connect Google Ads flow. */
  refreshToken?: string;
  savedAt?: string;
}

export interface ResolvedGoogleAdsConfig {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  developerToken?: string;
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  loginCustomerId?: string;
  customerId?: string;
  redirectUri: string;
  updatedAt?: string | null;
  error?: string;
}

export interface GoogleAdsIntegrationSummary {
  configured: boolean;
  connected: boolean;
  source: 'database' | 'environment' | 'none';
  oauthClientConfigured: boolean;
  developerTokenSaved: boolean;
  refreshTokenSaved: boolean;
  clientId: string | null;
  loginCustomerId: string | null;
  customerId: string | null;
  redirectUri: string;
  updatedAt: string | null;
  error: string | null;
}

export async function readStoredGoogleAdsConfig(): Promise<StoredGoogleAdsConfig | null> {
  const stored = await readStoredConfig<StoredGoogleAdsConfig>(GOOGLE_ADS_INTEGRATION_PROVIDER);
  return stored.data;
}

/**
 * Resolve the active Google Ads credentials at call time.
 * Precedence: explicit GOOGLE_ADS_* env vars for the OAuth client, else the
 * shared Google OAuth client (env YOUTUBE_* or saved "google" config). Saved
 * "google_ads" values (developer token, ids, refresh token) win over env.
 */
export async function resolveGoogleAdsConfig(): Promise<ResolvedGoogleAdsConfig> {
  const stored = await readStoredConfig<StoredGoogleAdsConfig>(GOOGLE_ADS_INTEGRATION_PROVIDER);
  const saved = stored.data || {};
  const redirectUri = getGoogleAdsRedirectUri();

  let clientId = '';
  let clientSecret = '';
  let oauthSource: 'database' | 'environment' | 'none' = 'none';
  let oauthError: string | undefined;

  const adsEnvId = (env.GOOGLE_ADS_CLIENT_ID || '').trim();
  const adsEnvSecret = (env.GOOGLE_ADS_CLIENT_SECRET || '').trim();
  if (adsEnvId && adsEnvSecret) {
    clientId = adsEnvId;
    clientSecret = adsEnvSecret;
    oauthSource = 'environment';
  } else {
    const google = await resolveGoogleOAuthConfig();
    clientId = google.clientId || '';
    clientSecret = google.clientSecret || '';
    oauthSource = google.source;
    oauthError = google.error;
  }

  const developerToken = (saved.developerToken || env.GOOGLE_ADS_DEVELOPER_TOKEN || '').trim() || undefined;
  const refreshToken = (saved.refreshToken || env.GOOGLE_ADS_REFRESH_TOKEN || '').trim() || undefined;
  const loginCustomerId = normalizeGoogleAdsCustomerId(saved.loginCustomerId || env.GOOGLE_ADS_LOGIN_CUSTOMER_ID) || undefined;
  const customerId = normalizeGoogleAdsCustomerId(saved.customerId) || loginCustomerId;

  const usedSaved =
    oauthSource === 'database' ||
    !!(saved.developerToken || saved.refreshToken || saved.loginCustomerId || saved.customerId);
  const anyValue = !!(clientId || clientSecret || developerToken || refreshToken || customerId);
  const source: ResolvedGoogleAdsConfig['source'] = usedSaved
    ? 'database'
    : anyValue
      ? 'environment'
      : 'none';

  const configured = !!(clientId && clientSecret && refreshToken && customerId);
  const error = stored.error || oauthError;

  return {
    configured,
    source,
    developerToken,
    clientId: clientId || undefined,
    clientSecret: clientSecret || undefined,
    refreshToken,
    loginCustomerId,
    customerId,
    redirectUri,
    updatedAt: stored.updatedAt ? stored.updatedAt.toISOString() : null,
    ...(error ? { error } : {}),
  };
}

export async function getGoogleAdsIntegrationSummary(): Promise<GoogleAdsIntegrationSummary> {
  const cfg = await resolveGoogleAdsConfig();
  return {
    configured: cfg.configured,
    connected: !!cfg.refreshToken,
    source: cfg.source,
    oauthClientConfigured: !!(cfg.clientId && cfg.clientSecret),
    developerTokenSaved: !!cfg.developerToken,
    refreshTokenSaved: !!cfg.refreshToken,
    clientId: cfg.clientId ?? null,
    loginCustomerId: cfg.loginCustomerId ?? null,
    customerId: cfg.customerId ?? null,
    redirectUri: cfg.redirectUri,
    updatedAt: cfg.updatedAt ?? null,
    error: cfg.error ?? null,
  };
}

/** Merge-save Google Ads settings (keeps earlier fields that are not provided). */
export async function saveGoogleAdsConfig(patch: Partial<StoredGoogleAdsConfig>, userId: string) {
  const stored = await readStoredConfig<StoredGoogleAdsConfig>(GOOGLE_ADS_INTEGRATION_PROVIDER);
  const base = stored.data || {};
  const next: StoredGoogleAdsConfig = {
    ...base,
    ...(patch.developerToken !== undefined
      ? { developerToken: patch.developerToken.trim() || undefined }
      : {}),
    ...(patch.loginCustomerId !== undefined
      ? { loginCustomerId: normalizeGoogleAdsCustomerId(patch.loginCustomerId) || undefined }
      : {}),
    ...(patch.customerId !== undefined
      ? { customerId: normalizeGoogleAdsCustomerId(patch.customerId) || undefined }
      : {}),
    ...(patch.refreshToken !== undefined
      ? { refreshToken: patch.refreshToken.trim() || undefined }
      : {}),
    savedAt: new Date().toISOString(),
  };
  const appId = next.customerId || next.loginCustomerId || 'google-ads';
  const encrypted = encrypt(JSON.stringify(next));
  return db.integrationConfig.upsert({
    where: { provider: GOOGLE_ADS_INTEGRATION_PROVIDER },
    update: { appId, appSecretEncrypted: encrypted, updatedBy: userId },
    create: {
      provider: GOOGLE_ADS_INTEGRATION_PROVIDER,
      appId,
      appSecretEncrypted: encrypted,
      updatedBy: userId,
    },
  });
}

// ============================================================================
// LinkedIn OAuth client (owner-saved encrypted Client ID/Secret + redirect URI)
// ============================================================================

export interface StoredLinkedInConfig {
  clientId: string;
  clientSecret: string;
  savedAt?: string;
}

export interface ResolvedLinkedInConfig {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  clientId?: string;
  clientSecret?: string;
  redirectUri: string;
  updatedAt?: string | null;
  error?: string;
}

export interface LinkedInIntegrationSummary {
  provider: typeof LINKEDIN_INTEGRATION_PROVIDER;
  name: string;
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  envManaged: boolean;
  clientId: string | null;
  clientSecretSaved: boolean;
  redirectUri: string;
  updatedAt: string | null;
  error: string | null;
}

/** Redirect URI the LinkedIn app must whitelist for the Connect flow. */
export function getLinkedInRedirectUri(): string {
  return env.LINKEDIN_REDIRECT_URI || `${apiBaseUrl()}/api/social/oauth/linkedin/callback`;
}

export async function readStoredLinkedInConfig(): Promise<StoredLinkedInConfig | null> {
  const stored = await readStoredConfig<StoredLinkedInConfig>(LINKEDIN_INTEGRATION_PROVIDER);
  return stored.data;
}

/**
 * Effective LinkedIn OAuth client: server env vars first
 * (LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET), then the owner-saved encrypted
 * "linkedin" config from Settings.
 */
export async function resolveLinkedInOAuthConfig(): Promise<ResolvedLinkedInConfig> {
  const stored = await readStoredConfig<StoredLinkedInConfig>(LINKEDIN_INTEGRATION_PROVIDER);
  const redirectUri = getLinkedInRedirectUri();
  const envClientId = (env.LINKEDIN_CLIENT_ID || '').trim();
  const envClientSecret = (env.LINKEDIN_CLIENT_SECRET || '').trim();
  const updatedAt = stored.updatedAt ? stored.updatedAt.toISOString() : null;

  if (envClientId && envClientSecret) {
    return {
      configured: true,
      source: 'environment',
      clientId: envClientId,
      clientSecret: envClientSecret,
      redirectUri,
      updatedAt,
    };
  }
  if (stored.data?.clientId && stored.data?.clientSecret) {
    return {
      configured: true,
      source: 'database',
      clientId: stored.data.clientId.trim(),
      clientSecret: stored.data.clientSecret.trim(),
      redirectUri,
      updatedAt,
    };
  }
  if (stored.error) {
    return { configured: false, source: 'database', redirectUri, updatedAt, error: stored.error };
  }
  return { configured: false, source: 'none', redirectUri, updatedAt };
}

export async function saveLinkedInConfig(clientId: string, clientSecret: string, userId: string) {
  const payload: StoredLinkedInConfig = {
    clientId: clientId.trim(),
    clientSecret: clientSecret.trim(),
    savedAt: new Date().toISOString(),
  };
  return db.integrationConfig.upsert({
    where: { provider: LINKEDIN_INTEGRATION_PROVIDER },
    update: {
      appId: payload.clientId,
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
    create: {
      provider: LINKEDIN_INTEGRATION_PROVIDER,
      appId: payload.clientId,
      appSecretEncrypted: encrypt(JSON.stringify(payload)),
      updatedBy: userId,
    },
  });
}

/** Safe LinkedIn setup summary for Settings UI (no secret returned). */
export async function getLinkedInIntegrationSummary(): Promise<LinkedInIntegrationSummary> {
  const cfg = await resolveLinkedInOAuthConfig();
  return {
    provider: LINKEDIN_INTEGRATION_PROVIDER,
    name: 'LinkedIn OAuth — Profile & Company posting',
    configured: cfg.configured,
    source: cfg.source,
    envManaged: cfg.source === 'environment',
    clientId: cfg.clientId ?? null,
    clientSecretSaved: !!cfg.clientSecret,
    redirectUri: cfg.redirectUri,
    updatedAt: cfg.updatedAt ?? null,
    error: cfg.error ?? null,
  };
}
