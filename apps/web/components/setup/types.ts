export const OWNER_WHATSAPP = process.env.NEXT_PUBLIC_OWNER_WHATSAPP || '+919604919747';

export interface MetaIntegration {
  provider: string;
  name: string;
  configured: boolean;
  source: 'environment' | 'database' | 'none';
  envManaged: boolean;
  appId: string | null;
  appSecretSaved: boolean;
  redirectUris: { facebook: string; instagram: string };
  platforms: { facebook: boolean; instagram: boolean };
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface MetaSetupCheck {
  id: string;
  label: string;
  ok: boolean;
  message: string;
}

export interface MetaVerifyResult {
  ok: boolean;
  appName: string | null;
  checks: MetaSetupCheck[];
}

export type WhatsAppApprovalMode = 'auto' | 'manual';
/** Phone digits for wa.me links (defaults to the owner's number). */
export const OWNER_WHATSAPP_DIGITS = OWNER_WHATSAPP.replace(/\D/g, '');

export function manualWhatsAppLink(message?: string): string {
  const base = `https://wa.me/${OWNER_WHATSAPP_DIGITS}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export interface WhatsAppIntegration {
  provider: 'twilio' | 'meta-whatsapp-business' | 'mock';
  source: 'database' | 'environment' | 'none';
  approvalMode?: WhatsAppApprovalMode;
  manual?: boolean;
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

export interface WhatsAppStatus {
  provider: string;
  configured: boolean;
  mock: boolean;
  approvalMode?: WhatsAppApprovalMode;
  manual?: boolean;
  source?: 'database' | 'environment' | 'none';
  ownerWhatsAppNumber?: string;
  webhookUrl?: string;
  updatedAt?: string | null;
  error?: string | null;
  message: string;
}

export interface GoogleIntegration {
  provider: string;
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

export interface GoogleAdsIntegration {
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

export interface GoogleSetupCheck {
  id: string;
  label: string;
  ok: boolean;
  message: string;
}

export interface GoogleVerifyResult {
  ok: boolean;
  clientId: string | null;
  checks: GoogleSetupCheck[];
  error?: string;
}

export interface LinkedInIntegration {
  provider: string;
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

export interface LinkedInVerifyResult {
  ok: boolean;
  clientId: string | null;
  redirectUri: string;
  checks: GoogleSetupCheck[];
  error?: string;
}
