import { describe, it, expect } from 'vitest';
import { computeSocialSetup } from './social-setup';

describe('computeSocialSetup auto assistant', () => {
  const liveLikeOwner = {
    role: 'OWNER',
    configured: { facebook: true, instagram: true, youtube: true, linkedin: true },
    accounts: [
      { platform: 'facebook', isActive: true, accountName: 'Ritesh Enterprises', isVerified: true },
      { platform: 'instagram', isActive: true, accountName: 'ritesh_enterprises', isVerified: true },
    ],
    integrations: {
      meta: { configured: true },
      google: { configured: true },
      linkedin: { configured: true },
      whatsapp: { configured: true, mock: false, manual: true, approvalMode: 'manual' },
      googleAds: { configured: true, oauthClientConfigured: true },
    },
    whatsappStatus: {
      configured: true,
      mock: false,
      provider: 'meta-whatsapp-business',
      manual: true,
      approvalMode: 'manual',
    },
    googleAdsConnection: { configured: true, connected: true, oauthClientConfigured: true },
    content: { total: 3, approved: 1, pendingApproval: 1 },
  };

  it('marks everything done for a fully configured owner account', () => {
    const result = computeSocialSetup(liveLikeOwner);
    expect(result.allRequiredDone).toBe(true);
    expect(result.nextStep).toBeNull();
    expect(result.completedCount).toBe(result.totalRequired);
    expect(result.steps.find((s) => s.id === 'whatsapp_live')?.done).toBe(true);
    expect(result.steps.find((s) => s.id === 'google_ads')?.done).toBe(true);
    expect(result.summary).toContain('Sab kuch ready');
  });

  it('guides automatic/mock WhatsApp mode to the working Manual mode instead of blocking on Coming Soon', () => {
    const result = computeSocialSetup({
      ...liveLikeOwner,
      whatsappStatus: { configured: true, mock: true, manual: false, approvalMode: 'auto' },
      integrations: {
        ...liveLikeOwner.integrations,
        whatsapp: { configured: true, mock: true, manual: false, approvalMode: 'auto' },
      },
    });
    expect(result.allRequiredDone).toBe(false);
    expect(result.nextStep?.id).toBe('whatsapp_live');
    expect(result.nextStep?.description).toContain('Coming Soon');
    expect(result.nextStep?.description).toContain('Manual mode');
    expect(result.nextStep?.action).toBe('#whatsapp');
    expect(result.nextStep?.actionLabel).toBe('Switch to Manual mode');
  });

  it('points the owner to Setup & Keys only for working platforms when app keys are missing', () => {
    const result = computeSocialSetup({
      ...liveLikeOwner,
      configured: { facebook: false, instagram: false, youtube: false, linkedin: false },
      integrations: {
        meta: { configured: false },
        google: { configured: false },
        linkedin: { configured: false },
        whatsapp: { configured: false, mock: false },
      },
      whatsappStatus: { configured: false, mock: true },
    });
    expect(result.nextStep?.id).toBe('owner_keys');
    expect(result.nextStep?.action).toBe('#setup-keys');
    expect(result.nextStep?.missing).toEqual([
      'Meta App (Facebook + Instagram)',
      'Google OAuth (YouTube + Google Ads)',
    ]);
    expect(result.steps.find((s) => s.id === 'all_platforms')?.description).not.toContain('linkedin');
  });

  it('skips owner key step for non-owner roles and starts with connecting an account', () => {
    const result = computeSocialSetup({
      role: 'MARKETER',
      configured: { facebook: true, instagram: true, youtube: true, linkedin: true },
      accounts: [],
      integrations: null,
      whatsappStatus: { configured: true, mock: false },
      googleAdsConnection: null,
      content: { total: 0, approved: 0, pendingApproval: 0 },
    });
    expect(result.steps.find((s) => s.id === 'owner_keys')).toBeUndefined();
    expect(result.nextStep?.id).toBe('social_accounts');
    expect(result.nextStep?.action).toBe('#connect-platforms');
  });

  it('sends pending-approval content to the Approvals queue and incomplete totals to Create Content', () => {
    const pending = computeSocialSetup({
      ...liveLikeOwner,
      content: { total: 1, approved: 0, pendingApproval: 1 },
    });
    const pendingStep = pending.steps.find((s) => s.id === 'content_approved');
    expect(pendingStep?.done).toBe(false);
    expect(pendingStep?.action).toBe('/approvals');
    expect(pendingStep?.actionLabel).toBe('Open Approvals');

    const empty = computeSocialSetup({
      ...liveLikeOwner,
      content: { total: 0, approved: 0, pendingApproval: 0 },
    });
    const emptyStep = empty.steps.find((s) => s.id === 'content_approved');
    expect(emptyStep?.action).toBe('/content/items/create');
    expect(emptyStep?.actionLabel).toBe('Create Content');
  });

  it('treats manual WhatsApp mode as a ready approval workflow without needing provider credentials', () => {
    const result = computeSocialSetup({
      ...liveLikeOwner,
      integrations: {
        ...liveLikeOwner.integrations,
        whatsapp: { configured: false, mock: true, manual: true, approvalMode: 'manual' },
      },
      whatsappStatus: {
        configured: false,
        mock: true,
        provider: 'mock',
        manual: true,
        approvalMode: 'manual',
      },
    });
    const waStep = result.steps.find((s) => s.id === 'whatsapp_live');
    expect(waStep?.done).toBe(true);
    expect(waStep?.title).toContain('Manual');
    expect(waStep?.description).toContain('Open WhatsApp');
    expect(result.steps.find((s) => s.id === 'owner_keys')?.done).toBe(true);
    expect(result.allRequiredDone).toBe(true);
  });

  it('does not require LinkedIn keys when LinkedIn connection is Coming Soon', () => {
    const result = computeSocialSetup({
      ...liveLikeOwner,
      integrations: {
        ...liveLikeOwner.integrations,
        linkedin: { configured: false },
      },
      configured: { facebook: true, instagram: true, youtube: true, linkedin: false },
      accounts: [
        ...liveLikeOwner.accounts,
        { platform: 'youtube', isActive: true, accountName: 'Ritesh Enterprises Channel', isVerified: true },
      ],
    });
    expect(result.steps.find((s) => s.id === 'owner_keys')?.done).toBe(true);
    expect(result.steps.find((s) => s.id === 'all_platforms')?.done).toBe(true);
    expect(result.steps.find((s) => s.id === 'all_platforms')?.description).toContain('LinkedIn Coming Soon');
    expect(result.allRequiredDone).toBe(true);
  });

  it('offers optional Google Ads connection as next step after required steps are done', () => {
    const result = computeSocialSetup({
      ...liveLikeOwner,
      googleAdsConnection: { configured: false, connected: false, oauthClientConfigured: true },
      integrations: { ...liveLikeOwner.integrations, googleAds: { configured: false, oauthClientConfigured: true } },
    });
    expect(result.allRequiredDone).toBe(true);
    expect(result.nextStep?.id).toBe('google_ads');
    expect(result.nextStep?.optional).toBe(true);
  });
});
