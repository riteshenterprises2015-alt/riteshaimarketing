/**
 * Auto setup assistant logic for the Social hub.
 *
 * Pure client-side checklist derived from real API status (never fakes
 * completion). The Social page calls this after login to automatically tell the
 * owner/user what is already done and which single step to do next.
 *
 * UI "Coming Soon" channels (LinkedIn connection and automatic WhatsApp API
 * delivery) are not treated as blockers: the assistant only points to working
 * options (Facebook/Instagram/YouTube, and Manual WhatsApp approval mode).
 */
import { COMING_SOON } from './feature-flags';

export interface SetupAccountLike {
  platform: string;
  isActive?: boolean | null;
  accountName?: string | null;
  isVerified?: boolean | null;
}

export interface SetupIntegrationsLike {
  meta?: { configured?: boolean } | null;
  google?: { configured?: boolean } | null;
  googleAds?: { configured?: boolean; oauthClientConfigured?: boolean } | null;
  linkedin?: { configured?: boolean } | null;
  whatsapp?: { configured?: boolean; mock?: boolean; manual?: boolean; approvalMode?: string } | null;
}

export interface SetupWhatsAppLike {
  configured?: boolean;
  mock?: boolean;
  provider?: string;
  manual?: boolean;
  approvalMode?: string;
}

export interface SetupGoogleAdsConnectionLike {
  configured?: boolean;
  connected?: boolean;
  oauthClientConfigured?: boolean;
}

export interface SetupContentCounts {
  total: number;
  approved: number;
  pendingApproval: number;
}

export interface SocialSetupInput {
  role?: string | null;
  configured: Record<string, boolean>;
  accounts: SetupAccountLike[];
  integrations?: SetupIntegrationsLike | null;
  whatsappStatus?: SetupWhatsAppLike | null;
  googleAdsConnection?: SetupGoogleAdsConnectionLike | null;
  content: SetupContentCounts;
}

export type SetupStepId =
  | 'owner_keys'
  | 'social_accounts'
  | 'whatsapp_live'
  | 'content_approved'
  | 'google_ads'
  | 'all_platforms';

export interface SetupStep {
  id: SetupStepId;
  title: string;
  description: string;
  done: boolean;
  optional: boolean;
  actionLabel: string;
  /** In-page anchor (#...) or route (/...) or action key. */
  action: string;
  missing?: string[];
}

export interface SocialSetupResult {
  steps: SetupStep[];
  nextStep: SetupStep | null;
  completedCount: number;
  totalRequired: number;
  allRequiredDone: boolean;
  summary: string;
}

const SOCIAL_PLATFORMS = ['facebook', 'instagram', 'youtube', 'linkedin'] as const;

export function computeSocialSetup(input: SocialSetupInput): SocialSetupResult {
  const role = String(input.role || '').toUpperCase();
  const isOwner = role === 'OWNER';
  const activeAccounts = (input.accounts || []).filter((a) => a.isActive !== false);
  const activePlatforms = new Set(activeAccounts.map((a) => String(a.platform).toLowerCase()));
  const configured = input.configured || {};
  const integrations = input.integrations || null;
  const wa = input.whatsappStatus || null;
  const waManual =
    wa?.manual === true ||
    wa?.approvalMode === 'manual' ||
    integrations?.whatsapp?.manual === true ||
    integrations?.whatsapp?.approvalMode === 'manual';
  const ads = input.googleAdsConnection || null;

  const metaReady = integrations?.meta
    ? integrations.meta.configured === true
    : !!(configured.facebook || configured.instagram);
  const googleReady = integrations?.google
    ? integrations.google.configured === true
    : !!configured.youtube || !!configured.google_ads || ads?.oauthClientConfigured === true;
  const linkedinReady = integrations?.linkedin
    ? integrations.linkedin.configured === true
    : !!configured.linkedin;
  // Manual mode needs no provider credentials: approvals are sent by the owner
  // from their own WhatsApp Business App and decided on the website.
  const waReady = waManual || (integrations?.whatsapp
    ? integrations.whatsapp.configured === true
    : wa?.configured === true);

  const linkedinSoon = COMING_SOON.linkedinConnection;
  const waAutoSoon = COMING_SOON.whatsappAutoConnection;

  const missingKeys: string[] = [];
  if (!metaReady) missingKeys.push('Meta App (Facebook + Instagram)');
  if (!googleReady) missingKeys.push('Google OAuth (YouTube + Google Ads)');
  if (!linkedinSoon && !linkedinReady) missingKeys.push('LinkedIn OAuth');
  // Automatic WhatsApp delivery is Coming Soon. Until then Manual mode is the
  // working approval workflow, so no provider key is required.
  if (!waAutoSoon && !waReady) missingKeys.push(waManual ? 'WhatsApp approval delivery' : 'WhatsApp Cloud API');

  const steps: SetupStep[] = [];

  if (isOwner) {
    steps.push({
      id: 'owner_keys',
      title: 'Owner app keys saved',
      description:
        missingKeys.length === 0
          ? 'Meta aur Google keys configured hain — Facebook, Instagram aur YouTube connect buttons active hain.'
          : `Ye keys abhi missing hain: ${missingKeys.join(', ')}. Social → Setup & Keys me save karein.`,
      done: missingKeys.length === 0,
      optional: false,
      actionLabel: 'Open Setup & Keys',
      action: '#setup-keys',
      missing: missingKeys,
    });
  }

  steps.push({
    id: 'social_accounts',
    title: 'Connect a social account',
    description:
      activeAccounts.length > 0
        ? `${activeAccounts.length} account connected: ${activeAccounts
            .map((a) => a.accountName || a.platform)
            .join(', ')}.`
        : linkedinSoon
          ? 'Facebook Page, Instagram ya YouTube me se koi ek account connect karein (LinkedIn connection Coming Soon hai).'
          : 'Facebook Page, Instagram, YouTube ya LinkedIn me se koi ek account connect karein.',
    done: activeAccounts.length > 0,
    optional: false,
    actionLabel: 'Choose a platform',
    action: '#connect-platforms',
  });

  steps.push({
    id: 'whatsapp_live',
    title: waManual
      ? 'WhatsApp approval delivery ready (Manual mode)'
      : waAutoSoon
        ? 'WhatsApp approval delivery — Manual mode on karein'
        : 'WhatsApp approval delivery live',
    description: waManual
      ? 'Manual WhatsApp approval mode active hai — app koi automatic API message nahi bhejta. Content item se Open WhatsApp / Copy message karke apne WhatsApp Business App se bhejein, phir website par Approve/Reject karein. Approved scheduled posts due time par auto-publish hote hain.'
      : waAutoSoon
        ? 'Automatic WhatsApp connection abhi Coming Soon hai. Manual mode on karein — content item se Open WhatsApp / Copy message karke apne WhatsApp Business App se approval message bhejein, phir website par Approve/Reject karein. Approved scheduled posts due time par auto-publish hote hain.'
        : wa?.configured
          ? wa.mock
            ? 'WhatsApp abhi MOCK mode me hai — koi real approval message deliver nahi hota.'
            : `Live connected${wa.provider ? ` (${wa.provider})` : ''}. Agar message na aaye to Help tab me Meta error fixes dekhein (payment method / display name).`
          : 'WhatsApp approval delivery live configure nahi hai. Owner ko Meta Cloud API credentials save karni hongi, ya Manual WhatsApp mode choose karna hoga.',
    done: waManual ? true : waAutoSoon ? false : !!(wa?.configured && !wa?.mock),
    optional: false,
    actionLabel: waManual
      ? 'Open WhatsApp setup'
      : waAutoSoon
        ? 'Switch to Manual mode'
        : wa?.configured && !wa?.mock
          ? 'Open WhatsApp setup'
          : 'Go to WhatsApp setup',
    action: '#whatsapp',
  });

  steps.push({
    id: 'content_approved',
    title: 'Content ready with owner approval',
    description:
      input.content.approved > 0
        ? `${input.content.approved} approved item ready to publish/schedule.`
        : input.content.pendingApproval > 0
          ? `${input.content.pendingApproval} item owner approval ka wait kar raha hai.`
          : input.content.total > 0
            ? `${input.content.total} content item hai par koi approved nahi — approval request bhejein.`
            : 'Abhi koi content nahi hai — pehla content create karke WhatsApp approval bhejein.',
    done: input.content.approved > 0,
    optional: false,
    actionLabel:
      input.content.pendingApproval > 0
        ? 'Open Approvals'
        : input.content.total > 0
          ? 'Open Content Library'
          : 'Create Content',
    action:
      input.content.pendingApproval > 0
        ? '/approvals'
        : input.content.total > 0
          ? '/content/items'
          : '/content/items/create',
  });

  steps.push({
    id: 'google_ads',
    title: 'Google Ads connected (optional)',
    description:
      ads?.configured
        ? 'Google Ads connected hai — read-only checks active; koi campaign change/spend owner approval ke bina nahi hota (₹10 lakh hard cap).'
        : ads?.oauthClientConfigured
          ? 'Google OAuth ready hai, lekin Google Ads account abhi connect nahi hua. Customer ID save karke Connect Google Ads dabayein.'
          : 'Google OAuth Client ID & Secret save karein, phir Google Ads connect karein.',
    done: !!ads?.configured,
    optional: true,
    actionLabel: 'Open Google Ads setup',
    action: '#google-ads',
  });

  const optionalPlatforms = SOCIAL_PLATFORMS.filter((p) => !(p === 'linkedin' && linkedinSoon));
  const missingPlatforms = optionalPlatforms.filter((p) => !activePlatforms.has(p));
  steps.push({
    id: 'all_platforms',
    title: 'Connect all channels (optional)',
    description:
      missingPlatforms.length === 0
        ? linkedinSoon
          ? 'Facebook, Instagram aur YouTube sab connected hain (LinkedIn Coming Soon hai).'
          : 'Facebook, Instagram, YouTube aur LinkedIn sab connected hain.'
        : `Abhi connect nahi: ${missingPlatforms.join(', ')}.${linkedinSoon ? ' LinkedIn Coming Soon hai.' : ''}`,
    done: missingPlatforms.length === 0,
    optional: true,
    actionLabel: 'Show connect cards',
    action: '#connect-platforms',
  });

  const requiredSteps = steps.filter((s) => !s.optional);
  const completedRequired = requiredSteps.filter((s) => s.done);
  const nextStep =
    requiredSteps.find((s) => !s.done) ||
    steps.find((s) => !s.done && s.id !== 'all_platforms') ||
    null;

  const allRequiredDone = completedRequired.length === requiredSteps.length;
  const summary = allRequiredDone
    ? nextStep
      ? `Zaroori setup complete hai. Optional next step: ${nextStep.title}.`
      : 'Sab kuch ready hai — accounts connected, WhatsApp approval ready aur approved content available.'
    : `${completedRequired.length}/${requiredSteps.length} required steps done. Next: ${nextStep?.title}.`;

  return {
    steps,
    nextStep,
    completedCount: completedRequired.length,
    totalRequired: requiredSteps.length,
    allRequiredDone,
    summary,
  };
}
