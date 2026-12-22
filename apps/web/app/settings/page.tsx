'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Shield,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Share2,
  MessageCircle,
  Bot,
  User as UserIcon,
  Phone,
  ExternalLink,
  Save,
  Trash2,
  Lock,
} from 'lucide-react';
import { api } from '@/lib/api';

const OWNER_WHATSAPP = process.env.NEXT_PUBLIC_OWNER_WHATSAPP || '+919604919747';

interface Me {
  id: string;
  email: string;
  fullName: string;
  role: string;
  phone?: string | null;
  isActive: boolean;
}

interface WhatsAppStatus {
  provider: string;
  configured: boolean;
  mock: boolean;
  message: string;
}

interface AiStatus {
  provider: string;
  model?: string;
  mock: boolean;
  configured: boolean;
  message?: string;
}

interface SocialAccount {
  id: string;
  platform: string;
  accountName: string;
  isActive: boolean;
}

interface MetaIntegration {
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

function MetaSetupCard({
  meta,
  onUpdated,
}: {
  meta: MetaIntegration;
  onUpdated: (m: MetaIntegration) => void;
}) {
  const [appId, setAppId] = useState(meta.appId || '');
  const [appSecret, setAppSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    setAppId(meta.appId || '');
    setAppSecret('');
  }, [meta.appId, meta.source, meta.updatedAt]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    const id = appId.trim();
    const secret = appSecret.trim();
    if (!id) {
      setErr('Meta App ID daalein.');
      return;
    }
    if (!secret && !meta.appSecretSaved) {
      setErr('Meta App Secret daalein.');
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, string> = { appId: id };
      if (secret) body.appSecret = secret;
      const res = await api.put<{ message: string; meta: MetaIntegration }>('/api/settings/integrations/meta', body);
      setOk(res.message || 'Saved. Facebook & Instagram Connect buttons are now active.');
      setAppSecret('');
      onUpdated(res.meta);
    } catch (e: any) {
      setErr(e.message || 'Could not save Meta credentials');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Remove the saved Meta App ID & App Secret? Facebook and Instagram connect will be disabled until you save them again.'
      )
    )
      return;
    setErr('');
    setOk('');
    setRemoving(true);
    try {
      const res = await api.delete<{ message: string; meta: MetaIntegration }>('/api/settings/integrations/meta');
      setOk(res.message || 'Saved Meta credentials removed.');
      setAppSecret('');
      onUpdated(res.meta);
    } catch (e: any) {
      setErr(e.message || 'Could not remove Meta credentials');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Share2 className="w-4 h-4 text-blue-600" /> Facebook Page &amp; Instagram — Meta App Setup
        </h2>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            OWNER ONLY
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              meta.configured
                ? 'bg-green-50 text-green-700 border-green-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {meta.configured ? 'Configured' : 'Not configured'}
          </span>
        </div>
      </div>
      <p className="text-sm text-slate-600 mb-4">
        Facebook Page aur Instagram dono <span className="font-medium">ek hi Meta app</span> se connect hote hain. Yahan
        App ID &amp; App Secret save karte hi <span className="font-medium">/social</span> page par dono ke Connect
        buttons active ho jate hain.
      </p>

      {meta.envManaged ? (
        <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm">
          Configured from server environment variables (Vercel) — App ID:{' '}
          <span className="font-mono">{meta.appId || '—'}</span>. Change <code>FACEBOOK_APP_ID</code> /{' '}
          <code>FACEBOOK_APP_SECRET</code> in Vercel to rotate.
        </div>
      ) : meta.configured ? (
        <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            App ID <span className="font-mono">{meta.appId}</span> saved
            {meta.updatedAt ? ` on ${new Date(meta.updatedAt).toLocaleString('en-IN')}` : ''}. App Secret is stored
            encrypted and hidden. Facebook &amp; Instagram Connect buttons are active on the{' '}
            <Link href="/social" className="underline font-medium">
              Social page
            </Link>
            .
          </span>
        </div>
      ) : meta.appSecretSaved ? (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            A saved Meta config exists but its secret could not be decrypted (the server encryption key may have
            changed). Please save the App ID &amp; App Secret again.
          </span>
        </div>
      ) : (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Abhi koi Meta app credentials save nahi hain — isliye /social par Facebook &amp; Instagram “Not configured”
            dikhte hain aur Connect button nahi aata.
          </span>
        </div>
      )}

      {!meta.envManaged && (
        <>
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
            <p className="font-semibold text-slate-900 mb-2">Meta app banane ke steps (once):</p>
            <ol className="list-decimal pl-5 space-y-2 text-slate-700">
              <li>
                Kholo{' '}
                <a
                  href="https://developers.facebook.com/apps/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 font-medium hover:underline inline-flex items-center gap-0.5"
                >
                  developers.facebook.com/apps <ExternalLink className="w-3 h-3" />
                </a>{' '}
                → <span className="font-medium">Create App</span> → app type{' '}
                <span className="font-medium">Business</span> (ya Other → Business) chuno.
              </li>
              <li>
                App → <span className="font-medium">App Settings → Basic</span> se{' '}
                <span className="font-medium">App ID</span> aur <span className="font-medium">App Secret</span> copy
                karo.
              </li>
              <li>
                App me <span className="font-medium">Facebook Login for Business</span> (ya Facebook Login) product
                add karo, aur <span className="font-medium">Valid OAuth Redirect URIs</span> me ye dono exact URLs
                daalo:
                <div className="mt-1.5 space-y-1">
                  <code className="block break-all bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-800 select-all">
                    {meta.redirectUris.facebook}
                  </code>
                  <code className="block break-all bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-800 select-all">
                    {meta.redirectUris.instagram}
                  </code>
                </div>
              </li>
              <li>
                Permissions (scopes): <code>pages_show_list</code>, <code>pages_read_engagement</code>,{' '}
                <code>pages_manage_posts</code>, <code>instagram_basic</code>, <code>instagram_content_publish</code>,{' '}
                <code>pages_read_user_content</code>, <code>pages_manage_engagement</code>.
              </li>
              <li>
                Facebook Page aur usse linked <span className="font-medium">Instagram Professional/Business</span>{' '}
                account ready rakho. Credentials niche save karo, phir{' '}
                <Link href="/social" className="text-blue-600 font-medium hover:underline">
                  /social
                </Link>{' '}
                se Connect dabao.
              </li>
            </ol>
          </div>

          <form onSubmit={handleSave} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="meta-app-id" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Meta App ID
                </label>
                <input
                  id="meta-app-id"
                  name="meta-app-id"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 1234567890"
                  value={appId}
                  onChange={(e) => setAppId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                />
              </div>
              <div>
                <label htmlFor="meta-app-secret" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Meta App Secret
                </label>
                <input
                  id="meta-app-secret"
                  name="meta-app-secret"
                  type="password"
                  autoComplete="new-password"
                  placeholder={meta.appSecretSaved ? '•••••••• (saved — leave blank to keep)' : 'Paste App Secret from Meta'}
                  value={appSecret}
                  onChange={(e) => setAppSecret(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                />
                {meta.appSecretSaved && (
                  <p className="text-xs text-slate-500 mt-1">
                    Secret already saved (hidden). Sirf App ID badalna ho to secret blank chhod do.
                  </p>
                )}
              </div>
            </div>
            {err && (
              <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{err}</span>
              </div>
            )}
            {ok && (
              <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{ok}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                id="meta-save-btn"
                type="submit"
                disabled={busy || removing}
                className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {busy ? 'Saving...' : meta.configured ? 'Update Meta Credentials' : 'Save & Enable Connect'}
              </button>
              {meta.source === 'database' && (
                <button
                  id="meta-remove-btn"
                  type="button"
                  onClick={handleRemove}
                  disabled={busy || removing}
                  className="px-4 py-2 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {removing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  Remove saved credentials
                </button>
              )}
              <span className="text-xs text-slate-500 inline-flex items-center gap-1 ml-auto">
                <Lock className="w-3.5 h-3.5" /> App Secret is encrypted at rest and never shown again.
              </span>
            </div>
          </form>
        </>
      )}
    </div>
  );
}

export default function SettingsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [wa, setWa] = useState<WhatsAppStatus | null>(null);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [social, setSocial] = useState<{ accounts: SocialAccount[]; configured: Record<string, boolean> } | null>(null);
  const [meta, setMeta] = useState<MetaIntegration | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [meRes, waRes, aiRes, socialRes] = await Promise.all([
        api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as any })),
        api.get<WhatsAppStatus>('/api/whatsapp/status').catch(() => null),
        api.get<AiStatus>('/api/ai/status').catch(() => null),
        api.get<{ accounts: SocialAccount[]; configured: Record<string, boolean> }>('/api/social/accounts').catch(() => null),
      ]);
      setMe(meRes?.user || null);
      setWa(waRes);
      setAi(aiRes);
      setSocial(socialRes);
    } catch (err: any) {
      setError(err.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const isOwner = !!me && String(me.role).toUpperCase() === 'OWNER';

  useEffect(() => {
    if (!isOwner) {
      setMeta(null);
      return;
    }
    let mounted = true;
    setMetaLoading(true);
    api
      .get<{ meta: MetaIntegration }>('/api/settings/integrations')
      .then((res) => {
        if (mounted) setMeta(res.meta);
      })
      .catch((err: any) => {
        if (mounted) setError(err.message || 'Failed to load Meta setup status');
      })
      .finally(() => {
        if (mounted) setMetaLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [isOwner]);

  const activeSocial = (social?.accounts || []).filter((a) => a.isActive);
  const socialConfigMap = social?.configured && typeof social.configured === 'object' ? social.configured : {};
  const anySocialConfigured = Object.values(socialConfigMap).some(Boolean);
  const configuredSocialPlatforms = Object.entries(socialConfigMap)
    .filter(([, ok]) => ok)
    .map(([p]) => p);

  const Badge = ({ ok, okText, warnText }: { ok: boolean; okText: string; warnText: string }) => (
    <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
      ok ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-800 border-amber-200'
    }`}>
      {ok ? okText : warnText}
    </span>
  );

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-6 h-6 text-slate-700" /> Settings &amp; Integrations
            </h1>
            <p className="text-slate-600 mt-1">
              Your profile, approval channel and the real connection status of every integration.
            </p>
          </div>
          <button
            onClick={load}
            className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 text-sm">Loading settings...</div>
        ) : (
          <div className="space-y-6">
            {/* Profile */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-4">
                <UserIcon className="w-4 h-4 text-slate-500" /> Your Profile
              </h2>
              {!me ? (
                <p className="text-sm text-slate-500">Could not load your profile from the backend.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Full name</p>
                    <p className="text-slate-900 mt-0.5">{me.fullName}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Email</p>
                    <p className="text-slate-900 mt-0.5 break-all">{me.email}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Role</p>
                    <p className="text-slate-900 mt-0.5">{String(me.role).toUpperCase()}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-slate-500">Phone</p>
                    <p className="text-slate-900 mt-0.5">{me.phone || '—'}</p>
                  </div>
                </div>
              )}
              <p className="text-xs text-slate-500 mt-4">
                Social accounts you connect and publish from belong only to your user. Leads visibility depends on your role: owners/admins see all leads, marketers see leads assigned to them.
              </p>
            </div>

            {/* Owner WhatsApp approval */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-2">
                <MessageCircle className="w-4 h-4 text-green-600" /> Owner WhatsApp Approval Channel
              </h2>
              <p className="text-sm text-slate-600 mb-3">
                Content approval requests and lead response suggestions are sent to the owner on WhatsApp. Nothing is published or sent to leads without owner approval.
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-green-50 border border-green-200 text-green-900 text-sm font-mono">
                <Phone className="w-4 h-4" /> {OWNER_WHATSAPP}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-sm text-slate-600">Live WhatsApp delivery:</span>
                {wa ? <Badge ok={wa.configured} okText="Connected" warnText={wa.mock ? 'MOCK mode — not delivered' : 'Not configured'} /> : <Badge ok={false} okText="" warnText="Unknown" />}
              </div>
              {wa && (
                <p className="text-xs text-slate-500 mt-2">
                  Provider: <span className="font-medium">{wa.provider}</span> · {wa.message}
                </p>
              )}
              <div className="mt-3">
                <Link href="/approvals" className="text-sm font-medium text-blue-600 hover:underline">
                  Go to Approvals queue →
                </Link>
              </div>
            </div>

            {/* Social accounts */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-blue-600" /> Your Social Accounts
                </h2>
                {social && (
                  <Badge
                    ok={anySocialConfigured}
                    okText={`OAuth configured (${configuredSocialPlatforms.join(', ')})`}
                    warnText="OAuth keys not configured"
                  />
                )}
              </div>
              {activeSocial.length === 0 ? (
                <p className="text-sm text-slate-600">
                  No social accounts connected for your user yet.
                  {social && !anySocialConfigured && ' The server does not have social OAuth app keys configured, so connect will stay unavailable until those are set.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {activeSocial.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 text-sm text-slate-800">
                      <CheckCircle2 className="w-4 h-4 text-green-600" />
                      <span className="capitalize font-medium">{a.platform}</span>
                      <span className="text-slate-500">· {a.accountName}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4">
                <Link href="/social" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline">
                  Manage social connections <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* Meta (Facebook Page + Instagram) owner setup */}
            {isOwner && (
              metaLoading && !meta ? (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Loading Meta setup status...
                </div>
              ) : meta ? (
                <MetaSetupCard meta={meta} onUpdated={setMeta} />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Could not load Meta setup status from the API. Use Refresh to try again.
                </div>
              )
            )}

            {/* AI status */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Bot className="w-4 h-4 text-slate-600" /> AI Content Generator
                </h2>
                {ai ? <Badge ok={!ai.mock && ai.configured} okText="Live AI" warnText={ai.mock ? 'MOCK AI mode' : 'Not configured'} /> : <Badge ok={false} okText="" warnText="Unknown" />}
              </div>
              {ai ? (
                <p className="text-sm text-slate-600">
                  Provider: <span className="font-medium">{ai.provider}</span>
                  {ai.model ? <> · Model: <span className="font-medium">{ai.model}</span></> : null}
                  {ai.message ? <> · {ai.message}</> : null}
                </p>
              ) : (
                <p className="text-sm text-slate-600">AI status endpoint did not respond.</p>
              )}
              <p className="text-xs text-slate-500 mt-2">
                MOCK mode generates simulated suggestions for development. AI output must still be approved by the owner before publishing.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
