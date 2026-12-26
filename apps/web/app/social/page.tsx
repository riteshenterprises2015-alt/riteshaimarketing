'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Play,
  Image as ImageIcon,
  Smartphone,
  Clock,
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
} from 'lucide-react';
import { api } from '@/lib/api';

export type SocialPlatform = 'youtube' | 'facebook' | 'instagram' | 'linkedin';

const PLATFORM_ORDER: SocialPlatform[] = ['facebook', 'instagram', 'youtube', 'linkedin'];

const PLATFORM_LABELS: Record<SocialPlatform, { label: string; icon: any; color: string; connectBg: string }> = {
  youtube: { label: 'YouTube', icon: Play, color: 'text-red-600 bg-red-50 border-red-200', connectBg: 'bg-red-600 hover:bg-red-700' },
  facebook: { label: 'Facebook Page', icon: Smartphone, color: 'text-blue-700 bg-blue-50 border-blue-200', connectBg: 'bg-blue-600 hover:bg-blue-700' },
  instagram: { label: 'Instagram', icon: ImageIcon, color: 'text-purple-600 bg-purple-50 border-purple-200', connectBg: 'bg-purple-600 hover:bg-purple-700' },
  linkedin: { label: 'LinkedIn', icon: LinkIcon, color: 'text-sky-700 bg-sky-50 border-sky-200', connectBg: 'bg-sky-700 hover:bg-sky-800' },
};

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

const STATUS_STYLES: Record<string, string> = {
  PUBLISHED: 'bg-green-100 text-green-700 border-green-200',
  SCHEDULED: 'bg-blue-100 text-blue-700 border-blue-200',
  FAILED: 'bg-red-100 text-red-700 border-red-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function SocialPage() {
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [configured, setConfigured] = useState<Record<string, boolean>>({});
  const [contentItems, setContentItems] = useState<ContentItem[]>([]);
  const [published, setPublished] = useState<PublishedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyPlatform, setBusyPlatform] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [publishContentId, setPublishContentId] = useState('');
  const [publishPlatform, setPublishPlatform] = useState<SocialPlatform>('facebook');
  const [publishAccountId, setPublishAccountId] = useState('');
  const [publishLoading, setPublishLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected');
    const oauthError = params.get('error');
    const errorDetail = params.get('detail');
    const errorPlatform = (params.get('platform') || '').toLowerCase();
    if (connected) {
      const label = PLATFORM_LABELS[connected as SocialPlatform]?.label || connected;
      const ig = params.get('instagram');
      setNotice(
        `${label} connected successfully.` +
          (connected === 'facebook' && ig === 'true' ? ' Linked Instagram account(s) were also connected.' : '')
      );
      if (connected === 'facebook' && ig === 'true') setPublishPlatform('instagram');
    }
    if (oauthError) {
      const setupHints: Record<string, string> = {
        youtube:
          'Open Settings → Google OAuth setup → Check Google setup, fix the red items (the exact redirect URI must be listed under Google Cloud Console → APIs & Services → Credentials → your "Web application" OAuth client → Authorized redirect URIs, and YouTube Data API v3 must be enabled), then click Connect YouTube again.',
        linkedin:
          'Open Settings → LinkedIn OAuth setup → Check LinkedIn setup, fix the red items (the Authorized redirect URL must match exactly in the LinkedIn app Auth tab, and the app needs the "Share on LinkedIn" + "Sign In with LinkedIn using OpenID Connect" products), then click Connect LinkedIn again.',
        facebook:
          'Open Settings → Meta app setup → Check Meta setup, fix the red items, then click Connect Facebook again.',
        instagram:
          'Open Settings → Meta app setup → Check Meta setup, fix the red items, then click Connect Instagram again.',
      };
      const platformLabel = PLATFORM_LABELS[errorPlatform as SocialPlatform]?.label || 'Social';
      const hint =
        setupHints[errorPlatform] ||
        'Open Settings → the platform setup card → Check setup, fix the red items, then try Connect again.';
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
      window.history.replaceState({}, '', '/social');
    }

    let mounted = true;
    (async () => {
      try {
        const [accountsRes, contentRes, publishedRes] = await Promise.all([
          api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts'),
          api.get<{ items: ContentItem[] }>('/api/content/items?status=APPROVED').catch(() => ({ items: [] })),
          api.get<{ published: PublishedItem[] }>('/api/social/published').catch(() => ({ published: [] })),
        ]);
        if (!mounted) return;
        setAccounts(accountsRes.accounts || []);
        setConfigured(accountsRes.configured || {});
        setContentItems(contentRes.items || []);
        setPublished(publishedRes.published || []);
      } catch (err: any) {
        if (mounted) setError(err.message || 'Failed to load social data');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  // Keep the selected account valid when the platform changes.
  useEffect(() => {
    const eligible = accounts.filter((a) => a.platform === publishPlatform && a.isActive);
    if (!eligible.some((a) => a.id === publishAccountId)) {
      setPublishAccountId(eligible[0]?.id || '');
    }
  }, [publishPlatform, accounts, publishAccountId]);

  const approvedContent = contentItems.filter((c) => String(c.status).toUpperCase() === 'APPROVED');
  const eligibleAccounts = accounts.filter((a) => a.platform === publishPlatform && a.isActive);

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
    try {
      const res = await api.post<any>(`/api/social/accounts/${id}/test`);
      if (res.success) {
        setNotice(`Connection test successful${res.accountInfo?.name ? ` — ${res.accountInfo.name}` : ''}.`);
      } else {
        setError(`Connection test failed: ${res.error || 'Unknown error'}`);
      }
      const updated = await api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts');
      setAccounts(updated.accounts || []);
    } catch (err: any) {
      setError(`Connection test failed: ${err.message}`);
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

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-4 mx-auto" />
          <p className="text-slate-600">Loading social accounts...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Social Media Publishing</h1>
            <p className="text-slate-600 mt-1 max-w-2xl">
              Connect your own social accounts and publish owner-approved content. Only content with a valid,
              unexpired owner approval can be published. To schedule a post, open the content item, set its schedule
              and send it for WhatsApp approval — approved scheduled posts are auto-published by the daily cron only
              after approval. Accounts are private to each user.
            </p>
          </div>
          <Link href="/content/items" className="text-sm font-medium text-blue-600 hover:text-blue-800">
            View content library →
          </Link>
        </div>

        {notice && (
          <div className="mb-4 p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Connect Platforms */}
        <section className="mb-8">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Connect a Platform</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLATFORM_ORDER.map((platform) => {
              const info = PLATFORM_LABELS[platform];
              const isConfigured = !!configured[platform];
              const platformAccounts = accounts.filter((a) => a.platform === platform && a.isActive);
              const Icon = info.icon;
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
                  <div className="mt-auto">
                    {isConfigured ? (
                      <button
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
                    ) : (
                      <div className="text-xs leading-snug text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                        {platform === 'facebook' || platform === 'instagram' ? (
                          <>
                            Meta App ID &amp; App Secret are not configured yet. The owner can add them in{' '}
                            <Link href="/settings" className="font-medium underline">
                              Settings → Social setup
                            </Link>
                            ; Connect becomes active immediately.
                          </>
                        ) : platform === 'youtube' ? (
                          <>
                            Google OAuth Client ID &amp; Client Secret are not configured yet. The owner can add them in{' '}
                            <Link href="/settings" className="font-medium underline">
                              Settings → Google OAuth setup
                            </Link>
                            ; YouTube Connect becomes active immediately after saving.
                          </>
                        ) : (
                          <>
                            LinkedIn OAuth Client ID &amp; Client Secret are not configured yet. The owner can add
                            them in{' '}
                            <Link href="/settings" className="font-medium underline">
                              Settings → LinkedIn setup
                            </Link>
                            ; LinkedIn Connect becomes active immediately after saving.
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Connected Accounts */}
        <section className="mb-8">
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
                {PLATFORM_ORDER.some((p) => configured[p])
                  ? 'Use the Connect buttons above to link your own Facebook Page, Instagram, YouTube or LinkedIn account.'
                  : 'No platform OAuth apps are configured yet. For Facebook & Instagram the owner can add the Meta App ID & Secret in Settings → Social setup. For YouTube the owner can add the Google OAuth Client ID & Secret in Settings → Google OAuth setup. For LinkedIn the owner can add the LinkedIn Client ID & Secret in Settings → LinkedIn setup — Connect buttons become active immediately.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {accounts.map((acc) => {
                const info = PLATFORM_LABELS[acc.platform as SocialPlatform] || PLATFORM_LABELS.facebook;
                const Icon = info.icon;
                return (
                  <div key={acc.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 overflow-hidden ${info.color}`}>
                          {acc.profilePictureUrl ? (
                            <img src={acc.profilePictureUrl} alt={acc.accountName} className="w-11 h-11 object-cover" />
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
                        onClick={() => handleTestConnection(acc.id)}
                        disabled={busyId === acc.id}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-md transition flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busyId === acc.id ? 'animate-spin' : ''}`} />
                        Test connection
                      </button>
                      {configured[acc.platform] && (
                        <button
                          onClick={() => handleConnect(acc.platform as SocialPlatform)}
                          disabled={busyPlatform === acc.platform}
                          className="px-3 py-1.5 text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-md transition disabled:opacity-50"
                        >
                          Reconnect
                        </button>
                      )}
                      <button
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
                    No approved content yet. Compose a post, send it for WhatsApp approval and get owner approval first.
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
                      <option key={key} value={key}>
                        {PLATFORM_LABELS[key].label}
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
                      You have no connected active {publishPlatform} account.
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
                  WhatsApp approval. The scheduled-publish cron sends the approval request before the due time and posts
                  only after the owner approves. Rejected, expired or edited content is never auto-published.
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
        <section>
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
                    const info = PLATFORM_LABELS[p.platform as SocialPlatform] || PLATFORM_LABELS.facebook;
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
                              onClick={() => handleRetry(p.id)}
                              disabled={busyId === p.id}
                              className="px-2.5 py-1 text-xs font-medium bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-md transition disabled:opacity-50"
                            >
                              Retry
                            </button>
                          )}
                          {p.status === 'SCHEDULED' && (
                            <button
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
      </div>
    </div>
  );
}
