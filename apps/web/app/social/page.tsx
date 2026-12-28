'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Link as LinkIcon,
  Lock,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { MetaIntegration } from '@/components/setup/types';

type SocialPlatform = 'facebook' | 'instagram';
type TabKey = 'connect' | 'publish' | 'setup';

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
    desc: 'Apna Facebook Page connect karein. Linked Instagram business accounts automatically discover ho jate hain.',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    short: 'Instagram',
    icon: ImageIcon,
    tile: 'border-pink-200 bg-gradient-to-br from-amber-50 via-pink-50 to-purple-50 text-pink-600',
    button: 'bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:brightness-110',
    desc: 'Instagram business account Facebook Login ke through connect hota hai. Reels, images aur captions publish karein.',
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
}

interface AutoCheck {
  status: 'checking' | 'ok' | 'error';
  message: string;
}

const STATUS_STYLES: Record<string, string> = {
  PUBLISHED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  SCHEDULED: 'border-blue-200 bg-blue-50 text-blue-700',
  FAILED: 'border-red-200 bg-red-50 text-red-700',
  CANCELLED: 'border-slate-200 bg-slate-100 text-slate-600',
};

const isSupportedPlatform = (p: string): p is SocialPlatform => p === 'facebook' || p === 'instagram';

export default function SocialPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const [contentAll, setContentAll] = useState<ContentItem[]>([]);
  const [published, setPublished] = useState<PublishedItem[]>([]);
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

    if (connected) {
      const label = isSupportedPlatform(connected) ? PLATFORM_MAP[connected].label : platformLabel(connected);
      const ig = params.get('instagram');
      setNotice(
        `${label} connected successfully.` +
          (connected === 'facebook' && ig === 'true' ? ' Linked Instagram account(s) were also connected.' : '')
      );
      if (connected === 'facebook' && ig === 'true') setPublishPlatform('instagram');
    }
    if (oauthError) {
      const setupHints: Record<string, string> = {
        facebook:
          'Social → Setup & Keys → Meta App Setup → "Check Meta setup" dabayein, red items fix karein, phir Connect Facebook phir se dabayein. Help tab me steps hain.',
        instagram:
          'Social → Setup & Keys → Meta App Setup → "Check Meta setup" dabayein, red items fix karein, phir Connect Instagram phir se dabayein. Help tab me steps hain.',
      };
      const label = isSupportedPlatform(errorPlatform) ? PLATFORM_MAP[errorPlatform].label : platformLabel(errorPlatform);
      const hint = isSupportedPlatform(errorPlatform)
        ? setupHints[errorPlatform]
        : 'Facebook ya Instagram connect karein. Baaki platforms abhi Coming Soon tab me hain.';
      if (oauthError === 'oauth_access_denied') {
        setError(
          `${label} login was cancelled or the required permissions were not granted. Click Connect again and approve all requested permissions.` +
            (errorDetail ? ` (${errorDetail})` : '')
        );
      } else if (errorDetail) {
        setError(`${label} connection failed (${oauthError}): ${errorDetail}. ${hint}`);
      } else {
        setError(`${label} connection failed (${oauthError}). ${hint}`);
      }
    }
    // Clear the query string so refresh doesn't repeat the notice.
    if (connected || oauthError) {
      window.history.replaceState({}, '', cleanUrl);
    }

    let mounted = true;
    (async () => {
      try {
        const [meRes, accountsRes, contentRes, publishedRes] = await Promise.all([
          api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as unknown as Me })),
          api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts'),
          api.get<{ items: ContentItem[] }>('/api/content/items').catch(() => ({ items: [] })),
          api.get<{ published: PublishedItem[] }>('/api/social/published').catch(() => ({ published: [] })),
        ]);
        if (!mounted) return;
        const user = meRes?.user || null;
        const ownerFlag = String(user?.role || '').toUpperCase() === 'OWNER';
        setMe(user);
        setAccounts((accountsRes.accounts || []).filter((a) => isSupportedPlatform(a.platform)));
        setConfigured(accountsRes.configured || {});
        setContentAll(contentRes?.items || []);
        setPublished(publishedRes?.published || []);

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

  // React to in-page hash changes (e.g. clicking a #hash link while on /social).
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash.replace('#', '');
      if (!hash) return;
      if (SETUP_HASHES.includes(hash) && isOwner) {
        setTab('setup');
        scrollToId(hash, 140);
      } else if (hash === 'publish' || hash === 'history') {
        setTab('publish');
        if (hash === 'history') scrollToId('history', 140);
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

  // Keep the selected account valid when the platform changes.
  useEffect(() => {
    const eligible = accounts.filter((a) => a.platform === publishPlatform && a.isActive);
    if (!eligible.some((a) => a.id === publishAccountId)) {
      setPublishAccountId(eligible[0]?.id || '');
    }
  }, [publishPlatform, accounts, publishAccountId]);

  const approvedContent = contentAll.filter((c) => String(c.status).toUpperCase() === 'APPROVED');
  const eligibleAccounts = accounts.filter((a) => a.platform === publishPlatform && a.isActive);

  const refreshAll = async () => {
    setRefreshing(true);
    setError('');
    try {
      const [meRes, accountsRes, contentRes, publishedRes] = await Promise.all([
        api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as unknown as Me })),
        api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts'),
        api.get<{ items: ContentItem[] }>('/api/content/items').catch(() => ({ items: [] })),
        api.get<{ published: PublishedItem[] }>('/api/social/published').catch(() => ({ published: [] })),
      ]);
      const user = meRes?.user || null;
      const ownerFlag = String(user?.role || '').toUpperCase() === 'OWNER';
      setMe(user);
      setAccounts((accountsRes.accounts || []).filter((a) => isSupportedPlatform(a.platform)));
      setConfigured(accountsRes.configured || {});
      setContentAll(contentRes?.items || []);
      setPublished(publishedRes?.published || []);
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

  const handleConnect = async (platform: SocialPlatform) => {
    setError('');
    setNotice('');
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
    if (!publishContentId || !publishAccountId) {
      setError('Select approved content and one of your connected accounts first.');
      return;
    }
    setPublishLoading(true);
    try {
      const payload = {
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
                Facebook Page aur Instagram connect karein, owner-approved content publish karein aur publishing
                history dekhein. Har user ke accounts sirf usi ke liye hain.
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
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'publish'}
              onClick={() => setTab('publish')}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                tab === 'publish' ? 'bg-brand-gradient text-white shadow-brand' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Send className="h-4 w-4" /> Publish &amp; History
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
            Naye features roadmap par hain <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>

        {notice && (
          <div role="status" className="alert-success mb-4">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="alert-error mb-4">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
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
                    <p className="font-semibold">Meta App setup baaki hai</p>
                    <p className="mt-0.5 text-xs text-amber-800">
                      Facebook aur Instagram dono ek hi Meta App se connect hote hain. App ID &amp; App Secret save
                      karte hi Connect buttons active ho jayenge.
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
                    Facebook Page aur Instagram — dono Meta App se judte hain.
                  </p>
                </div>
                <p className="text-xs text-slate-500">
                  Setup keys sirf owner save kar sakta hai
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
                        Help dekhein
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
                          Facebook Page ke saath linked Instagram account connect ho chuka hai.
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
                            Meta App ID &amp; App Secret save nahi hain. Dono platforms ke liye yahi ek setup hai.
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
                            Owner ne abhi platform keys save nahi ki hain. Owner ke save karte hi yahan Connect button
                            active ho jayega.{' '}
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

            {/* Connected accounts */}
            <section className="mb-2">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="section-title">Your Connected Accounts</h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {autoCheckedAt
                      ? `Live connection check: ${autoCheckedAt}`
                      : 'Connected accounts ka read-only live check apne aap hota hai.'}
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
                      ? 'Upar diye Connect buttons se apna Facebook Page ya Instagram account link karein. Connect ke baad yahan live status dikhega.'
                      : isOwner
                        ? 'Pehle Setup & Keys me Meta App ID & App Secret save karein — uske baad Connect buttons active ho jayenge.'
                        : 'Owner ke Meta App keys save hone ke baad Connect buttons active ho jayenge. Steps ke liye Help tab kholein.'}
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

        {/* ---------------- Publish tab ---------------- */}
        {tab === 'publish' && (
          <>
            <section className="mb-9">
              <div className="card card-pad">
                <div className="mb-5 flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-100 bg-gradient-to-br from-brand-50 to-violet-50 text-brand-600">
                    <Send className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="section-title">Publish Approved Content</h2>
                    <p className="mt-0.5 text-sm text-slate-600">
                      Sirf owner-approved content publish hota hai, aur sirf apne connected Facebook / Instagram account
                      par.
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePublish} className="space-y-5">
                  <div>
                    <label htmlFor="publish-content" className="label">
                      Approved Content *
                    </label>
                    <select
                      id="publish-content"
                      className="input"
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
                      <p className="mt-1.5 text-xs text-amber-700">
                        No approved content yet. Pehle post likhein, WhatsApp approval bhejein aur owner se approve
                        karwayein.{' '}
                        <Link href="/content/items/create" className="font-semibold underline">
                          Naya content likhein
                        </Link>
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <div>
                      <label htmlFor="publish-platform" className="label">
                        Platform *
                      </label>
                      <select
                        id="publish-platform"
                        className="input"
                        value={publishPlatform}
                        onChange={(e) => setPublishPlatform(e.target.value as SocialPlatform)}
                      >
                        {PLATFORM_ORDER.map((key) => (
                          <option key={key} value={key}>
                            {PLATFORM_MAP[key].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="publish-account" className="label">
                        Your Social Account *
                      </label>
                      <select
                        id="publish-account"
                        className="input"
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
                        <p className="mt-1.5 text-xs text-amber-700">
                          You have no connected active {publishPlatform} account.{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setTab('connect');
                              scrollToId('connect-platforms');
                            }}
                            className="font-semibold underline"
                          >
                            Connect one
                          </button>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-4 text-xs leading-relaxed text-brand-900">
                    <p className="mb-1 flex items-center gap-1.5 text-sm font-bold">
                      <ShieldCheck className="h-4 w-4" /> Publishing safety gate
                    </p>
                    <p>
                      Publishing yahan turant hoti hai aur sirf tab kaam karti hai jab content APPROVED ho aur owner
                      approval exact message, URL, media aur platforms se match karta ho.
                    </p>
                    <p className="mt-1.5">
                      Scheduled posting ke liye content item kholkar <strong>Scheduled for</strong> set karein aur
                      WhatsApp approval bhejein. Approved scheduled posts due time par auto-publish hote hain; rejected,
                      expired ya edited content kabhi auto-publish nahi hota.
                    </p>
                  </div>

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={publishLoading || !publishContentId || !publishAccountId}
                      className="btn-primary w-full py-3"
                    >
                      {publishLoading ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" /> Publishing...
                        </>
                      ) : (
                        <>
                          <Send className="h-4 w-4" /> Publish Now (Approved Content)
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </section>

            <section id="history" className="scroll-mt-24">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="section-title">Publishing History</h2>
                  <p className="mt-0.5 text-sm text-slate-500">Har publish attempt ka real record.</p>
                </div>
                <span className="badge border-slate-200 bg-white text-slate-600">
                  {published.length} records
                </span>
              </div>
              <div className="table-shell">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/80">
                      <tr>
                        <th className="th">Content</th>
                        <th className="th">Platform</th>
                        <th className="th">Status</th>
                        <th className="th">Post</th>
                        <th className="th">Published At</th>
                        <th className="th text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {published.map((p) => (
                        <tr key={p.id} className="transition hover:bg-slate-50/70">
                          <td className="td">
                            <div className="max-w-[240px] truncate font-semibold text-slate-900">
                              {p.contentItem?.title || 'Content'}
                            </div>
                            {p.errorMessage && (
                              <div className="mt-0.5 max-w-[280px] text-xs text-red-600">{p.errorMessage}</div>
                            )}
                          </td>
                          <td className="td">{platformLabel(p.platform)}</td>
                          <td className="td">
                            <span
                              className={`badge ${
                                STATUS_STYLES[p.status] || STATUS_STYLES.CANCELLED
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="td font-mono text-xs">
                            {p.externalPostId || '—'}
                            {p.externalUrl && (
                              <a
                                href={p.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-2 inline-flex items-center gap-0.5 text-brand-600 hover:text-brand-800"
                                title="Open post"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </td>
                          <td className="td text-xs">
                            {p.publishedAt ? new Date(p.publishedAt).toLocaleString('en-IN') : '—'}
                          </td>
                          <td className="td text-right">
                            {p.status === 'FAILED' && (
                              <button
                                type="button"
                                onClick={() => handleRetry(p.id)}
                                disabled={busyId === p.id}
                                className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 transition hover:bg-amber-100 disabled:opacity-50"
                              >
                                Retry
                              </button>
                            )}
                            {p.status === 'SCHEDULED' && (
                              <button
                                type="button"
                                onClick={() => handleCancel(p.id)}
                                disabled={busyId === p.id}
                                className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            )}
                            {p.status !== 'FAILED' && p.status !== 'SCHEDULED' && (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {published.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                            No publishing history yet. Approve content and publish it to your connected Facebook or
                            Instagram account.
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

        {/* ---------------- Setup tab (owner only) ---------------- */}
        {tab === 'setup' && isOwner && (
          <section id="setup-keys" className="scroll-mt-24 space-y-5">
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Owner-only Setup &amp; Keys</p>
                <p className="mt-0.5 text-xs leading-relaxed text-amber-800">
                  Secrets encrypted save hote hain aur API kabhi wapas nahi dikhata. Yahan Meta App ID &amp; App Secret
                  save karte hi Facebook aur Instagram ke Connect buttons active ho jate hain. Steps ke liye{' '}
                  <Link href="/help" className="font-semibold underline">
                    Help tab
                  </Link>{' '}
                  kholein.
                </p>
              </div>
            </div>

            {integrations ? (
              <MetaSetupCard meta={integrations.meta} onUpdated={handleMetaUpdated} />
            ) : (
              <div className="card p-8 text-center text-sm text-slate-600">
                <p className="font-semibold text-slate-900">Meta App setup card load nahi ho paya.</p>
                <p className="mt-1">{integrationsError || 'Integration status load nahi ho saka. Try again.'}</p>
                <button type="button" onClick={refreshAll} disabled={refreshing} className="btn-primary btn-sm mt-4">
                  <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Try again
                </button>
              </div>
            )}

            <p className="text-xs text-slate-500">
              Baaki integrations (AI tools, ads aur extra connections) abhi roadmap par hain.{' '}
              <Link href="/coming-soon" className="font-semibold text-brand-600 hover:underline">
                Coming Soon tab dekhein
              </Link>
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
