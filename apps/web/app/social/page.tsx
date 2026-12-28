'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  Play,
  Image as ImageIcon,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Link as LinkIcon,
  RefreshCw,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  Send,
  Globe,
  Target,
  KeyRound,
  BookOpen,
  Sparkles,
  ArrowRight,
  MessageCircle,
  Circle,
  Lock,
  Share2,
  ListChecks,
} from 'lucide-react';
import { api } from '@/lib/api';
import type {
  MetaIntegration,
  WhatsAppIntegration,
  WhatsAppStatus,
  GoogleIntegration,
  GoogleAdsIntegration,
  LinkedInIntegration,
} from '@/components/setup/types';
import { computeSocialSetup, type SetupStep } from '@/lib/social-setup';
import { COMING_SOON } from '@/lib/feature-flags';
import ComingSoonCard, { ComingSoonBadge } from '@/components/ComingSoonCard';

export type SocialPlatform = 'youtube' | 'facebook' | 'instagram' | 'linkedin';
type ConnectPlatform = SocialPlatform | 'google_ads';
type TabKey = 'connect' | 'publish' | 'setup';

// Owner-only Setup & Keys cards are split into lazy chunks so the default
// Connect tab does not download setup form code up front.
function SetupCardSkeleton() {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 animate-pulse" aria-busy="true">
      <span className="sr-only">Loading setup card...</span>
      <div className="h-5 w-48 bg-slate-200 rounded" />
      <div className="h-3 w-72 max-w-full bg-slate-100 rounded mt-3" />
      <div className="h-24 w-full bg-slate-100 rounded mt-4" />
    </div>
  );
}

const cardLoading = () => <SetupCardSkeleton />;
const MetaSetupCard = dynamic(() => import('@/components/setup/MetaSetupCard'), { ssr: false, loading: cardLoading });
const GoogleSetupCard = dynamic(() => import('@/components/setup/GoogleSetupCard'), { ssr: false, loading: cardLoading });
const LinkedInSetupCard = dynamic(() => import('@/components/setup/LinkedInSetupCard'), { ssr: false, loading: cardLoading });
const GoogleAdsSetupCard = dynamic(() => import('@/components/setup/GoogleAdsSetupCard'), { ssr: false, loading: cardLoading });
const WhatsAppSetupCard = dynamic(() => import('@/components/setup/WhatsAppSetupCard'), { ssr: false, loading: cardLoading });
const GeminiConnectionCard = dynamic(() => import('@/app/content/generate/GeminiConnectionCard'), {
  ssr: false,
  loading: cardLoading,
});

const PLATFORM_ORDER: SocialPlatform[] = ['facebook', 'instagram', 'youtube', 'linkedin'];
const CONNECT_ORDER: ConnectPlatform[] = ['facebook', 'instagram', 'youtube', 'linkedin', 'google_ads'];

const PLATFORM_LABELS: Record<
  ConnectPlatform,
  { label: string; icon: any; color: string; connectBg: string }
> = {
  youtube: { label: 'YouTube', icon: Play, color: 'text-red-600 bg-red-50 border-red-200', connectBg: 'bg-red-600 hover:bg-red-700' },
  facebook: { label: 'Facebook Page', icon: Smartphone, color: 'text-blue-700 bg-blue-50 border-blue-200', connectBg: 'bg-blue-600 hover:bg-blue-700' },
  instagram: { label: 'Instagram', icon: ImageIcon, color: 'text-purple-600 bg-purple-50 border-purple-200', connectBg: 'bg-purple-600 hover:bg-purple-700' },
  linkedin: { label: 'LinkedIn', icon: LinkIcon, color: 'text-sky-700 bg-sky-50 border-sky-200', connectBg: 'bg-sky-700 hover:bg-sky-800' },
  google_ads: { label: 'Google Ads', icon: Target, color: 'text-emerald-700 bg-emerald-50 border-emerald-200', connectBg: 'bg-emerald-600 hover:bg-emerald-700' },
};

const SETUP_HASHES = [
  'setup-keys',
  'meta-app-card',
  'google-oauth-card',
  'google-ads-card',
  'linkedin-oauth-card',
  'whatsapp-delivery-card',
  'gemini-connection-card',
];

function setupCardForPlatform(platform: SocialPlatform): string {
  if (platform === 'facebook' || platform === 'instagram') return 'meta-app-card';
  if (platform === 'youtube') return 'google-oauth-card';
  return 'linkedin-oauth-card';
}

interface Me {
  id: string;
  email: string;
  fullName: string;
  role: string;
  phone?: string | null;
  isActive: boolean;
}

interface SocialAccount {
  id: string;
  platform: string;
  accountName: string;
  accountId: string;
  pageId?: string | null;
  profilePictureUrl?: string | null;
  pageCategory?: string | null;
  instagramAccountId?: string | null;
  instagramAccountUsername?: string | null;
  accessTokenScopes?: string[] | null;
  lastSyncAt?: string | null;
  isVerified?: boolean | null;
  isActive: boolean;
}

interface ContentItem {
  id: string;
  title: string;
  status: string;
  format: string;
  scheduledFor?: string | null;
}

interface PublishedItem {
  id: string;
  platform: string;
  status: string;
  externalPostId?: string | null;
  externalUrl?: string | null;
  publishedAt?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  contentItem?: { id: string; title: string; format?: string } | null;
}

interface OwnerIntegrations {
  meta: MetaIntegration;
  whatsapp: WhatsAppIntegration;
  google: GoogleIntegration;
  googleAds: GoogleAdsIntegration;
  linkedin: LinkedInIntegration;
}

interface GoogleAdsConnection {
  configured: boolean;
  connected: boolean;
  oauthClientConfigured: boolean;
  source?: string;
  error?: string | null;
  message?: string;
  customerId?: string | null;
  updatedAt?: string | null;
}

interface AutoCheck {
  status: 'checking' | 'ok' | 'error';
  message: string;
}

const STATUS_STYLES: Record<string, string> = {
  PUBLISHED: 'bg-green-100 text-green-700 border-green-200',
  SCHEDULED: 'bg-blue-100 text-blue-700 border-blue-200',
  FAILED: 'bg-red-100 text-red-700 border-red-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function SocialPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const [contentAll, setContentAll] = useState<ContentItem[]>([]);
  const [published, setPublished] = useState<PublishedItem[]>([]);
  const [integrations, setIntegrations] = useState<OwnerIntegrations | null>(null);
  const [integrationsError, setIntegrationsError] = useState('');
  const [whatsappStatus, setWhatsappStatus] = useState<WhatsAppStatus | null>(null);
  const [googleAdsConn, setGoogleAdsConn] = useState<GoogleAdsConnection | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<TabKey>('connect');
  const [busyPlatform, setBusyPlatform] = useState<string | null>(null);
  const [busyAds, setBusyAds] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [autoChecks, setAutoChecks] = useState<Record<string, AutoCheck>>({});
  const [autoCheckedAt, setAutoCheckedAt] = useState<string | null>(null);

  const [publishContentId, setPublishContentId] = useState('');
  const [publishPlatform, setPublishPlatform] = useState<SocialPlatform>('facebook');
  const [publishAccountId, setPublishAccountId] = useState('');
  const [publishLoading, setPublishLoading] = useState(false);

  const autoCheckedRef = useRef<Set<string>>(new Set());
  const isOwner = String(me?.role || '').toUpperCase() === 'OWNER';

  const scrollToId = useCallback((id: string, delay = 90) => {
    if (!id) return;
    window.setTimeout(() => {
      const scroll = () => {
        const el = document.getElementById(id);
        if (!el) return false;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      };
      if (scroll()) return;
      // Setup cards are lazy-loaded now; wait for the target card to mount.
      let attempts = 0;
      const timer = window.setInterval(() => {
        attempts += 1;
        if (scroll() || attempts >= 30) window.clearInterval(timer);
      }, 100);
    }, delay);
  }, []);

  const openSetupCard = useCallback(
    (cardId: string) => {
      if (!isOwner) return;
      setTab('setup');
      scrollToId(cardId);
    },
    [isOwner, scrollToId]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected');
    const oauthError = params.get('error');
    const errorDetail = params.get('detail');
    const errorPlatform = (params.get('platform') || '').toLowerCase();
    const hash = window.location.hash.replace('#', '');
    const cleanUrl = '/social' + (hash ? `#${hash}` : '');

    if (connected) {
      if (connected === 'google_ads') {
        setNotice(
          'Google Ads connected successfully. Read-only account checks active hain; koi campaign change ya spend owner approval ke bina nahi hota.'
        );
      } else {
        const label = PLATFORM_LABELS[connected as ConnectPlatform]?.label || connected;
        const ig = params.get('instagram');
        setNotice(
          `${label} connected successfully.` +
            (connected === 'facebook' && ig === 'true' ? ' Linked Instagram account(s) were also connected.' : '')
        );
        if (connected === 'facebook' && ig === 'true') setPublishPlatform('instagram');
      }
    }
    if (oauthError) {
      const setupHints: Record<string, string> = {
        youtube:
          'Open Social → Setup & Keys → Google OAuth Setup → "Check Google setup" dabayein, red items fix karein (exact redirect URI Google Cloud Console → APIs & Services → Credentials → "Web application" OAuth client → Authorized redirect URIs me hona chahiye, aur YouTube Data API v3 enabled ho), phir Connect YouTube phir se dabayein. Help tab me screenshots hain.',
        linkedin:
          'Open Social → Setup & Keys → LinkedIn OAuth Setup → "Check LinkedIn setup" dabayein, red items fix karein (Authorized redirect URL LinkedIn app ke Auth tab me exact match kare, aur "Share on LinkedIn" + "Sign In with LinkedIn using OpenID Connect" products add hon), phir Connect LinkedIn phir se dabayein. Help tab me screenshots hain.',
        facebook:
          'Open Social → Setup & Keys → Meta App Setup → "Check Meta setup" dabayein, red items fix karein, phir Connect Facebook phir se dabayein. Help tab me screenshots hain.',
        instagram:
          'Open Social → Setup & Keys → Meta App Setup → "Check Meta setup" dabayein, red items fix karein, phir Connect Instagram phir se dabayein. Help tab me screenshots hain.',
        google_ads:
          'Open Social → Setup & Keys → Google OAuth Setup → "Check Google setup" dabayein. redirect_uri_mismatch ka matlab: wahan dikhaya exact Google Ads redirect URI Google Cloud Console → APIs & Services → Credentials → "Web application" OAuth client → Authorized redirect URIs me add karna hai. Google Ads card me Customer ID save karke phir Connect Google Ads dabayein. Help tab me screenshots hain.',
      };
      const platformLabel = PLATFORM_LABELS[errorPlatform as ConnectPlatform]?.label || 'Social';
      const hint =
        setupHints[errorPlatform] ||
        'Open Social → Setup & Keys → platform card → Check setup, red items fix karein, phir Connect again dabayein. Help tab me screenshots hain.';
      if (oauthError === 'oauth_access_denied') {
        setError(
          `${platformLabel} login was cancelled or the required permissions were not granted. Click Connect again and approve all requested permissions.` +
            (errorDetail ? ` (${errorDetail})` : '')
        );
      } else if (errorDetail) {
        setError(`${platformLabel} connection failed (${oauthError}): ${errorDetail}. ${hint}`);
      } else {
        setError(`${platformLabel} connection failed (${oauthError}). ${hint}`);
      }
    }
    // Clear the query string so refresh doesn't repeat the notice.
    if (connected || oauthError) {
      window.history.replaceState({}, '', cleanUrl);
    }

    let mounted = true;
    (async () => {
      try {
        const [meRes, accountsRes, contentRes, publishedRes, whatsappRes, adsConnRes] = await Promise.all([
          api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as unknown as Me })),
          api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts'),
          api.get<{ items: ContentItem[] }>('/api/content/items').catch(() => ({ items: [] })),
          api.get<{ published: PublishedItem[] }>('/api/social/published').catch(() => ({ published: [] })),
          api.get<WhatsAppStatus>('/api/whatsapp/status').catch(() => null),
          api.get<GoogleAdsConnection>('/api/ads/google/connection').catch(() => null),
        ]);
        if (!mounted) return;
        const user = meRes?.user || null;
        const ownerFlag = String(user?.role || '').toUpperCase() === 'OWNER';
        setMe(user);
        setAccounts(accountsRes.accounts || []);
        setConfigured(accountsRes.configured || {});
        setContentAll(contentRes?.items || []);
        setPublished(publishedRes?.published || []);
        setWhatsappStatus(whatsappRes || null);
        setGoogleAdsConn(adsConnRes || null);

        if (ownerFlag) {
          try {
            const integ = await api.get<OwnerIntegrations>('/api/settings/integrations');
            if (!mounted) return;
            setIntegrations(integ);
            setIntegrationsError('');
          } catch (err: any) {
            if (!mounted) return;
            setIntegrationsError(err?.message || 'Could not load owner setup & keys');
          }
        }
        if (!mounted) return;

        // Open the most useful tab and scroll target from the URL hash/query.
        let initialTab: TabKey = 'connect';
        let scrollTarget = '';
        const tabQuery = (params.get('tab') || '').toLowerCase();
        if (tabQuery === 'setup' && ownerFlag) {
          initialTab = 'setup';
          scrollTarget = SETUP_HASHES.includes(hash) ? hash : 'setup-keys';
        } else if (tabQuery === 'publish') {
          initialTab = 'publish';
          if (hash === 'history') scrollTarget = 'history';
        } else if (hash) {
          if (SETUP_HASHES.includes(hash)) {
            if (ownerFlag) {
              initialTab = 'setup';
              scrollTarget = hash;
            } else if (hash === 'google-ads-card') {
              scrollTarget = 'google-ads';
            } else if (hash === 'whatsapp-delivery-card') {
              scrollTarget = 'whatsapp';
            } else {
              scrollTarget = 'connect-platforms';
            }
          } else if (hash === 'publish' || hash === 'history') {
            initialTab = 'publish';
            if (hash === 'history') scrollTarget = 'history';
          } else {
            scrollTarget = hash;
          }
        }
        setTab(initialTab);
        if (scrollTarget) scrollToId(scrollTarget, 180);
      } catch (err: any) {
        if (mounted) setError(err.message || 'Failed to load social data');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [scrollToId]);

  // React to in-page hash changes as well (e.g. clicking a #hash link while
  // already on /social) so owner setup cards always open on the right tab.
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.replace('#', '');
      if (!hash) return;
      if (SETUP_HASHES.includes(hash)) {
        if (isOwner) {
          setTab('setup');
          scrollToId(hash, 140);
        } else if (hash === 'google-ads-card') {
          setTab('connect');
          scrollToId('google-ads', 140);
        } else if (hash === 'whatsapp-delivery-card') {
          setTab('connect');
          scrollToId('whatsapp', 140);
        } else {
          setTab('connect');
          scrollToId('connect-platforms', 140);
        }
      } else if (hash === 'publish' || hash === 'history') {
        setTab('publish');
        if (hash === 'history') scrollToId('history', 140);
      } else {
        scrollToId(hash, 140);
      }
    };
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [isOwner, scrollToId]);

  // Auto-run a safe, read-only live connection check once per connected account
  // after login / page load, so the setup assistant reflects real provider status.
  useEffect(() => {
    if (loading) return;
    const active = accounts.filter((a) => a.isActive);
    let anyStarted = false;
    for (const acc of active) {
      if (autoCheckedRef.current.has(acc.id)) continue;
      autoCheckedRef.current.add(acc.id);
      anyStarted = true;
      setAutoChecks((prev) => ({
        ...prev,
        [acc.id]: { status: 'checking', message: 'Live connection check chal raha hai…' },
      }));
      api
        .post<any>(`/api/social/accounts/${acc.id}/test`)
        .then((res) => {
          setAutoChecks((prev) => ({
            ...prev,
            [acc.id]: res.success
              ? {
                  status: 'ok',
                  message: res.accountInfo?.name
                    ? `Live check OK — ${res.accountInfo.name}`
                    : 'Live check OK',
                }
              : { status: 'error', message: res.error || 'Connection test failed' },
          }));
        })
        .catch((err: any) => {
          setAutoChecks((prev) => ({
            ...prev,
            [acc.id]: { status: 'error', message: err?.message || 'Connection test failed' },
          }));
        });
    }
    if (anyStarted) setAutoCheckedAt(new Date().toLocaleTimeString('en-IN'));
  }, [loading, accounts]);

  // Keep the selected account valid when the platform changes.
  useEffect(() => {
    const eligible = accounts.filter((a) => a.platform === publishPlatform && a.isActive);
    if (!eligible.some((a) => a.id === publishAccountId)) {
      setPublishAccountId(eligible[0]?.id || '');
    }
  }, [publishPlatform, accounts, publishAccountId]);

  const approvedContent = useMemo(
    () => contentAll.filter((c) => String(c.status).toUpperCase() === 'APPROVED'),
    [contentAll]
  );
  const contentCounts = useMemo(
    () => ({
      total: contentAll.length,
      approved: contentAll.filter((c) => String(c.status).toUpperCase() === 'APPROVED').length,
      pendingApproval: contentAll.filter((c) => String(c.status).toUpperCase() === 'PENDING_APPROVAL').length,
    }),
    [contentAll]
  );

  const setupResult = useMemo(
    () =>
      computeSocialSetup({
        role: me?.role,
        configured,
        accounts,
        integrations: integrations
          ? {
              meta: integrations.meta,
              google: integrations.google,
              googleAds: integrations.googleAds,
              linkedin: integrations.linkedin,
              whatsapp: integrations.whatsapp,
            }
          : null,
        whatsappStatus: whatsappStatus
          ? {
              configured: whatsappStatus.configured,
              mock: whatsappStatus.mock,
              provider: whatsappStatus.provider,
              manual: whatsappStatus.manual,
              approvalMode: whatsappStatus.approvalMode,
            }
          : null,
        googleAdsConnection: googleAdsConn
          ? {
              configured: googleAdsConn.configured,
              connected: googleAdsConn.connected,
              oauthClientConfigured: googleAdsConn.oauthClientConfigured,
            }
          : null,
        content: contentCounts,
      }),
    [me, configured, accounts, integrations, whatsappStatus, googleAdsConn, contentCounts]
  );

  const eligibleAccounts = accounts.filter((a) => a.platform === publishPlatform && a.isActive);

  const refreshAll = async () => {
    setRefreshing(true);
    setError('');
    try {
      const [meRes, accountsRes, contentRes, publishedRes, whatsappRes, adsConnRes] = await Promise.all([
        api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as unknown as Me })),
        api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts'),
        api.get<{ items: ContentItem[] }>('/api/content/items').catch(() => ({ items: [] })),
        api.get<{ published: PublishedItem[] }>('/api/social/published').catch(() => ({ published: [] })),
        api.get<WhatsAppStatus>('/api/whatsapp/status').catch(() => null),
        api.get<GoogleAdsConnection>('/api/ads/google/connection').catch(() => null),
      ]);
      const user = meRes?.user || null;
      const ownerFlag = String(user?.role || '').toUpperCase() === 'OWNER';
      setMe(user);
      setAccounts(accountsRes.accounts || []);
      setConfigured(accountsRes.configured || {});
      setContentAll(contentRes?.items || []);
      setPublished(publishedRes?.published || []);
      setWhatsappStatus(whatsappRes || null);
      setGoogleAdsConn(adsConnRes || null);
      if (ownerFlag) {
        try {
          const integ = await api.get<OwnerIntegrations>('/api/settings/integrations');
          setIntegrations(integ);
          setIntegrationsError('');
        } catch (err: any) {
          setIntegrationsError(err?.message || 'Could not load owner setup & keys');
        }
      } else {
        setIntegrations(null);
      }
      autoCheckedRef.current = new Set();
      setAutoChecks({});
      setNotice('Status refreshed — setup checklist aur live checks update ho gaye.');
    } catch (err: any) {
      setError(err.message || 'Failed to refresh status');
    } finally {
      setRefreshing(false);
    }
  };

  const runStepAction = (step: SetupStep) => {
    const action = step.action;
    if (!action.startsWith('#')) {
      router.push(action);
      return;
    }
    const id = action.slice(1);
    if (id === 'setup-keys') {
      if (isOwner) {
        setTab('setup');
        scrollToId('setup-keys');
      } else {
        setTab('connect');
        scrollToId('connect-platforms');
      }
      return;
    }
    setTab('connect');
    scrollToId(id);
  };

  const handleConnect = async (platform: SocialPlatform) => {
    setError('');
    setNotice('');
    if (platform === 'linkedin' && COMING_SOON.linkedinConnection) {
      setError('LinkedIn connection abhi Coming Soon hai. Facebook, Instagram aur YouTube abhi use kar sakte hain.');
      return;
    }
    setBusyPlatform(platform);
    try {
      const res = await api.get<{ authUrl: string }>(`/api/social/oauth/${platform}`);
      if (res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        setError(`No OAuth URL returned for ${platform}.`);
        setBusyPlatform(null);
      }
    } catch (err: any) {
      setError(err.message || `Could not start ${platform} connection`);
      setBusyPlatform(null);
    }
  };

  const handleGoogleAdsConnect = async () => {
    setError('');
    setNotice('');
    setBusyAds(true);
    try {
      const res = await api.get<{ authUrl: string }>('/api/ads/google/oauth/start?returnTo=%2Fsocial');
      if (res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        setError('No Google OAuth URL returned for Google Ads.');
        setBusyAds(false);
      }
    } catch (err: any) {
      setError(err.message || 'Could not start Google Ads connection');
      setBusyAds(false);
    }
  };

  const handleTestConnection = async (id: string) => {
    setError('');
    setNotice('');
    setBusyId(id);
    setAutoChecks((prev) => ({
      ...prev,
      [id]: { status: 'checking', message: 'Live connection check chal raha hai…' },
    }));
    try {
      const res = await api.post<any>(`/api/social/accounts/${id}/test`);
      if (res.success) {
        const msg = `Live check OK${res.accountInfo?.name ? ` — ${res.accountInfo.name}` : ''}`;
        setNotice(`Connection test successful${res.accountInfo?.name ? ` — ${res.accountInfo.name}` : ''}.`);
        setAutoChecks((prev) => ({ ...prev, [id]: { status: 'ok', message: msg } }));
      } else {
        setError(`Connection test failed: ${res.error || 'Unknown error'}`);
        setAutoChecks((prev) => ({
          ...prev,
          [id]: { status: 'error', message: res.error || 'Connection test failed' },
        }));
      }
      autoCheckedRef.current.add(id);
      const updated = await api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>(
        '/api/social/accounts'
      );
      setAccounts(updated.accounts || []);
      setConfigured(updated.configured || {});
    } catch (err: any) {
      setError(`Connection test failed: ${err.message}`);
      setAutoChecks((prev) => ({
        ...prev,
        [id]: { status: 'error', message: err?.message || 'Connection test failed' },
      }));
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnect = async (acc: SocialAccount) => {
    if (!window.confirm(`Disconnect ${acc.accountName} (${acc.platform})? Publishing history is kept.`)) return;
    setError('');
    setNotice('');
    setBusyId(acc.id);
    try {
      await api.delete(`/api/social/accounts/${acc.id}`);
      setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
      setNotice(`${acc.accountName} disconnected.`);
    } catch (err: any) {
      setError(err.message || 'Disconnect failed');
    } finally {
      setBusyId(null);
    }
  };

  const refreshPublished = async () => {
    const updated = await api.get<{ published: PublishedItem[] }>('/api/social/published');
    setPublished(updated.published || []);
  };

  const handleRetry = async (id: string) => {
    setError('');
    setNotice('');
    setBusyId(id);
    try {
      const response = await api.post<any>(`/api/social/publish/${id}/retry`);
      if (response.success) {
        setNotice('Publishing retried successfully.');
      } else {
        setError(`Retry failed: ${response.error || 'Unknown error'}`);
      }
      await refreshPublished();
    } catch (err: any) {
      setError(err.message || 'Retry failed');
      await refreshPublished().catch(() => undefined);
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (id: string) => {
    if (!window.confirm('Cancel this scheduled publish?')) return;
    setError('');
    setNotice('');
    setBusyId(id);
    try {
      await api.post(`/api/social/publish/${id}/cancel`);
      setNotice('Scheduled publish cancelled.');
      await refreshPublished();
    } catch (err: any) {
      setError(err.message || 'Cancel failed');
    } finally {
      setBusyId(null);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (publishPlatform === 'linkedin' && COMING_SOON.linkedinConnection) {
      setError('LinkedIn connection abhi Coming Soon hai. Facebook, Instagram ya YouTube chunein.');
      return;
    }
    if (!publishContentId || !publishAccountId) {
      setError('Select approved content and one of your connected accounts first.');
      return;
    }
    setPublishLoading(true);
    try {
      const payload: any = {
        content_item_id: publishContentId,
        platform: publishPlatform,
        social_account_id: publishAccountId,
      };

      const response = await api.post<any>('/api/social/publish', payload);
      if (response.success) {
        setNotice(
          response.externalUrl
            ? `Published successfully — ${response.externalUrl}`
            : 'Published successfully.'
        );
        setPublishContentId('');
        await refreshPublished();
      } else {
        setError(response.error || 'Publish failed');
        await refreshPublished().catch(() => undefined);
      }
    } catch (err: any) {
      setError(err.message || 'Publish failed');
    } finally {
      setPublishLoading(false);
    }
  };

  // Owner setup card callbacks keep the UI checklist in sync immediately.
  const handleMetaUpdated = (m: MetaIntegration) => {
    setIntegrations((prev) => (prev ? { ...prev, meta: m } : prev));
    setConfigured((prev) => ({
      ...prev,
      facebook: Boolean(m.platforms?.facebook ?? m.configured),
      instagram: Boolean(m.platforms?.instagram ?? m.configured),
    }));
  };

  const handleGoogleUpdated = (g: GoogleIntegration, ads?: GoogleAdsIntegration) => {
    setIntegrations((prev) =>
      prev ? { ...prev, google: g, ...(ads ? { googleAds: ads } : {}) } : prev
    );
    setConfigured((prev) => ({
      ...prev,
      youtube: Boolean(g.platforms?.youtube ?? g.configured),
    }));
    setGoogleAdsConn((prev) =>
      prev
        ? {
            ...prev,
            oauthClientConfigured: Boolean(g.configured),
            ...(ads ? { configured: ads.configured, connected: ads.connected } : {}),
          }
        : prev
    );
  };

  const handleLinkedInUpdated = (l: LinkedInIntegration) => {
    setIntegrations((prev) => (prev ? { ...prev, linkedin: l } : prev));
    setConfigured((prev) => ({ ...prev, linkedin: Boolean(l.configured) }));
  };

  const handleGoogleAdsUpdated = (ads: GoogleAdsIntegration) => {
    setIntegrations((prev) => (prev ? { ...prev, googleAds: ads } : prev));
    setGoogleAdsConn((prev) =>
      prev
        ? {
            ...prev,
            configured: ads.configured,
            connected: ads.connected,
            oauthClientConfigured: ads.oauthClientConfigured,
          }
        : {
            configured: ads.configured,
            connected: ads.connected,
            oauthClientConfigured: ads.oauthClientConfigured,
          }
    );
  };

  const handleWhatsAppUpdated = (w: WhatsAppIntegration) => {
    setIntegrations((prev) => (prev ? { ...prev, whatsapp: w } : prev));
    const manual = w.manual === true || w.approvalMode === 'manual';
    setWhatsappStatus({
      provider: w.provider,
      configured: w.configured,
      mock: w.mock,
      approvalMode: w.approvalMode,
      manual,
      source: w.source,
      ownerWhatsAppNumber: w.ownerWhatsAppNumber,
      webhookUrl: w.webhookUrl,
      updatedAt: w.updatedAt,
      error: w.error,
      message: manual
        ? `Manual WhatsApp approval mode active hai: app koi automatic API message nahi bhejta. Open WhatsApp / copy message karke apne WhatsApp se ${w.ownerWhatsAppNumber || 'owner number'} par bhejein, phir website par Approve/Reject karein.`
        : w.mock
          ? 'MOCK WhatsApp mode: messages simulate hote hain, real delivery nahi hoti.'
          : w.configured
            ? `Live WhatsApp delivery connected via ${w.provider}. Approval requests ${w.ownerWhatsAppNumber || 'owner number'} par jate hain.`
            : w.error || 'WhatsApp abhi configured nahi hai.',
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-4 mx-auto" />
          <p className="text-slate-600">Loading social accounts &amp; auto setup status...</p>
        </div>
      </div>
    );
  }

  const waManual = whatsappStatus?.manual === true || whatsappStatus?.approvalMode === 'manual';
  const waLive = !waManual && !!(whatsappStatus?.configured && !whatsappStatus?.mock);
  const adsConnected = !!googleAdsConn?.configured;
  const adsOAuthReady = !!(
    googleAdsConn?.oauthClientConfigured ??
    integrations?.google?.configured ??
    configured.youtube
  );
  const progressPct =
    setupResult.totalRequired > 0
      ? Math.round((setupResult.completedCount / setupResult.totalRequired) * 100)
      : 100;

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between mb-5 gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Share2 className="w-6 h-6 text-blue-600" /> Social &amp; Connections
            </h1>
            <p className="text-slate-600 mt-1 max-w-3xl">
              Facebook Page, Instagram, YouTube, Google Ads aur WhatsApp approval — sab ek hi jagah. LinkedIn aur
              WhatsApp auto connection abhi <strong>Coming Soon</strong> hain. Login ke baad auto setup assistant real
              status check karke agla step batata hai. Sirf owner-approved content publish hota hai; koi post ya
              WhatsApp message apne aap approve nahi hota.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/help"
              className="px-3 py-2 text-sm font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <BookOpen className="w-4 h-4" /> Help &amp; Screenshots
            </Link>
            <button
              type="button"
              onClick={refreshAll}
              disabled={refreshing}
              className="px-3 py-2 text-sm font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh status
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 mb-5" role="tablist" aria-label="Social sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'connect'}
            onClick={() => setTab('connect')}
            className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 border transition ${
              tab === 'connect'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <LinkIcon className="w-4 h-4" /> Connect &amp; Setup
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'publish'}
            onClick={() => setTab('publish')}
            className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 border transition ${
              tab === 'publish'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Send className="w-4 h-4" /> Publish &amp; History
          </button>
          {isOwner && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'setup'}
              onClick={() => setTab('setup')}
              className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 border transition ${
                tab === 'setup'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <KeyRound className="w-4 h-4" /> Setup &amp; Keys
              <span className="ml-1 rounded-full bg-amber-100 text-amber-800 px-1.5 text-[10px] font-semibold border border-amber-200">
                OWNER
              </span>
            </button>
          )}
        </div>

        {notice && (
          <div className="mb-4 p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'connect' && (
          <>
            {/* Auto Setup Assistant */}
            <section
              id="auto-setup"
              className="mb-8 rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="max-w-2xl">
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-blue-600" /> Auto Setup Assistant
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Ye checklist real API status se banti hai. Connected accounts ka read-only live check bhi apne aap
                    hota hai. Koi content approve/publish ya WhatsApp message automatically nahi bheja jata.
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                    <ListChecks className="w-3.5 h-3.5" /> {setupResult.completedCount}/{setupResult.totalRequired} required steps
                  </span>
                  {autoCheckedAt && (
                    <p className="text-[11px] text-slate-500 mt-1">Live account check: {autoCheckedAt}</p>
                  )}
                </div>
              </div>

              <div className="mt-3 h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${setupResult.allRequiredDone ? 'bg-green-600' : 'bg-blue-600'}`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-sm font-medium text-slate-800 mt-3">{setupResult.summary}</p>

              {setupResult.nextStep && (
                <div className="mt-3 rounded-lg border border-blue-200 bg-white p-4 flex items-start justify-between gap-4 flex-wrap">
                  <div className="max-w-2xl">
                    <p className="text-[11px] uppercase tracking-wide font-semibold text-blue-700">
                      {setupResult.nextStep.optional ? 'Optional next step' : 'Next step'}
                    </p>
                    <p className="font-semibold text-slate-900 mt-0.5">{setupResult.nextStep.title}</p>
                    <p className="text-sm text-slate-600 mt-0.5">{setupResult.nextStep.description}</p>
                  </div>
                  <button
                    type="button"
                    id="auto-setup-next-btn"
                    onClick={() => runStepAction(setupResult.nextStep as SetupStep)}
                    className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-1.5 shrink-0"
                  >
                    {setupResult.nextStep.actionLabel} <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2">
                {setupResult.steps.map((step) => (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => runStepAction(step)}
                    className="text-left flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white/80 hover:bg-white px-3 py-2.5 transition"
                  >
                    {step.done ? (
                      <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 mt-0.5 shrink-0" />
                    )}
                    <span className="min-w-0">
                      <span className={`block text-sm font-medium ${step.done ? 'text-slate-700' : 'text-slate-900'}`}>
                        {step.title}
                        {step.optional && <span className="text-xs font-normal text-slate-400"> · optional</span>}
                      </span>
                      <span className="block text-xs text-slate-500 mt-0.5">{step.description}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Connect Platforms (social + Google Ads) */}
            <section id="connect-platforms" className="mb-8 scroll-mt-24">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
                <h2 className="text-lg font-bold text-slate-900">Connect a Platform</h2>
                <p className="text-xs text-slate-500">
                  Setup keys sirf owner save kar sakta hai —{' '}
                  {isOwner ? (
                    <button type="button" onClick={() => setTab('setup')} className="text-blue-600 font-medium hover:underline">
                      Open Setup &amp; Keys
                    </button>
                  ) : (
                    <Link href="/help" className="text-blue-600 font-medium hover:underline">
                      Help &amp; screenshots dekhein
                    </Link>
                  )}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                {CONNECT_ORDER.map((platform) => {
                  const info = PLATFORM_LABELS[platform];
                  const Icon = info.icon;

                  if (platform === 'google_ads') {
                    return (
                      <div
                        key={platform}
                        id="google-ads"
                        className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col scroll-mt-24"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className={`w-10 h-10 rounded-lg border flex items-center justify-center ${info.color}`}>
                            <Icon className="w-5 h-5" />
                          </div>
                          {adsConnected ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-200">
                              <CheckCircle2 className="w-3 h-3" /> Connected
                            </span>
                          ) : adsOAuthReady ? (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                              Not connected
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 border border-amber-200">
                              Not configured
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-slate-900">Google Ads</div>
                        <p className="text-xs text-slate-500 mt-1 mb-4">
                          Read-only account checks ke liye Google Ads connect karein. Koi campaign change ya spend owner
                          approval aur ₹10 lakh hard cap ke bina nahi hota.
                        </p>
                        <div className="mt-auto space-y-2">
                          {!isOwner ? (
                            <div className="text-xs leading-snug text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                              Google Ads connection owner ke Google account se hota hai. Owner ise Social → Setup &amp;
                              Keys → Google Ads se connect karega. Aap status yahan dekh sakte hain.
                            </div>
                          ) : adsConnected ? (
                            <>
                              <Link
                                href="/ads"
                                className="w-full py-2 px-3 rounded-md text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center gap-2"
                              >
                                Open Google Ads <ExternalLink className="w-4 h-4" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => openSetupCard('google-ads-card')}
                                className="w-full text-xs text-slate-500 hover:text-slate-800 hover:underline inline-flex items-center justify-center gap-1"
                              >
                                <KeyRound className="w-3.5 h-3.5" /> Google Ads setup card
                              </button>
                            </>
                          ) : adsOAuthReady ? (
                            <>
                              <button
                                type="button"
                                onClick={handleGoogleAdsConnect}
                                disabled={busyAds}
                                className={`w-full py-2 px-3 rounded-md text-sm font-medium text-white disabled:opacity-50 flex items-center justify-center gap-2 ${info.connectBg}`}
                              >
                                {busyAds ? (
                                  <RefreshCw className="w-4 h-4 animate-spin" />
                                ) : (
                                  <LinkIcon className="w-4 h-4" />
                                )}
                                {busyAds ? 'Opening...' : 'Connect Google Ads'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openSetupCard('google-ads-card')}
                                className="w-full text-xs text-slate-500 hover:text-slate-800 hover:underline inline-flex items-center justify-center gap-1"
                              >
                                <KeyRound className="w-3.5 h-3.5" /> Save Customer ID / setup
                              </button>
                            </>
                          ) : (
                            <div className="text-xs leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                              Pehle Google OAuth Client ID &amp; Secret save karein, phir Google Ads connect karein.
                              <button
                                type="button"
                                onClick={() => openSetupCard('google-oauth-card')}
                                className="mt-1.5 block font-semibold underline"
                              >
                                Open Google OAuth setup
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  const isConfigured = !!configured[platform];
                  const platformAccounts = accounts.filter((a) => a.platform === platform && a.isActive);
                  const platformSetupCard = setupCardForPlatform(platform);

                  if (platform === 'linkedin' && COMING_SOON.linkedinConnection) {
                    return (
                      <div key={platform} id="linkedin" className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col scroll-mt-24">
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div className={`w-10 h-10 rounded-lg border flex items-center justify-center ${info.color}`}>
                            <Icon className="w-5 h-5" />
                          </div>
                          {platformAccounts.length > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-200">
                              <CheckCircle2 className="w-3 h-3" /> Connected
                            </span>
                          ) : (
                            <ComingSoonBadge />
                          )}
                        </div>
                        <div className="font-semibold text-slate-900">{info.label}</div>
                        <p className="text-xs text-slate-500 mt-1 mb-4">
                          LinkedIn connection abhi <strong>Coming Soon</strong> hai. Tab tak Facebook, Instagram aur
                          YouTube par publish karein.
                        </p>
                        <div className="mt-auto space-y-2">
                          {platformAccounts.length > 0 && (
                            <p className="text-xs leading-snug text-green-800 bg-green-50 border border-green-200 rounded-md px-3 py-2">
                              Aapka pehle se juda LinkedIn account safe hai — detail “Your Connected Accounts” me hai.
                            </p>
                          )}
                          <p className="text-xs leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                            Aapke saved LinkedIn credentials safe hain. Feature launch hote hi yahan Connect button aa
                            jayega.
                          </p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={platform} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col">
                      <div className="flex items-center justify-between mb-3">
                        <div className={`w-10 h-10 rounded-lg border flex items-center justify-center ${info.color}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        {platformAccounts.length > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-200">
                            <CheckCircle2 className="w-3 h-3" /> Connected
                          </span>
                        ) : isConfigured ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                            Not connected
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 border border-amber-200">
                            Not configured
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-slate-900">{info.label}</div>
                      <p className="text-xs text-slate-500 mt-1 mb-4">
                        {platform === 'facebook' && 'Connect a Facebook Page. Linked Instagram business accounts are discovered automatically.'}
                        {platform === 'instagram' && 'Connect an Instagram business account via Facebook Login.'}
                        {platform === 'youtube' && 'Connect a YouTube channel to upload Shorts and videos.'}
                        {platform === 'linkedin' && 'Connect a LinkedIn profile or company page for B2B posts.'}
                      </p>
                      <div className="mt-auto space-y-2">
                        {isConfigured ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleConnect(platform)}
                              disabled={busyPlatform === platform}
                              className={`w-full py-2 px-3 rounded-md text-sm font-medium text-white disabled:opacity-50 flex items-center justify-center gap-2 ${info.connectBg}`}
                            >
                              {busyPlatform === platform ? (
                                <RefreshCw className="w-4 h-4 animate-spin" />
                              ) : (
                                <LinkIcon className="w-4 h-4" />
                              )}
                              {busyPlatform === platform
                                ? 'Opening...'
                                : platformAccounts.length > 0
                                  ? `Reconnect ${platform === 'facebook' ? 'Facebook' : platform === 'youtube' ? 'YouTube' : platform === 'linkedin' ? 'LinkedIn' : 'Instagram'}`
                                  : `Connect ${platform === 'facebook' ? 'Facebook' : platform === 'youtube' ? 'YouTube' : platform === 'linkedin' ? 'LinkedIn' : 'Instagram'}`}
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => openSetupCard(platformSetupCard)}
                                className="w-full text-xs text-slate-500 hover:text-slate-800 hover:underline inline-flex items-center justify-center gap-1"
                              >
                                <KeyRound className="w-3.5 h-3.5" /> Setup &amp; Keys
                              </button>
                            )}
                          </>
                        ) : isOwner ? (
                          <div className="text-xs leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                            {platform === 'facebook' || platform === 'instagram'
                              ? 'Meta App ID & App Secret save nahi hain.'
                              : platform === 'youtube'
                                ? 'Google OAuth Client ID & Client Secret save nahi hain.'
                                : 'LinkedIn Client ID & Client Secret save nahi hain.'}
                            <button
                              type="button"
                              onClick={() => openSetupCard(platformSetupCard)}
                              className="mt-1.5 block font-semibold underline"
                            >
                              Open setup card
                            </button>
                          </div>
                        ) : (
                          <div className="text-xs leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                            Owner ne abhi is platform ki keys save nahi ki hain. Owner Social → Setup &amp; Keys me
                            save karega, phir aap yahan se connect kar payenge.{' '}
                            <Link href="/help" className="font-semibold underline">
                              Help
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* WhatsApp Approval Delivery status */}
            <section id="whatsapp" className="mb-8 scroll-mt-24">
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="max-w-3xl">
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                      <MessageCircle className="w-5 h-5 text-green-600" /> WhatsApp Approval Delivery
                      <ComingSoonBadge label="Coming Soon — Auto connection" />
                    </h2>
                    <p className="text-sm text-slate-600 mt-1">
                      Automatic WhatsApp connection (Twilio / Meta API) abhi <strong>Coming Soon</strong> hai. Manual
                      WhatsApp approval abhi active hai: content item kholkar <strong>Open WhatsApp</strong> ya{' '}
                      <strong>Copy message</strong> se apne WhatsApp Business App se approval message bhejein, phir
                      website par Approve / Reject karein. Approval ke bina koi post publish ya customer message send
                      nahi hota; approved scheduled posts due time par auto-publish hote hain.
                    </p>
                    {whatsappStatus ? (
                      <p className="text-sm text-slate-700 mt-2">
                        {whatsappStatus.message}
                        {whatsappStatus.ownerWhatsAppNumber && (
                          <>
                            {' '}
                            Owner number:{' '}
                            <span className="font-medium">{whatsappStatus.ownerWhatsAppNumber}</span>
                          </>
                        )}
                      </p>
                    ) : (
                      <p className="text-sm text-slate-500 mt-2">WhatsApp status endpoint did not respond.</p>
                    )}
                    {whatsappStatus?.error && (
                      <p className="text-xs text-red-700 mt-1">{whatsappStatus.error}</p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {waManual ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Manual mode active
                      </span>
                    ) : COMING_SOON.whatsappAutoConnection ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                        <AlertTriangle className="w-3.5 h-3.5" /> Auto connection Coming Soon
                      </span>
                    ) : waLive ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Live delivery
                      </span>
                    ) : whatsappStatus?.mock ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                        <AlertTriangle className="w-3.5 h-3.5" /> MOCK mode
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                        <AlertTriangle className="w-3.5 h-3.5" /> Not configured
                      </span>
                    )}
                    {isOwner ? (
                      <button
                        type="button"
                        onClick={() => openSetupCard('whatsapp-delivery-card')}
                        className="px-3 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5"
                      >
                        <KeyRound className="w-4 h-4" /> Open WhatsApp Setup (Manual Mode)
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500">
                        Owner Social → Setup &amp; Keys me WhatsApp mode manage karta hai.
                      </span>
                    )}
                    <Link href="/help#whatsapp" className="text-xs text-blue-600 hover:underline">
                      WhatsApp troubleshooting (Help) →
                    </Link>
                  </div>
                </div>
              </div>
            </section>

            {/* Connected Accounts */}
            <section className="mb-2">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Your Connected Accounts</h2>
                <span className="text-xs text-slate-500">{accounts.length} active</span>
              </div>
              {accounts.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
                  <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-4">
                    <Globe className="w-8 h-8 text-slate-400" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-2">No accounts connected yet</h3>
                  <p className="text-slate-600 max-w-lg mx-auto">
                    {CONNECT_ORDER.some((p) => (p === 'google_ads' ? adsConnected : configured[p]))
                      ? 'Use the Connect buttons above to link your own Facebook Page, Instagram or YouTube account. LinkedIn connection Coming Soon hai.'
                      : 'Abhi koi platform configured nahi hai. Owner Social → Setup & Keys me Meta App aur Google OAuth credentials save karega — Connect buttons turant active ho jate hain. LinkedIn aur WhatsApp auto connection Coming Soon hain. Step-by-step screenshots ke liye Help tab kholein.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {accounts.map((acc) => {
                    const info = PLATFORM_LABELS[acc.platform as ConnectPlatform] || PLATFORM_LABELS.facebook;
                    const Icon = info.icon;
                    const check = autoChecks[acc.id];
                    return (
                      <div key={acc.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 overflow-hidden ${info.color}`}>
                              {acc.profilePictureUrl ? (
                                <img src={acc.profilePictureUrl} alt={acc.accountName} loading="lazy" decoding="async" className="w-11 h-11 object-cover" />
                              ) : (
                                <Icon className="w-5 h-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 truncate">{acc.accountName || 'Unknown Account'}</p>
                              <p className="text-xs text-slate-500 capitalize">{info.label}</p>
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border shrink-0 ${
                              acc.isVerified
                                ? 'bg-green-50 text-green-700 border-green-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {acc.isVerified ? <ShieldCheck className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                            {acc.isVerified ? 'Verified' : 'Unverified'}
                          </span>
                        </div>

                        {check && (
                          <div
                            className={`mt-3 rounded-md border px-3 py-2 text-xs flex items-start gap-2 ${
                              check.status === 'ok'
                                ? 'bg-green-50 border-green-200 text-green-800'
                                : check.status === 'error'
                                  ? 'bg-red-50 border-red-200 text-red-700'
                                  : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                          >
                            {check.status === 'checking' ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 mt-0.5" />
                            ) : check.status === 'ok' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            )}
                            <span>{check.message}</span>
                          </div>
                        )}

                        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                          <div>
                            <dt className="text-slate-500">Account ID</dt>
                            <dd className="font-mono text-slate-700 truncate">{acc.accountId || '—'}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Page ID</dt>
                            <dd className="font-mono text-slate-700 truncate">{acc.pageId || '—'}</dd>
                          </div>
                          {acc.pageCategory && (
                            <div>
                              <dt className="text-slate-500">Category</dt>
                              <dd className="text-slate-700 truncate">{acc.pageCategory}</dd>
                            </div>
                          )}
                          <div>
                            <dt className="text-slate-500">Last sync</dt>
                            <dd className="text-slate-700">
                              {acc.lastSyncAt ? new Date(acc.lastSyncAt).toLocaleString('en-IN') : 'Never'}
                            </dd>
                          </div>
                          {acc.instagramAccountUsername && (
                            <div className="col-span-2">
                              <dt className="text-slate-500">Linked Instagram</dt>
                              <dd className="text-slate-700">@{acc.instagramAccountUsername}</dd>
                            </div>
                          )}
                        </dl>

                        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleTestConnection(acc.id)}
                            disabled={busyId === acc.id}
                            className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-md transition flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${busyId === acc.id ? 'animate-spin' : ''}`} />
                            Test connection
                          </button>
                          {configured[acc.platform] &&
                            !(acc.platform === 'linkedin' && COMING_SOON.linkedinConnection) && (
                              <button
                                type="button"
                                onClick={() => handleConnect(acc.platform as SocialPlatform)}
                                disabled={busyPlatform === acc.platform}
                                className="px-3 py-1.5 text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-md transition disabled:opacity-50"
                              >
                                Reconnect
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => handleDisconnect(acc)}
                            disabled={busyId === acc.id}
                            className="px-3 py-1.5 text-xs font-medium bg-red-50 text-red-700 hover:bg-red-100 rounded-md transition flex items-center gap-1.5 disabled:opacity-50 ml-auto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Disconnect
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'publish' && (
          <>
            {/* Publish Form */}
            <section className="mb-8">
              <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-1 flex items-center gap-2">
                  <Send className="w-5 h-5 text-slate-600" /> Publish Approved Content
                </h2>
                <p className="text-sm text-slate-500 mb-6">
                  Only content approved by the owner can be published. You can publish only to your own connected accounts.
                </p>
                <form onSubmit={handlePublish} className="space-y-5">
                  <div>
                    <label htmlFor="publish-content" className="block text-sm font-medium text-slate-700 mb-2">
                      Approved Content *
                    </label>
                    <select
                      id="publish-content"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                      value={publishContentId}
                      onChange={(e) => setPublishContentId(e.target.value)}
                    >
                      <option value="">Select approved content...</option>
                      {approvedContent.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({String(c.format || '').replace(/_/g, ' ')})
                          {c.scheduledFor ? ` · scheduled ${new Date(c.scheduledFor).toLocaleString('en-IN')}` : ''}
                        </option>
                      ))}
                    </select>
                    {approvedContent.length === 0 && (
                      <p className="text-xs text-amber-700 mt-1">
                        No approved content yet. Compose a post, send it for WhatsApp approval and get owner approval first.{' '}
                        <Link href="/content/items" className="underline font-medium">
                          Open Content Library
                        </Link>
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="publish-platform" className="block text-sm font-medium text-slate-700 mb-2">
                        Platform *
                      </label>
                      <select
                        id="publish-platform"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                        value={publishPlatform}
                        onChange={(e) => setPublishPlatform(e.target.value as SocialPlatform)}
                      >
                        {PLATFORM_ORDER.map((key) => (
                          <option
                            key={key}
                            value={key}
                            disabled={key === 'linkedin' && COMING_SOON.linkedinConnection}
                          >
                            {PLATFORM_LABELS[key].label}
                            {key === 'linkedin' && COMING_SOON.linkedinConnection ? ' (Coming Soon)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="publish-account" className="block text-sm font-medium text-slate-700 mb-2">
                        Your Social Account *
                      </label>
                      <select
                        id="publish-account"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                        value={publishAccountId}
                        onChange={(e) => setPublishAccountId(e.target.value)}
                        disabled={eligibleAccounts.length === 0}
                      >
                        <option value="">Select {publishPlatform} account...</option>
                        {eligibleAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.accountName} ({a.accountId})
                          </option>
                        ))}
                      </select>
                      {eligibleAccounts.length === 0 && (
                        <p className="text-xs text-amber-700 mt-1">
                          You have no connected active {publishPlatform} account.{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setTab('connect');
                              scrollToId('connect-platforms');
                            }}
                            className="underline font-medium"
                          >
                            Connect one
                          </button>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900 space-y-1">
                    <p className="font-semibold text-sm">Publishing safety gate</p>
                    <p>
                      Publishing here happens immediately and only works when the content is APPROVED with a valid,
                      unexpired owner approval matching the exact message, URL, media and platforms approved on WhatsApp.
                    </p>
                    <p>
                      For scheduled/daily posting, open the content item, set <strong>Scheduled for</strong> and send it for
                      WhatsApp approval. Approved scheduled posts are auto-published at their due time; rejected, expired or
                      edited content is never auto-published.
                    </p>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={publishLoading || !publishContentId || !publishAccountId}
                      className="w-full py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center justify-center gap-2"
                    >
                      {publishLoading ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" /> Publishing...
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" /> Publish Now (Approved Content)
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </section>

            {/* Published Content */}
            <section id="history" className="scroll-mt-24">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Publishing History</h2>
                <span className="text-xs text-slate-500">{published.length} records</span>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-4 py-3 font-medium text-slate-500">Content</th>
                        <th className="px-4 py-3 font-medium text-slate-500">Platform</th>
                        <th className="px-4 py-3 font-medium text-slate-500">Status</th>
                        <th className="px-4 py-3 font-medium text-slate-500">Post</th>
                        <th className="px-4 py-3 font-medium text-slate-500">Published At</th>
                        <th className="px-4 py-3 font-medium text-slate-500 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {published.map((p) => {
                        const info = PLATFORM_LABELS[p.platform as ConnectPlatform] || PLATFORM_LABELS.facebook;
                        return (
                          <tr key={p.id} className="hover:bg-slate-50 transition">
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900 max-w-[240px] truncate">
                                {p.contentItem?.title || 'Content'}
                              </div>
                              {p.errorMessage && <div className="text-xs text-red-600 mt-0.5 max-w-[280px]">{p.errorMessage}</div>}
                            </td>
                            <td className="px-4 py-3 text-slate-600">{info.label}</td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-1 rounded-full text-xs font-medium border ${STATUS_STYLES[p.status] || STATUS_STYLES.CANCELLED}`}>
                                {p.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-600 font-mono text-xs">
                              {p.externalPostId || '—'}
                              {p.externalUrl && (
                                <a
                                  href={p.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="ml-2 text-blue-600 hover:text-blue-800 inline-flex items-center gap-0.5"
                                  title="Open post"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </td>
                            <td className="px-4 py-3 text-slate-600 text-xs">
                              {p.publishedAt ? new Date(p.publishedAt).toLocaleString('en-IN') : '—'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {p.status === 'FAILED' && (
                                <button
                                  type="button"
                                  onClick={() => handleRetry(p.id)}
                                  disabled={busyId === p.id}
                                  className="px-2.5 py-1 text-xs font-medium bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-md transition disabled:opacity-50"
                                >
                                  Retry
                                </button>
                              )}
                              {p.status === 'SCHEDULED' && (
                                <button
                                  type="button"
                                  onClick={() => handleCancel(p.id)}
                                  disabled={busyId === p.id}
                                  className="px-2.5 py-1 text-xs font-medium bg-red-50 text-red-700 hover:bg-red-100 rounded-md transition disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              )}
                              {p.status !== 'FAILED' && p.status !== 'SCHEDULED' && (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {published.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                            No publishing history yet. Approve content and publish it to one of your connected accounts.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </>
        )}

        {tab === 'setup' && isOwner && (
          <section id="setup-keys" className="space-y-6 scroll-mt-24">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-2">
              <Lock className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Owner-only Setup &amp; Keys</p>
                <p className="mt-0.5">
                  Secrets encrypted save hote hain aur API kabhi wapas nahi dikhata. Yahan save karte hi Connect buttons
                  active ho jate hain. Har step ke screenshots aur exact redirect URI copy karne ka tarika{' '}
                  <Link href="/help" className="underline font-medium">
                    Help tab
                  </Link>{' '}
                  me hai.
                </p>
              </div>
            </div>

            {integrations ? (
              <>
                <MetaSetupCard meta={integrations.meta} onUpdated={handleMetaUpdated} />
                <GoogleSetupCard google={integrations.google} onUpdated={handleGoogleUpdated} />
                {COMING_SOON.linkedinConnection ? (
                  <ComingSoonCard
                    id="linkedin-oauth-card"
                    title="LinkedIn Connection (Setup & Keys)"
                    icon={LinkIcon}
                    description={
                      <>
                        <p>
                          LinkedIn connection abhi <strong>Coming Soon</strong> hai. Facebook, Instagram aur YouTube
                          publishing pe koi asar nahi hai.
                        </p>
                        <p className="text-xs text-slate-500">
                          Aapke saved LinkedIn Client ID / Client Secret encrypted aur safe hain — feature launch hone
                          par wahi use honge.
                        </p>
                      </>
                    }
                  />
                ) : (
                  <LinkedInSetupCard linkedin={integrations.linkedin} onUpdated={handleLinkedInUpdated} />
                )}
                <GoogleAdsSetupCard
                  googleAds={integrations.googleAds}
                  onUpdated={handleGoogleAdsUpdated}
                  returnTo="/social"
                />
                <WhatsAppSetupCard whatsapp={integrations.whatsapp} onUpdated={handleWhatsAppUpdated} />
              </>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-600">
                <p className="font-medium text-slate-900">Owner setup cards load nahi ho paye.</p>
                <p className="mt-1">{integrationsError || 'Integration status load nahi ho saka. Try again.'}</p>
                <button
                  type="button"
                  onClick={refreshAll}
                  disabled={refreshing}
                  className="mt-3 px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> Try again
                </button>
              </div>
            )}

            {COMING_SOON.aiGenerator ? (
              <ComingSoonCard
                id="gemini-connection-card"
                title="Google Gemini API (AI Generator)"
                icon={Sparkles}
                description={
                  <>
                    <p>
                      Gemini API aur AI Generator abhi <strong>Coming Soon</strong> hain. Tab tak Content Library se
                      content likhein ya ready content use karein.
                    </p>
                    <p className="text-xs text-slate-500">
                      Aapki saved Gemini API key encrypted aur safe hai — feature launch hone par wahi use hogi.
                    </p>
                  </>
                }
              />
            ) : (
              <GeminiConnectionCard />
            )}
          </section>
        )}
      </div>
    </div>
  );
}
