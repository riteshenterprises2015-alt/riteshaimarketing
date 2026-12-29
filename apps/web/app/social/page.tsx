'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Link as LinkIcon,
  ListChecks,
  Lock,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Zap,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { MetaIntegration } from '@/components/setup/types';

type SocialPlatform = 'facebook' | 'instagram';
type TabKey = 'connect' | 'setup';

/** Extra Meta permissions needed for Page feed reads and post insights. */
const META_INSIGHTS_REQUIRED = [
  {
    key: 'pages_read_user_content',
    label: 'Facebook Page feed & comments',
    desc: 'Lets the platform read your Page feed and comments for insights.',
  },
  {
    key: 'instagram_manage_insights',
    label: 'Instagram post insights',
    desc: 'Lets the platform read reach, views, saves and interactions for Instagram posts.',
  },
] as const;

/** Core Meta permissions the platform asks for when connecting. */
const META_REQUIRED_SCOPES = [
  { key: 'pages_show_list', label: 'See the Facebook Pages you manage' },
  { key: 'pages_read_engagement', label: 'Read Page info and engagement' },
  { key: 'pages_manage_posts', label: 'Publish posts to your Facebook Page' },
  { key: 'instagram_basic', label: 'Find the Instagram account linked to your Page' },
  { key: 'instagram_content_publish', label: 'Publish posts and reels to Instagram' },
  { key: 'business_management', label: 'Access Pages owned by a Meta Business Portfolio' },
] as const;

interface PermissionReport {
  status: 'complete' | 'incomplete';
  missing: string[];
  granted: string[];
  retried: boolean;
  advanced: boolean;
}

interface MetaHelpStep {
  n: number;
  title: string;
  where: string;
  detail: string;
  mock: 'basic' | 'redirect' | 'permissions' | 'connect';
}

const META_HELP_STEPS: MetaHelpStep[] = [
  {
    n: 1,
    title: 'Open the right Meta App',
    where: 'developers.facebook.com/apps → your app → App Settings → Basic',
    detail:
      'Confirm the App ID matches the one saved in Setup & Keys. If the app is in Development mode, add your Facebook account under App Roles → Roles (Admin/Tester), or switch the app to Live when you are ready.',
    mock: 'basic',
  },
  {
    n: 2,
    title: 'Allow both redirect URLs',
    where: 'Facebook Login → Settings → Client OAuth Settings',
    detail:
      'Paste the two callback URLs shown above into Valid OAuth Redirect URIs and save. A missing or different URL is the usual reason Meta shows "URL Blocked" or redirect_uri errors.',
    mock: 'redirect',
  },
  {
    n: 3,
    title: 'Enable every permission used',
    where: 'App Review → Permissions and Features',
    detail:
      'Enable the six connection permissions and both insights permissions: pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish, business_management, pages_read_user_content, instagram_manage_insights. If Meta rejects the dialog with "Invalid Scopes", the missing permission is not enabled here yet.',
    mock: 'permissions',
  },
  {
    n: 4,
    title: 'Approve every permission once',
    where: 'Social → Advanced Permissions → Meta approval screen',
    detail:
      'Tap Advanced Permissions. This page requests every permission and asks Meta to re-prompt any you skipped earlier. On Meta\'s approval screen keep every switch ON and tap Continue. When you return, the platform verifies what was granted and automatically retries once if something is still missing.',
    mock: 'connect',
  },
];

const META_ERROR_GUIDE: Array<{ error: string; fix: string }> = [
  {
    error: '"URL Blocked" / redirect_uri mismatch',
    fix: 'Add the exact callback URLs from step 2 under Facebook Login → Settings → Valid OAuth Redirect URIs. They must match the API domain, including https:// and no trailing slash.',
  },
  {
    error: '"Invalid Scopes" / permission rejected',
    fix: 'One of the requested permissions is not enabled for the app. Enable it in App Review → Permissions and Features (step 3), then run Advanced Permissions again.',
  },
  {
    error: '"App not active" / app unavailable',
    fix: 'The Meta App is in Development mode and your Facebook account is not added as a tester. Add the account under App Roles → Roles, or switch the app to Live.',
  },
  {
    error: 'Permissions left unticked / access denied',
    fix: 'Meta shows its own approval screen and only the person logging in can tick the switches. Tap Advanced Permissions, keep every permission ON, and continue. The callback automatically re-asks once if a permission is still missing.',
  },
  {
    error: 'No Facebook Page found',
    fix: 'Log in with the Facebook account that has full control of the Page. For Pages owned by a Business Portfolio, keep business_management granted and make sure the Page is assigned to the app in Business Settings.',
  },
  {
    error: 'Instagram account not connected',
    fix: 'Instagram must be a Business or Creator account linked to the Facebook Page. Link it in Meta Business Suite, then run Advanced Permissions from the Facebook flow — the linked Instagram account is connected in the same pass.',
  },
  {
    error: 'Login cancelled / session expired',
    fix: 'Close the Meta window and start again from Advanced Permissions. Authorization codes can only be used once, so refresh the Social page before retrying.',
  },
  {
    error: 'App ID or App Secret wrong',
    fix: 'Open Setup & Keys → Meta App Setup, re-save the App ID and App Secret from App Settings → Basic, then click "Check Meta setup".',
  },
];

function SetupCardSkeleton() {
  return (
    <div className="card animate-pulse p-6" aria-busy="true">
      <span className="sr-only">Loading setup card...</span>
      <div className="h-5 w-48 rounded bg-slate-200" />
      <div className="mt-3 h-3 w-72 max-w-full rounded bg-slate-100" />
      <div className="mt-4 h-24 w-full rounded-xl bg-slate-100" />
    </div>
  );
}

// Owner-only Meta setup card is a lazy chunk so the default Connect tab does
// not download setup form code up front.
const MetaSetupCard = dynamic(() => import('@/components/setup/MetaSetupCard'), {
  ssr: false,
  loading: () => <SetupCardSkeleton />,
});

const PLATFORMS: Array<{
  key: SocialPlatform;
  label: string;
  short: string;
  icon: any;
  tile: string;
  button: string;
  desc: string;
}> = [
  {
    key: 'facebook',
    label: 'Facebook Page',
    short: 'Facebook',
    icon: Smartphone,
    tile: 'border-blue-200 bg-blue-50 text-[#1877F2]',
    button: 'bg-[#1877F2] hover:bg-[#0f66d6]',
    desc: 'Connect your Facebook Page. Linked Instagram business accounts are discovered automatically.',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    short: 'Instagram',
    icon: ImageIcon,
    tile: 'border-pink-200 bg-gradient-to-br from-amber-50 via-pink-50 to-purple-50 text-pink-600',
    button: 'bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:brightness-110',
    desc: 'Instagram business accounts connect through Facebook Login. Publish reels, images and captions.',
  },
];

const PLATFORM_MAP = Object.fromEntries(PLATFORMS.map((p) => [p.key, p])) as Record<
  SocialPlatform,
  (typeof PLATFORMS)[number]
>;

const PLATFORM_ORDER: SocialPlatform[] = ['facebook', 'instagram'];

const SETUP_HASHES = ['setup-keys', 'meta-app-card'];

function platformLabel(platform: string): string {
  if (platform === 'facebook') return 'Facebook Page';
  if (platform === 'instagram') return 'Instagram';
  if (platform === 'youtube') return 'YouTube';
  if (platform === 'linkedin') return 'LinkedIn';
  if (platform === 'google_ads') return 'Google Ads';
  return platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : 'Other';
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

interface OwnerIntegrations {
  meta: MetaIntegration;
}

interface AutoCheck {
  status: 'checking' | 'ok' | 'error';
  message: string;
}

const isSupportedPlatform = (p: string): p is SocialPlatform => p === 'facebook' || p === 'instagram';

export default function SocialPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const [integrations, setIntegrations] = useState<OwnerIntegrations | null>(null);
  const [integrationsError, setIntegrationsError] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<TabKey>('connect');
  const [busyPlatform, setBusyPlatform] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [autoChecks, setAutoChecks] = useState<Record<string, AutoCheck>>({});
  const [autoCheckedAt, setAutoCheckedAt] = useState<string | null>(null);
  const [permissionReport, setPermissionReport] = useState<PermissionReport | null>(null);
  const [showHelp, setShowHelp] = useState(false);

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
      // Setup cards are lazy-loaded; wait for the target card to mount.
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
    const tabQueryEarly = (params.get('tab') || '').toLowerCase();

    // Publish & History moved to Schedule — keep old links/bookmarks working.
    if (tabQueryEarly === 'publish' || hash === 'publish' || hash === 'history') {
      window.location.replace(hash === 'history' ? '/schedule?tab=history' : '/schedule?tab=publish');
      return;
    }

    // Permission outcome passed back by the Meta callback (advanced flow).
    const permissions = (params.get('permissions') || '').toLowerCase();
    const missingScopes = (params.get('missing_scopes') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const grantedScopes = (params.get('granted_scopes') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const permRetried = params.get('retried') === '1';
    const permAdvanced = params.get('advanced') === '1';
    if (permissions === 'complete' || permissions === 'incomplete' || missingScopes.length > 0) {
      setPermissionReport({
        status: permissions === 'complete' && missingScopes.length === 0 ? 'complete' : 'incomplete',
        missing: missingScopes,
        granted: grantedScopes,
        retried: permRetried,
        advanced: permAdvanced,
      });
      if (missingScopes.length > 0) setShowHelp(true);
    }

    if (connected) {
      const label = isSupportedPlatform(connected) ? PLATFORM_MAP[connected].label : platformLabel(connected);
      const ig = params.get('instagram');
      const igSuffix = connected === 'facebook' && ig === 'true' ? ' Linked Instagram account(s) were also connected.' : '';
      if (missingScopes.length > 0) {
        setNotice(
          `${label} connected, but Meta did not grant ${missingScopes.length} permission${
            missingScopes.length === 1 ? '' : 's'
          }.${igSuffix}`
        );
      } else {
        setNotice(
          `${label} connected successfully.` +
            igSuffix +
            (permRetried && permissions === 'complete' ? ' All requested permissions were granted on retry.' : '')
        );
      }
    }
    if (oauthError) {
      setShowHelp(true);
      const setupHints: Record<string, string> = {
        facebook:
          'Open Social → Setup & Keys → Meta App Setup, click "Check Meta setup", fix any red items, then use Advanced Permissions. The visual guide below shows each step.',
        instagram:
          'Open Social → Setup & Keys → Meta App Setup, click "Check Meta setup", fix any red items, then use Advanced Permissions. The visual guide below shows each step.',
      };
      const label = isSupportedPlatform(errorPlatform) ? PLATFORM_MAP[errorPlatform].label : platformLabel(errorPlatform);
      const hint = isSupportedPlatform(errorPlatform)
        ? setupHints[errorPlatform]
        : 'Connect Facebook or Instagram. Other platforms are currently listed on the Coming Soon tab.';
      const missingSuffix =
        missingScopes.length > 0 ? ` Missing permissions: ${missingScopes.join(', ')}.` : '';
      if (oauthError === 'oauth_access_denied' || oauthError === 'access_denied') {
        setError(
          `${label} login was cancelled or some permissions were left unticked. Use Advanced Permissions to ask Meta again for every permission, and keep all switches ON in Meta's approval screen.${missingSuffix}` +
            (errorDetail ? ` (${errorDetail})` : '')
        );
      } else if (oauthError === 'oauth_invalid_scope' || oauthError === 'invalid_scope') {
        setError(
          `${label} connection failed because Meta rejected a requested permission that is not enabled on your Meta App. Add it in Meta App Dashboard → App Review → Permissions and Features, then retry Advanced Permissions.${missingSuffix}` +
            (errorDetail ? ` (${errorDetail})` : '')
        );
      } else if (errorDetail) {
        setError(`${label} connection failed (${oauthError}): ${errorDetail}.${missingSuffix} ${hint}`);
      } else {
        setError(`${label} connection failed (${oauthError}).${missingSuffix} ${hint}`);
      }
    }
    // Clear the query string so refresh doesn't repeat the notice.
    if (connected || oauthError || permissions) {
      window.history.replaceState({}, '', cleanUrl);
    }

    let mounted = true;
    (async () => {
      try {
        const [meRes, accountsRes] = await Promise.all([
          api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as unknown as Me })),
          api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts'),
        ]);
        if (!mounted) return;
        const user = meRes?.user || null;
        const ownerFlag = String(user?.role || '').toUpperCase() === 'OWNER';
        setMe(user);
        setAccounts((accountsRes.accounts || []).filter((a) => isSupportedPlatform(a.platform)));
        setConfigured(accountsRes.configured || {});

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

        // Open the right tab and scroll target from URL query/hash.
        let initialTab: TabKey = 'connect';
        let scrollTarget = '';
        if (tabQueryEarly === 'setup' && ownerFlag) {
          initialTab = 'setup';
          scrollTarget = SETUP_HASHES.includes(hash) ? hash : 'setup-keys';
        } else if (hash) {
          if (SETUP_HASHES.includes(hash)) {
            if (ownerFlag) {
              initialTab = 'setup';
              scrollTarget = hash;
            } else {
              scrollTarget = 'connect-platforms';
            }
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

  // React to in-page hash changes (e.g. clicking a #hash link while on /social).
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.replace('#', '');
      if (!hash) return;
      if (SETUP_HASHES.includes(hash) && isOwner) {
        setTab('setup');
        scrollToId(hash, 140);
      } else if (hash === 'setup-keys') {
        setTab('connect');
        scrollToId('connect-platforms', 140);
      } else {
        scrollToId(hash, 140);
      }
    };
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [isOwner, scrollToId]);

  // Auto-run a safe, read-only live connection check once per connected account
  // after login/page load, so the account list reflects real provider status.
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
        [acc.id]: { status: 'checking', message: 'Running live connection check…' },
      }));
      api
        .post<any>(`/api/social/accounts/${acc.id}/test`)
        .then((res) => {
          setAutoChecks((prev) => ({
            ...prev,
            [acc.id]: res.success
              ? {
                  status: 'ok',
                  message: res.accountInfo?.name ? `Live check OK — ${res.accountInfo.name}` : 'Live check OK',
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

  const refreshAll = async () => {
    setRefreshing(true);
    setError('');
    try {
      const [meRes, accountsRes] = await Promise.all([
        api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as unknown as Me })),
        api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts'),
      ]);
      const user = meRes?.user || null;
      const ownerFlag = String(user?.role || '').toUpperCase() === 'OWNER';
      setMe(user);
      setAccounts((accountsRes.accounts || []).filter((a) => isSupportedPlatform(a.platform)));
      setConfigured(accountsRes.configured || {});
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
      setAutoCheckedAt(null);
      setNotice('Status refreshed.');
    } catch (err: any) {
      setError(err.message || 'Failed to refresh status');
    } finally {
      setRefreshing(false);
    }
  };

  const handleConnect = async (
    platform: SocialPlatform,
    options?: { includeInsights?: boolean; advanced?: boolean }
  ) => {
    setError('');
    setNotice('');
    setPermissionReport(null);
    const mode = options?.advanced ? 'advanced' : options?.includeInsights ? 'insights' : 'standard';
    const busyKey = mode === 'standard' ? platform : `${platform}:${mode}`;
    setBusyPlatform(busyKey);
    try {
      const qs = mode === 'advanced' ? '?advanced=1' : mode === 'insights' ? '?insights=1' : '';
      const res = await api.get<{ authUrl: string }>(`/api/social/oauth/${platform}${qs}`);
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

  const handleTestConnection = async (id: string) => {
    setError('');
    setNotice('');
    setBusyId(id);
    setAutoChecks((prev) => ({
      ...prev,
      [id]: { status: 'checking', message: 'Running live connection check…' },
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
      setAccounts((updated.accounts || []).filter((a) => isSupportedPlatform(a.platform)));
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
    if (!window.confirm(`Disconnect ${acc.accountName} (${platformLabel(acc.platform)})? Publishing history is kept.`)) return;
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

  const handleMetaUpdated = (m: MetaIntegration) => {
    setIntegrations((prev) => (prev ? { ...prev, meta: m } : prev));
    setConfigured((prev) => ({
      ...prev,
      facebook: Boolean(m.platforms?.facebook ?? m.configured),
      instagram: Boolean(m.platforms?.instagram ?? m.configured),
    }));
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-brand-100 border-t-brand-600" />
          <p className="text-sm font-medium text-slate-500">Loading social accounts…</p>
        </div>
      </div>
    );
  }

  const metaConfigured = Boolean(
    integrations?.meta?.configured ?? (configured.facebook || configured.instagram)
  );
  const anyConfigured = Boolean(configured.facebook || configured.instagram);
  const instagramLinked = accounts.some((a) => a.platform === 'facebook' && a.instagramAccountUsername);

  // Meta scopes actually recorded on the connected Facebook/Instagram accounts.
  const activeMetaAccounts = accounts.filter((a) => a.isActive);
  const grantedScopeSet = new Set<string>();
  let anyScopesRecorded = false;
  for (const acc of activeMetaAccounts) {
    if (Array.isArray(acc.accessTokenScopes) && acc.accessTokenScopes.length > 0) {
      anyScopesRecorded = true;
      for (const s of acc.accessTokenScopes) grantedScopeSet.add(String(s));
    }
  }
  const missingInsightsScopes = META_INSIGHTS_REQUIRED.filter((s) => !grantedScopeSet.has(s.key));
  const insightsAllGranted = anyScopesRecorded && missingInsightsScopes.length === 0;
  const missingRequiredScopes = META_REQUIRED_SCOPES.filter((s) => !grantedScopeSet.has(s.key));
  const requiredAllGranted = anyScopesRecorded && missingRequiredScopes.length === 0;
  const insightsBusy =
    busyPlatform === 'facebook:insights' || busyPlatform === 'facebook:advanced' || busyPlatform === 'instagram:advanced';
  const advancedBusy = busyPlatform === 'facebook:advanced' || busyPlatform === 'instagram:advanced';
  // Advanced Permissions starts from Facebook so the linked Instagram account
  // is discovered in the same pass; fall back to Instagram if required.
  const advancedPlatform: SocialPlatform = configured.facebook || !configured.instagram ? 'facebook' : 'instagram';
  const metaRedirectUris = integrations?.meta?.redirectUris;

  return (
    <div className="app-page">
      <div className="container-app">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-brand sm:flex">
              <Share2 className="h-5 w-5" />
            </div>
            <div>
              <span className="eyebrow">Publishing hub</span>
              <h1 className="page-title mt-0.5">Social</h1>
              <p className="page-subtitle max-w-2xl">
                Connect your Facebook Page and Instagram accounts here. Publishing scheduled or on-demand content and
                publishing history are now in{' '}
                <Link href="/schedule?tab=publish" className="font-semibold text-brand-700 hover:underline">
                  Schedule
                </Link>
                . Each user&apos;s accounts are private to them.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/help" className="btn-secondary btn-sm">
              <BookOpen className="h-4 w-4" /> Help
            </Link>
            <button
              type="button"
              onClick={refreshAll}
              disabled={refreshing}
              className="btn-secondary btn-sm"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm"
            role="tablist"
            aria-label="Social sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'connect'}
              onClick={() => setTab('connect')}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                tab === 'connect' ? 'bg-brand-gradient text-white shadow-brand' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LinkIcon className="h-4 w-4" /> Connect
            </button>
            {isOwner && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'setup'}
                onClick={() => setTab('setup')}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                  tab === 'setup' ? 'bg-brand-gradient text-white shadow-brand' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <KeyRound className="h-4 w-4" /> Setup &amp; Keys
                <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 text-[10px] font-bold text-amber-800">
                  OWNER
                </span>
              </button>
            )}
          </div>
          <Link
            href="/coming-soon"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-brand-700"
          >
            New features on the roadmap <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>

        {notice && (
          <div role="status" className="alert-success mb-4">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="alert-error mb-4" data-meta-error-alert>
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <span>{error}</span>
              {permissionReport && permissionReport.missing.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5" data-meta-missing-scopes>
                  {permissionReport.missing.map((scope) => (
                    <span
                      key={scope}
                      className="rounded-md border border-red-200 bg-white/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-red-800"
                    >
                      {scope}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowHelp(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-800 transition hover:bg-red-50"
                >
                  <HelpCircle className="h-3.5 w-3.5" /> Connection help &amp; visual guide
                </button>
                {metaConfigured && (
                  <button
                    type="button"
                    onClick={() => handleConnect(advancedPlatform, { advanced: true })}
                    disabled={advancedBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-800 disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5" /> Retry with Advanced Permissions
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {permissionReport && permissionReport.status === 'incomplete' && (
          <div
            role="status"
            data-meta-permission-report="incomplete"
            className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  Meta did not grant {permissionReport.missing.length || 'all'} requested permission
                  {permissionReport.missing.length === 1 ? '' : 's'}.
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-amber-900">
                  {permissionReport.retried
                    ? 'The automatic re-request already ran once. Check the visual guide below, then use Advanced Permissions again.'
                    : 'Check the visual guide below, then use Advanced Permissions to re-ask Meta for every permission.'}
                </p>
                {permissionReport.missing.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5" data-meta-missing-scopes>
                    <span className="text-xs font-semibold">Still missing:</span>
                    {permissionReport.missing.map((scope) => (
                      <span
                        key={scope}
                        className="rounded-md border border-amber-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900"
                      >
                        {scope}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {metaConfigured && (
                    <button
                      type="button"
                      onClick={() => handleConnect(advancedPlatform, { advanced: true })}
                      disabled={advancedBusy}
                      data-meta-advanced-retry
                      className="btn-primary btn-sm"
                    >
                      {advancedBusy ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Zap className="h-4 w-4" />
                      )}
                      {advancedBusy ? 'Opening Meta...' : 'Advanced Permissions'}
                    </button>
                  )}
                  <button type="button" onClick={() => setShowHelp(true)} className="btn-secondary btn-sm">
                    <HelpCircle className="h-4 w-4" /> Show visual guide
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {permissionReport && permissionReport.status === 'complete' && permissionReport.retried && (
          <div
            role="status"
            data-meta-permission-report="complete"
            className="mb-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Automatic permission retry succeeded — Meta granted every requested permission for this connection.
            </span>
          </div>
        )}

        {/* ---------------- Connect tab ---------------- */}
        {tab === 'connect' && (
          <>
            {isOwner && !metaConfigured && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-900">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Meta App setup is still pending</p>
                    <p className="mt-0.5 text-xs text-amber-800">
                      Facebook and Instagram both connect through the same Meta App. The Connect buttons become active
                      as soon as you save the App ID &amp; App Secret.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTab('setup');
                    scrollToId('meta-app-card');
                  }}
                  className="btn-dark btn-sm"
                >
                  <KeyRound className="h-3.5 w-3.5" /> Open Setup &amp; Keys
                </button>
              </div>
            )}

            <section id="connect-platforms" className="mb-9 scroll-mt-24">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="section-title">Connect a Platform</h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    Facebook Page and Instagram both connect through Meta App.
                  </p>
                </div>
                <p className="text-xs text-slate-500">
                  Only the owner can save setup keys
                  {isOwner ? (
                    <>
                      {' · '}
                      <button
                        type="button"
                        onClick={() => setTab('setup')}
                        className="font-semibold text-brand-600 hover:underline"
                      >
                        Open Setup &amp; Keys
                      </button>
                    </>
                  ) : (
                    <>
                      {' · '}
                      <Link href="/help" className="font-semibold text-brand-600 hover:underline">
                        View Help
                      </Link>
                    </>
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {PLATFORMS.map((p) => {
                  const Icon = p.icon;
                  const platformAccounts = accounts.filter((a) => a.platform === p.key && a.isActive);
                  const isConfigured = !!configured[p.key];
                  return (
                    <div key={p.key} id={p.key} className="card card-pad flex scroll-mt-24 flex-col">
                      <div className="mb-4 flex items-start justify-between gap-3">
                        <div className={`flex h-12 w-12 items-center justify-center rounded-2xl border ${p.tile}`}>
                          <Icon className="h-6 w-6" />
                        </div>
                        {platformAccounts.length > 0 ? (
                          <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> Connected
                          </span>
                        ) : isConfigured ? (
                          <span className="badge border-slate-200 bg-slate-50 text-slate-600">Not connected</span>
                        ) : (
                          <span className="badge border-amber-200 bg-amber-50 text-amber-800">Not configured</span>
                        )}
                      </div>
                      <h3 className="font-display text-lg font-bold text-slate-900">{p.label}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{p.desc}</p>
                      {p.key === 'instagram' && instagramLinked && platformAccounts.length === 0 && (
                        <p className="mt-3 text-xs text-emerald-700">
                          The linked Instagram account is already connected through your Facebook Page.
                        </p>
                      )}

                      <div className="mt-auto space-y-2 pt-5">
                        {isConfigured ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleConnect(p.key)}
                              disabled={busyPlatform === p.key}
                              className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition disabled:opacity-50 ${p.button}`}
                            >
                              {busyPlatform === p.key ? (
                                <RefreshCw className="h-4 w-4 animate-spin" />
                              ) : (
                                <LinkIcon className="h-4 w-4" />
                              )}
                              {busyPlatform === p.key
                                ? 'Opening...'
                                : platformAccounts.length > 0
                                  ? `Reconnect ${p.short}`
                                  : `Connect ${p.short}`}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConnect(p.key, { advanced: true })}
                              disabled={busyPlatform === `${p.key}:advanced`}
                              data-meta-advanced-platform={p.key}
                              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-800 transition hover:bg-brand-100 disabled:opacity-50"
                            >
                              {busyPlatform === `${p.key}:advanced` ? (
                                <RefreshCw className="h-4 w-4 animate-spin" />
                              ) : (
                                <Zap className="h-4 w-4" />
                              )}
                              {busyPlatform === `${p.key}:advanced` ? 'Opening Meta...' : 'Advanced Permissions'}
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => openSetupCard('meta-app-card')}
                                className="inline-flex w-full items-center justify-center gap-1 text-xs font-medium text-slate-500 transition hover:text-slate-900"
                              >
                                <KeyRound className="h-3.5 w-3.5" /> Setup &amp; Keys
                              </button>
                            )}
                          </>
                        ) : isOwner ? (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
                            Meta App ID &amp; App Secret are not saved yet. The same setup is used for both platforms.
                            <button
                              type="button"
                              onClick={() => openSetupCard('meta-app-card')}
                              className="mt-1.5 block font-semibold underline"
                            >
                              Open Meta App setup
                            </button>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
                            The owner has not saved the platform keys yet. The Connect button becomes active as soon
                            as the owner saves them.{' '}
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

            {/* Meta permissions, insights & advanced one-click reconnect */}
            <section className="mb-9" data-meta-insights-card>
              <div className="card card-pad">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50 to-violet-50 text-brand-600">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="section-title">Meta Permissions &amp; Insights</h2>
                      <p className="mt-0.5 max-w-2xl text-sm text-slate-600">
                        Check which Meta permissions your connection has. Reading your Facebook Page feed and
                        Instagram post insights needs two extra optional permissions, requested with the reconnect
                        buttons below.
                      </p>
                    </div>
                  </div>
                  {anyScopesRecorded ? (
                    <span
                      data-meta-insights-status={insightsAllGranted ? 'granted' : 'missing'}
                      className={`badge ${
                        insightsAllGranted
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {insightsAllGranted ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" /> All permissions granted
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-3 w-3" /> {missingInsightsScopes.length} permission
                          {missingInsightsScopes.length === 1 ? '' : 's'} missing
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="badge border-slate-200 bg-slate-50 text-slate-600">Not recorded yet</span>
                  )}
                </div>

                {/* Required connecting permissions */}
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5" data-meta-required-card>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                      <ListChecks className="h-3.5 w-3.5" /> Required connection permissions
                    </p>
                    {anyScopesRecorded && (
                      <span
                        data-meta-required-status={requiredAllGranted ? 'granted' : 'missing'}
                        className={`badge ${
                          requiredAllGranted
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {requiredAllGranted ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" /> All {META_REQUIRED_SCOPES.length} granted
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="h-3 w-3" /> {missingRequiredScopes.length} missing
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                    {META_REQUIRED_SCOPES.map((scope) => {
                      const granted = grantedScopeSet.has(scope.key);
                      return (
                        <div
                          key={scope.key}
                          data-meta-required-scope={scope.key}
                          data-meta-required-granted={granted ? 'true' : 'false'}
                          className="flex items-start gap-2 text-xs"
                        >
                          {granted ? (
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          ) : (
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          )}
                          <span className="min-w-0">
                            <span className="font-medium text-slate-800">{scope.label}</span>{' '}
                            <span className="font-mono text-[10px] text-slate-400">{scope.key}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {!anyScopesRecorded && (
                    <p className="mt-2 text-[11px] text-slate-500">
                      {activeMetaAccounts.length > 0
                        ? 'Granted permissions were not recorded for the existing connection. Run Advanced Permissions once to check and record them.'
                        : 'Connect Facebook or Instagram to see which permissions Meta granted.'}
                    </p>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {META_INSIGHTS_REQUIRED.map((scope) => {
                    const granted = grantedScopeSet.has(scope.key);
                    return (
                      <div
                        key={scope.key}
                        data-meta-scope={scope.key}
                        data-meta-scope-granted={granted ? 'true' : 'false'}
                        className={`rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${
                          granted
                            ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                            : 'border-amber-200 bg-amber-50/60 text-amber-900'
                        }`}
                      >
                        <p className="flex items-center gap-1.5 text-sm font-bold">
                          {granted ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                          ) : (
                            <AlertCircle className="h-4 w-4 shrink-0" />
                          )}
                          {scope.label}
                        </p>
                        <p className="mt-1">{scope.desc}</p>
                        <p className="mt-1.5 font-mono text-[11px] opacity-80">{scope.key}</p>
                      </div>
                    );
                  })}
                </div>

                {!anyScopesRecorded && activeMetaAccounts.length > 0 && (
                  <p className="mt-3 text-xs text-slate-500">
                    The permissions granted to your existing connection were not recorded. Reconnect once to check
                    and record them.
                  </p>
                )}

                <div className="mt-4 rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50/70 via-white to-amber-50/60 p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 max-w-2xl">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        <Zap className="h-4 w-4 text-brand-600" /> Advanced Permissions
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        One click requests every required permission plus the two insights permissions, and asks Meta
                        to re-prompt any permission you skipped before. The callback connects your Facebook Page and
                        linked Instagram account together, checks what Meta actually granted, and automatically
                        re-asks once if any permission is still missing. In Meta&apos;s own approval screen, keep every
                        permission switch ON and tap Continue.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {metaConfigured ? (
                        <button
                          type="button"
                          onClick={() => handleConnect(advancedPlatform, { advanced: true })}
                          disabled={advancedBusy || insightsBusy}
                          data-meta-advanced-btn
                          className="btn-primary btn-sm"
                        >
                          {advancedBusy ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <Zap className="h-4 w-4" />
                          )}
                          {advancedBusy ? 'Opening Meta...' : 'Advanced Permissions'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openSetupCard('meta-app-card')}
                          className="btn-dark btn-sm"
                        >
                          <KeyRound className="h-4 w-4" /> Save Meta keys first
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowHelp(true)}
                        data-meta-help-open
                        className="btn-secondary btn-sm"
                      >
                        <HelpCircle className="h-4 w-4" /> Visual guide
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-brand-100 pt-3">
                    {metaConfigured ? (
                      <button
                        type="button"
                        onClick={() => handleConnect('facebook', { includeInsights: true })}
                        disabled={insightsBusy}
                        data-meta-insights-reconnect
                        className="btn-secondary btn-sm"
                      >
                        {insightsBusy ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : (
                          <LinkIcon className="h-4 w-4" />
                        )}
                        {insightsBusy ? 'Opening Facebook...' : 'Reconnect with insights permissions'}
                      </button>
                    ) : (
                      <p className="text-xs text-amber-800">
                        Save the Meta App ID &amp; App Secret first (Setup &amp; Keys), then reconnect with insights
                        permissions.
                      </p>
                    )}
                    <p className="max-w-2xl text-xs text-slate-500">
                      In the Meta App dashboard, enable <span className="font-mono">pages_read_user_content</span> and{' '}
                      <span className="font-mono">instagram_manage_insights</span> on your app first. If Meta rejects
                      the request, the connect flow reports the exact error here. Without these permissions,
                      Facebook feed and Instagram insights requests fail with Graph error{' '}
                      <span className="font-mono">(#10)</span>, and unsupported Facebook insight metrics return{' '}
                      <span className="font-mono">(#100)</span>.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Visual connection help */}
            <section id="meta-connection-help" className="mb-9 scroll-mt-24" data-meta-help-panel>
              <div className="card card-pad">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
                      <HelpCircle className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="section-title">Meta Connection Help &amp; Visual Guide</h2>
                      <p className="mt-0.5 max-w-2xl text-sm text-slate-600">
                        Common Facebook and Instagram connection errors, with a screenshot-style walkthrough of the
                        Meta App Dashboard steps an owner needs to check.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowHelp((v) => !v)}
                    data-meta-help-toggle
                    aria-expanded={showHelp}
                    aria-controls="meta-help-content"
                    className="btn-secondary btn-sm"
                  >
                    {showHelp ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    {showHelp ? 'Hide guide' : 'Show guide'}
                  </button>
                </div>

                {showHelp && (
                  <div id="meta-help-content" className="mt-5 space-y-5" data-meta-help-content>
                    <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>
                        The panels below are simplified <strong>illustrations</strong> of Meta&apos;s screens to show
                        where each setting lives — they are not actual Meta screenshots. Meta occasionally renames or
                        moves menu items; if a label differs, search for the same setting name in the Meta App
                        Dashboard.
                      </span>
                    </div>

                    {/* Redirect URLs */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5" data-meta-redirect-guide>
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                        <LinkIcon className="h-3.5 w-3.5" /> OAuth redirect URLs to allow in Meta
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Meta App Dashboard → Facebook Login → Settings → Client OAuth Settings → Valid OAuth Redirect
                        URIs. Add both URLs exactly (no trailing slash):
                      </p>
                      <div className="mt-2 space-y-1.5">
                        {(metaRedirectUris
                          ? [metaRedirectUris.facebook, metaRedirectUris.instagram]
                          : [
                              'https://<your-api-domain>/api/social/oauth/facebook/callback',
                              'https://<your-api-domain>/api/social/oauth/instagram/callback',
                            ]
                        ).map((uri, i) => (
                          <code
                            key={`${uri}-${i}`}
                            data-meta-redirect-uri
                            className="block break-all rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] text-slate-700"
                          >
                            {uri}
                          </code>
                        ))}
                      </div>
                    </div>

                    {/* Illustrated steps */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      {META_HELP_STEPS.map((step) => (
                        <div
                          key={step.n}
                          data-meta-help-step={step.n}
                          className="rounded-xl border border-slate-200 bg-white p-3.5"
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white shadow-brand">
                              {step.n}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                              <p className="mt-0.5 text-[11px] font-medium text-brand-700">{step.where}</p>
                            </div>
                          </div>
                          <MetaStepMock kind={step.mock} redirectUris={metaRedirectUris} />
                          <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{step.detail}</p>
                        </div>
                      ))}
                    </div>

                    {/* Error decoder */}
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                        <AlertTriangle className="h-3.5 w-3.5" /> Common connection errors and fixes
                      </p>
                      <div className="mt-2.5 divide-y divide-slate-100">
                        {META_ERROR_GUIDE.map((item) => (
                          <div
                            key={item.error}
                            data-meta-error-guide={item.error}
                            className="grid grid-cols-1 gap-1 py-2.5 text-xs sm:grid-cols-[200px_1fr] sm:gap-4"
                          >
                            <p className="font-semibold text-slate-800">{item.error}</p>
                            <p className="leading-relaxed text-slate-600">{item.fix}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-100 bg-brand-50/60 px-3.5 py-3">
                      <p className="text-xs leading-relaxed text-slate-700">
                        After fixing the item in Meta&apos;s dashboard, run the one-click permission flow again.
                      </p>
                      {metaConfigured ? (
                        <button
                          type="button"
                          onClick={() => handleConnect(advancedPlatform, { advanced: true })}
                          disabled={advancedBusy}
                          data-meta-help-advanced
                          className="btn-primary btn-sm"
                        >
                          {advancedBusy ? (
                            <RefreshCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <Zap className="h-4 w-4" />
                          )}
                          {advancedBusy ? 'Opening Meta...' : 'Advanced Permissions'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openSetupCard('meta-app-card')}
                          className="btn-dark btn-sm"
                        >
                          <KeyRound className="h-4 w-4" /> Open Setup &amp; Keys
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Connected accounts */}
            <section className="mb-2">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="section-title">Your Connected Accounts</h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {autoCheckedAt
                      ? `Live connection check: ${autoCheckedAt}`
                      : 'Connected accounts are checked automatically with a read-only live check.'}
                  </p>
                </div>
                <span className="badge border-slate-200 bg-white text-slate-600">
                  {accounts.length} active
                </span>
              </div>

              {accounts.length === 0 ? (
                <div className="card p-8 text-center sm:p-10">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50">
                    <Globe className="h-6 w-6 text-slate-400" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900">No accounts connected yet</h3>
                  <p className="mx-auto mt-1.5 max-w-lg text-sm leading-relaxed text-slate-600">
                    {anyConfigured
                      ? 'Use the Connect buttons above to link your Facebook Page or Instagram account. Live status appears here after connecting.'
                      : isOwner
                        ? 'First save the Meta App ID & App Secret in Setup & Keys — the Connect buttons become active after that.'
                        : 'The Connect buttons become active once the owner saves the Meta App keys. Open the Help tab for steps.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {accounts.map((acc) => {
                    const info = isSupportedPlatform(acc.platform) ? PLATFORM_MAP[acc.platform] : null;
                    const Icon = info?.icon || Globe;
                    const check = autoChecks[acc.id];
                    return (
                      <div key={acc.id} className="card p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border ${
                                info?.tile || 'border-slate-200 bg-slate-50 text-slate-500'
                              }`}
                            >
                              {acc.profilePictureUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={acc.profilePictureUrl}
                                  alt={acc.accountName}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-12 w-12 object-cover"
                                />
                              ) : (
                                <Icon className="h-5 w-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-900">
                                {acc.accountName || 'Unknown Account'}
                              </p>
                              <p className="text-xs text-slate-500">{platformLabel(acc.platform)}</p>
                            </div>
                          </div>
                          <span
                            className={`badge shrink-0 ${
                              acc.isVerified
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {acc.isVerified ? (
                              <ShieldCheck className="h-3 w-3" />
                            ) : (
                              <AlertTriangle className="h-3 w-3" />
                            )}
                            {acc.isVerified ? 'Verified' : 'Unverified'}
                          </span>
                        </div>

                        {check && (
                          <div
                            className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                              check.status === 'ok'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : check.status === 'error'
                                  ? 'border-red-200 bg-red-50 text-red-700'
                                  : 'border-slate-200 bg-slate-50 text-slate-600'
                            }`}
                          >
                            {check.status === 'checking' ? (
                              <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />
                            ) : check.status === 'ok' ? (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{check.message}</span>
                          </div>
                        )}

                        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                          <div>
                            <dt className="text-slate-500">Account ID</dt>
                            <dd className="truncate font-mono text-slate-700">{acc.accountId || '—'}</dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Page ID</dt>
                            <dd className="truncate font-mono text-slate-700">{acc.pageId || '—'}</dd>
                          </div>
                          {acc.pageCategory && (
                            <div>
                              <dt className="text-slate-500">Category</dt>
                              <dd className="truncate text-slate-700">{acc.pageCategory}</dd>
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

                        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                          <button
                            type="button"
                            onClick={() => handleTestConnection(acc.id)}
                            disabled={busyId === acc.id}
                            className="btn-secondary btn-xs"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${busyId === acc.id ? 'animate-spin' : ''}`} />
                            Test connection
                          </button>
                          {isSupportedPlatform(acc.platform) && configured[acc.platform] && (
                            <button
                              type="button"
                              onClick={() => handleConnect(acc.platform as SocialPlatform)}
                              disabled={busyPlatform === acc.platform}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 transition hover:bg-brand-100 disabled:opacity-50"
                            >
                              Reconnect
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDisconnect(acc)}
                            disabled={busyId === acc.id}
                            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Disconnect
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

        {/* ---------------- Setup tab (owner only) ---------------- */}
        {tab === 'setup' && isOwner && (
          <section id="setup-keys" className="scroll-mt-24 space-y-5">
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Owner-only Setup &amp; Keys</p>
                <p className="mt-0.5 text-xs leading-relaxed text-amber-800">
                  Secrets are saved encrypted and the API never returns them. As soon as you save the Meta App ID
                  &amp; App Secret here, the Facebook and Instagram Connect buttons become active. Open the{' '}
                  <Link href="/help" className="font-semibold underline">
                    Help tab
                  </Link>{' '}
                  for steps.
                </p>
              </div>
            </div>

            {integrations ? (
              <MetaSetupCard meta={integrations.meta} onUpdated={handleMetaUpdated} />
            ) : (
              <div className="card p-8 text-center text-sm text-slate-600">
                <p className="font-semibold text-slate-900">Could not load the Meta App setup card.</p>
                <p className="mt-1">{integrationsError || 'Integration status could not be loaded. Please try again.'}</p>
                <button type="button" onClick={refreshAll} disabled={refreshing} className="btn-primary btn-sm mt-4">
                  <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Try again
                </button>
              </div>
            )}

            <p className="text-xs text-slate-500">
              Other integrations (AI tools, ads and extra connections) are on the roadmap.{' '}
              <Link href="/coming-soon" className="font-semibold text-brand-600 hover:underline">
                View the Coming Soon tab
              </Link>
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

/** Simplified, clearly-labelled illustration of where each setting lives in Meta's dashboard. */
function MetaStepMock({
  kind,
  redirectUris,
}: {
  kind: MetaHelpStep['mock'];
  redirectUris?: { facebook: string; instagram: string } | null;
}) {
  const fbUrl = redirectUris?.facebook || 'https://<api-domain>/api/social/oauth/facebook/callback';
  const igUrl = redirectUris?.instagram || 'https://<api-domain>/api/social/oauth/instagram/callback';
  const address: Record<MetaHelpStep['mock'], string> = {
    basic: 'developers.facebook.com / apps / App Settings / Basic',
    redirect: 'developers.facebook.com / apps / Facebook Login / Settings',
    permissions: 'developers.facebook.com / apps / App Review / Permissions',
    connect: 'Social page → Advanced Permissions → Meta approval screen',
  };
  return (
    <div
      role="img"
      aria-label={`Illustration of Meta setup step: ${kind}`}
      data-meta-help-illustration={kind}
      className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
    >
      {/* Browser chrome */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-100 px-2.5 py-1.5">
        <span className="flex gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </span>
        <span className="min-w-0 flex-1 truncate rounded bg-white px-2 py-0.5 font-mono text-[9px] text-slate-500 ring-1 ring-slate-200">
          {address[kind]}
        </span>
        <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-slate-500">
          Illustration
        </span>
      </div>

      {/* Mock content */}
      <div className="bg-slate-50/70 p-2.5 text-[10px] leading-tight text-slate-700">
        {kind === 'basic' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">App settings · Basic</span>
              <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200">
                App ID matches
              </span>
            </div>
            {[
              ['App ID', '23846••••••••367'],
              ['App Secret', '••••••••••••••••'],
              ['App Domains', 'riteshe-api.vercel.app'],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1">
                <span className="text-slate-500">{label}</span>
                <span className="font-mono text-[9px] text-slate-700">{value}</span>
              </div>
            ))}
            <div className="flex items-center gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              Development mode? Add your account in App Roles.
            </div>
          </div>
        )}

        {kind === 'redirect' && (
          <div className="space-y-1.5">
            <span className="font-bold text-slate-800">Client OAuth Settings</span>
            <p className="text-slate-500">Valid OAuth Redirect URIs</p>
            {[fbUrl, igUrl].map((url, i) => (
              <div
                key={i}
                className="flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50/70 px-2 py-1"
              >
                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                <span className="truncate font-mono text-[8.5px] text-emerald-900">{url}</span>
              </div>
            ))}
            <div className="flex justify-end pt-0.5">
              <span className="rounded-md bg-blue-600 px-2.5 py-1 text-[9px] font-bold text-white">
                Save changes
              </span>
            </div>
          </div>
        )}

        {kind === 'permissions' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">Permissions and Features</span>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[8px] font-bold uppercase text-emerald-700">
                All ON
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {[
                'pages_show_list',
                'pages_read_engagement',
                'pages_manage_posts',
                'instagram_basic',
                'instagram_content_publish',
                'business_management',
                'pages_read_user_content',
                'instagram_manage_insights',
              ].map((scope) => (
                <div
                  key={scope}
                  className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5"
                >
                  <span className="truncate font-mono text-[8px] text-slate-700">{scope}</span>
                  <span className="relative h-3 w-6 shrink-0 rounded-full bg-emerald-500">
                    <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-white" />
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {kind === 'connect' && (
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_auto_1.25fr] sm:items-center">
            <div className="rounded-lg border border-brand-200 bg-white p-2 text-center">
              <span className="mx-auto inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-1 text-[9px] font-bold text-white">
                <Zap className="h-2.5 w-2.5" /> Advanced Permissions
              </span>
              <p className="mt-1 text-[8.5px] text-slate-500">Requests all scopes + re-prompts</p>
            </div>
            <span className="hidden text-center text-[11px] font-bold text-slate-400 sm:block">→</span>
            <div className="rounded-lg border border-blue-200 bg-white p-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Meta approval screen</span>
                <span className="rounded bg-blue-50 px-1 text-[8px] font-semibold text-blue-700">Illustration</span>
              </div>
              <div className="mt-1 space-y-0.5">
                {['Page & publishing access', 'Instagram access', 'Insights & feed access'].map((label) => (
                  <div key={label} className="flex items-center gap-1">
                    <span className="flex h-2.5 w-2.5 items-center justify-center rounded-sm bg-blue-600 text-[7px] font-bold text-white">
                      ✓
                    </span>
                    <span className="text-[9px] text-slate-700">{label}</span>
                    <span className="ml-auto text-[8px] font-semibold text-emerald-600">ON</span>
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex justify-end">
                <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[9px] font-bold text-white">Continue</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
