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
  ShieldCheck,
  KeyRound,
  Send,
  Video,
  Image as ImageIcon,
  Copy,
  Link2,
  Check,
  Sparkles,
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
  source?: 'database' | 'environment' | 'none';
  ownerWhatsAppNumber?: string;
  webhookUrl?: string;
  updatedAt?: string | null;
  error?: string | null;
  message: string;
}

interface WhatsAppIntegration {
  provider: 'twilio' | 'meta-whatsapp-business' | 'mock';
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

interface FalIntegration {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  updatedAt: string | null;
  error: string | null;
}

interface GoogleIntegration {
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

interface GoogleAdsIntegration {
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

interface GoogleSetupCheck {
  id: string;
  label: string;
  ok: boolean;
  message: string;
}

interface GoogleVerifyResult {
  ok: boolean;
  clientId: string | null;
  checks: GoogleSetupCheck[];
  error?: string;
}

interface LinkedInIntegration {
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

interface LinkedInVerifyResult {
  ok: boolean;
  clientId: string | null;
  redirectUri: string;
  checks: GoogleSetupCheck[];
  error?: string;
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

interface MetaSetupCheck {
  id: string;
  label: string;
  ok: boolean;
  message: string;
}

interface MetaVerifyResult {
  ok: boolean;
  appName: string | null;
  checks: MetaSetupCheck[];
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
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<MetaVerifyResult | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    setAppId(meta.appId || '');
    setAppSecret('');
  }, [meta.appId, meta.source, meta.updatedAt]);

  const handleVerify = async () => {
    setErr('');
    setOk('');
    setVerifyResult(null);
    setVerifyBusy(true);
    try {
      const res = await api.post<MetaVerifyResult>('/api/settings/integrations/meta/verify');
      setVerifyResult(res);
    } catch (e: any) {
      setErr(e.message || 'Could not verify Meta setup');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    setVerifyResult(null);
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
    setVerifyResult(null);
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
    <div id="meta-app-card" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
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

      {meta.configured && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm text-slate-700">
              <span className="font-medium">Last step:</span> Meta app me App Domains, Redirect URIs aur Permissions
              set karne ke baad yahan live check chalao.
            </p>
            <button
              id="meta-verify-btn"
              type="button"
              onClick={handleVerify}
              disabled={verifyBusy || busy || removing}
              className="px-3 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {verifyBusy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              {verifyBusy ? 'Checking with Meta...' : 'Check Meta setup'}
            </button>
          </div>
          {verifyResult && (
            <div
              className={`mt-3 rounded-md border p-3 text-sm ${
                verifyResult.ok ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
              }`}
            >
              <p
                className={`font-medium flex items-start gap-1.5 ${
                  verifyResult.ok ? 'text-green-800' : 'text-red-800'
                }`}
              >
                {verifyResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                )}
                <span>
                  {verifyResult.ok
                    ? 'Meta app is ready — Connect Facebook / Instagram on the Social page will now work.'
                    : 'Meta app me kuch settings baaki hain — neeche wale points fix karo, phir dobara check karo.'}
                </span>
              </p>
              <ul className="mt-2 space-y-1.5">
                {verifyResult.checks.map((c) => (
                  <li key={c.id} className="flex items-start gap-2">
                    {c.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                    )}
                    <span className={c.ok ? 'text-green-800' : 'text-red-800'}>
                      <span className="font-medium">{c.label}:</span> {c.message}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
                karo. Usi page par <span className="font-medium">App Domains</span> me{' '}
                <code>riteshe-api.vercel.app</code> add karke <span className="font-medium">Save changes</span> dabao.
              </li>
              <li>
                App me <span className="font-medium">Facebook Login for Business</span> (ya Facebook Login) product add
                karo → uski <span className="font-medium">Settings</span> me{' '}
                <span className="font-medium">Client OAuth Login</span> + <span className="font-medium">Web OAuth Login</span>{' '}
                ON rakho, aur <span className="font-medium">Valid OAuth Redirect URIs</span> me ye dono exact URLs daalo:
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
                <span className="font-medium">Permissions</span> (use case / App Review → Permissions and Features) me
                ye 5 add/enable karo: <code>pages_show_list</code>, <code>pages_read_engagement</code>,{' '}
                <code>pages_manage_posts</code>, <code>instagram_basic</code>, <code>instagram_content_publish</code>.
              </li>
              <li>
                <span className="font-medium">App mode:</span> Development mode me sirf app ke Admin / Developer /
                Tester hi login kar sakte hain — apna Facebook account app ke roles me add rakho (ya app ko Live karo).
                Facebook Page aur usse linked{' '}
                <span className="font-medium">Instagram Professional/Business</span> account ready rakho.
              </li>
              <li>
                Credentials niche save karo → <span className="font-medium">Check Meta setup</span> dabao → sab green
                hone par{' '}
                <Link href="/social" className="text-blue-600 font-medium hover:underline">
                  /social
                </Link>{' '}
                se <span className="font-medium">Connect Facebook</span> dabao.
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

function WhatsAppSetupCard({
  whatsapp,
  onUpdated,
}: {
  whatsapp: WhatsAppIntegration;
  onUpdated: (w: WhatsAppIntegration) => void;
}) {
  const [provider, setProvider] = useState<'twilio' | 'meta-whatsapp-business'>(
    whatsapp.provider === 'meta-whatsapp-business' ? 'meta-whatsapp-business' : 'twilio'
  );
  const [twilioAccountSid, setTwilioAccountSid] = useState(whatsapp.twilioAccountSid || '');
  const [twilioAuthToken, setTwilioAuthToken] = useState('');
  const [twilioFrom, setTwilioFrom] = useState(whatsapp.twilioFrom || '');
  const [metaPhoneNumberId, setMetaPhoneNumberId] = useState(whatsapp.metaPhoneNumberId || '');
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [metaVerifyToken, setMetaVerifyToken] = useState('');
  const [metaBusinessAccountId, setMetaBusinessAccountId] = useState(whatsapp.metaBusinessAccountId || '');
  const [ownerNumber, setOwnerNumber] = useState(whatsapp.ownerWhatsAppNumber || '');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [testOk, setTestOk] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setProvider(whatsapp.provider === 'meta-whatsapp-business' ? 'meta-whatsapp-business' : 'twilio');
    setTwilioAccountSid(whatsapp.twilioAccountSid || '');
    setTwilioFrom(whatsapp.twilioFrom || '');
    setMetaPhoneNumberId(whatsapp.metaPhoneNumberId || '');
    setMetaBusinessAccountId(whatsapp.metaBusinessAccountId || '');
    setOwnerNumber(whatsapp.ownerWhatsAppNumber || '');
    setTwilioAuthToken('');
    setMetaAccessToken('');
    setMetaAppSecret('');
    setMetaVerifyToken('');
  }, [whatsapp]);

  const savedTwilioToken =
    whatsapp.source === 'database' && whatsapp.provider === 'twilio' && whatsapp.twilioAuthTokenSaved;
  const savedMetaToken =
    whatsapp.source === 'database' &&
    whatsapp.provider === 'meta-whatsapp-business' &&
    whatsapp.metaAccessTokenSaved;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    setTestOk('');
    const payload: Record<string, string> = {
      provider,
      ownerWhatsAppNumber: ownerNumber.trim(),
    };
    if (provider === 'twilio') {
      payload.twilioAccountSid = twilioAccountSid.trim();
      payload.twilioFrom = twilioFrom.trim();
      if (twilioAuthToken.trim()) payload.twilioAuthToken = twilioAuthToken.trim();
      if (!payload.twilioAccountSid) {
        setErr('Twilio Account SID daalein (AC...).');
        return;
      }
      if (!twilioAuthToken.trim() && !savedTwilioToken) {
        setErr('Twilio Auth Token daalein (Twilio Console → Account Info).');
        return;
      }
      if (!payload.twilioFrom) {
        setErr('Twilio From number daalein, e.g. whatsapp:+14155238886.');
        return;
      }
    } else {
      payload.metaPhoneNumberId = metaPhoneNumberId.trim();
      if (metaAccessToken.trim()) payload.metaAccessToken = metaAccessToken.trim();
      if (metaAppSecret.trim()) payload.metaAppSecret = metaAppSecret.trim();
      if (metaVerifyToken.trim()) payload.metaVerifyToken = metaVerifyToken.trim();
      if (metaBusinessAccountId.trim()) payload.metaBusinessAccountId = metaBusinessAccountId.trim();
      if (!payload.metaPhoneNumberId) {
        setErr('Meta Phone Number ID daalein (Meta App → WhatsApp → API Setup).');
        return;
      }
      if (!metaAccessToken.trim() && !savedMetaToken) {
        setErr('Meta WhatsApp Access Token daalein.');
        return;
      }
    }

    setBusy(true);
    try {
      const res = await api.put<{ message: string; whatsapp: WhatsAppIntegration }>(
        '/api/settings/integrations/whatsapp',
        payload
      );
      setOk(res.message || 'WhatsApp settings saved.');
      onUpdated(res.whatsapp);
    } catch (e: any) {
      setErr(e.message || 'Could not save WhatsApp settings');
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setErr('');
    setOk('');
    setTestOk('');
    setTesting(true);
    try {
      const res = await api.post<{ message: string; messageSid?: string | null }>(
        '/api/settings/integrations/whatsapp/test',
        { to: ownerNumber.trim() || undefined }
      );
      setTestOk(
        `${res.message || 'Test message sent.'}${res.messageSid ? ` (Message SID: ${res.messageSid})` : ''}`
      );
    } catch (e: any) {
      setErr(e.message || 'Test message failed');
    } finally {
      setTesting(false);
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Saved WhatsApp credentials remove karein? Uske baad server env / MOCK mode use hoga (live delivery band ho jayegi jab tak credentials dobara save na karein).'
      )
    ) {
      return;
    }
    setErr('');
    setOk('');
    setTestOk('');
    setRemoving(true);
    try {
      const res = await api.delete<{ message: string; whatsapp: WhatsAppIntegration }>(
        '/api/settings/integrations/whatsapp'
      );
      setOk(res.message || 'Saved WhatsApp credentials removed.');
      onUpdated(res.whatsapp);
    } catch (e: any) {
      setErr(e.message || 'Could not remove WhatsApp credentials');
    } finally {
      setRemoving(false);
    }
  };

  const copyWebhook = () => {
    if (!whatsapp.webhookUrl) return;
    navigator.clipboard?.writeText(whatsapp.webhookUrl).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      },
      () => undefined
    );
  };

  const providerLabel =
    whatsapp.provider === 'meta-whatsapp-business' ? 'Meta WhatsApp Cloud API' : 'Twilio WhatsApp';
  const liveDisabled = busy || removing || testing || whatsapp.mock || !whatsapp.configured;
  const inactiveCls =
    'bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:text-slate-900';
  const activeCls = 'bg-blue-100 border-blue-300 text-blue-800';

  return (
    <div id="whatsapp-delivery-card" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Send className="w-4 h-4 text-green-600" /> WhatsApp Approval Delivery — Go Live (Twilio / Meta)
        </h2>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            OWNER ONLY
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              whatsapp.mock
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : whatsapp.configured
                  ? 'bg-green-50 text-green-700 border-green-200'
                  : 'bg-amber-50 text-amber-900 border-amber-200'
            }`}
          >
            {whatsapp.mock ? 'MOCK — not delivered' : whatsapp.configured ? 'Live connected' : 'Not configured'}
          </span>
        </div>
      </div>
      <p className="text-sm text-slate-600 mb-4">
        Yahan save kiye credentials encrypted rehte hain, server env aur MOCK mode ko override karte hain, aur har
        approval message + inbound webhook verification me use hote hain — bina redeploy ke live.
      </p>

      {whatsapp.mock ? (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Abhi <span className="font-medium">MOCK WhatsApp mode</span> active hai — approval messages simulate hote
            hain aur owner ke phone par deliver nahi hote. Neeche live Twilio ya Meta credentials save karte hi delivery
            live ho jayegi.
          </span>
        </div>
      ) : whatsapp.configured ? (
        <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Live delivery active via <span className="font-medium">{providerLabel}</span>
            {whatsapp.source === 'database'
              ? ` (saved in Settings${whatsapp.updatedAt ? ` on ${new Date(whatsapp.updatedAt).toLocaleString('en-IN')}` : ''})`
              : ' (from server env)'}
            . Approval requests jayengi{' '}
            <span className="font-medium">{whatsapp.ownerWhatsAppNumber || 'owner number'}</span> par. “Send test
            message” se delivery confirm karein.
          </span>
        </div>
      ) : (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            {whatsapp.error ||
              'Live WhatsApp credentials save nahi hain. Twilio (Account SID, Auth Token, From) ya Meta Cloud API (Phone Number ID, Access Token) credentials save karein.'}
          </span>
        </div>
      )}

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Inbound webhook URL (APPROVE / REJECT / MODIFY replies)
          </p>
          <button
            type="button"
            onClick={copyWebhook}
            className="px-2.5 py-1 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <code className="block break-all bg-white border border-slate-200 rounded px-2 py-1 text-xs text-slate-800 mt-2 select-all">
          {whatsapp.webhookUrl || '—'}
        </code>
        <p className="text-xs text-slate-600 mt-2">
          Twilio: Console → Messaging → WhatsApp senders / Sandbox → “When a message comes in” me ye URL daalein. Meta:
          App → WhatsApp → Configuration → Callback URL me ye URL aur apna Verify Token daalein.
        </p>
      </div>

      <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
        <div>
          <span className="block text-sm font-medium text-slate-700 mb-2">Provider</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              id="wa-provider-twilio"
              aria-pressed={provider === 'twilio'}
              onClick={() => {
                setProvider('twilio');
                setErr('');
                setOk('');
                setTestOk('');
              }}
              className={`px-3 py-2 rounded-lg border text-sm font-medium transition ${provider === 'twilio' ? activeCls : inactiveCls}`}
            >
              Twilio WhatsApp
            </button>
            <button
              type="button"
              id="wa-provider-meta"
              aria-pressed={provider === 'meta-whatsapp-business'}
              onClick={() => {
                setProvider('meta-whatsapp-business');
                setErr('');
                setOk('');
                setTestOk('');
              }}
              className={`px-3 py-2 rounded-lg border text-sm font-medium transition ${provider === 'meta-whatsapp-business' ? activeCls : inactiveCls}`}
            >
              Meta WhatsApp Cloud API
            </button>
          </div>
        </div>

        {provider === 'twilio' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wa-account-sid" className="block text-sm font-medium text-slate-700 mb-1.5">
                Twilio Account SID
              </label>
              <input
                id="wa-account-sid"
                type="text"
                autoComplete="off"
                placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                value={twilioAccountSid}
                onChange={(e) => setTwilioAccountSid(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="wa-auth-token" className="block text-sm font-medium text-slate-700 mb-1.5">
                Twilio Auth Token
              </label>
              <input
                id="wa-auth-token"
                type="password"
                autoComplete="new-password"
                placeholder={
                  savedTwilioToken ? '•••••••• (saved — leave blank to keep)' : 'Twilio Auth Token (Account Info)'
                }
                value={twilioAuthToken}
                onChange={(e) => setTwilioAuthToken(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              />
              {savedTwilioToken && (
                <p className="text-xs text-slate-500 mt-1">Token already saved (hidden). Sirf From number badalna ho to token blank chhod dein.</p>
              )}
            </div>
            <div className="md:col-span-2">
              <label htmlFor="wa-from" className="block text-sm font-medium text-slate-700 mb-1.5">
                Twilio From (WhatsApp sender)
              </label>
              <input
                id="wa-from"
                type="text"
                autoComplete="off"
                placeholder="whatsapp:+14155238886"
                value={twilioFrom}
                onChange={(e) => setTwilioFrom(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
              />
              <p className="text-xs text-slate-500 mt-1">
                Twilio Sandbox ka sender <code>whatsapp:+14155238886</code> hota hai; paid sender ke liye apna approved
                WhatsApp number. Owner ko pehle sandbox join karna hoga (Twilio ko <code>join &lt;code&gt;</code> bhejkar).
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wa-phone-number-id" className="block text-sm font-medium text-slate-700 mb-1.5">
                Meta Phone Number ID
              </label>
              <input
                id="wa-phone-number-id"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="e.g. 123456789012345"
                value={metaPhoneNumberId}
                onChange={(e) => setMetaPhoneNumberId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
              />
              <p className="text-xs text-slate-500 mt-1">Meta App → WhatsApp → API Setup se copy karein (phone number khud nahi, numeric ID).</p>
            </div>
            <div>
              <label htmlFor="wa-access-token" className="block text-sm font-medium text-slate-700 mb-1.5">
                Meta Access Token
              </label>
              <input
                id="wa-access-token"
                type="password"
                autoComplete="new-password"
                placeholder={
                  savedMetaToken ? '•••••••• (saved — leave blank to keep)' : 'Permanent System User token (recommended)'
                }
                value={metaAccessToken}
                onChange={(e) => setMetaAccessToken(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              />
              <p className="text-xs text-slate-500 mt-1">
                Temporary token 24 hours me expire hota hai — permanent System User token use karein. Note: WhatsApp 24-hour
                customer-service window ke bahar free-form message ke liye approved template chahiye hota hai.
              </p>
            </div>
            <div>
              <label htmlFor="wa-app-secret" className="block text-sm font-medium text-slate-700 mb-1.5">
                Meta App Secret <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="wa-app-secret"
                type="password"
                autoComplete="new-password"
                placeholder={
                  whatsapp.metaAppSecretSaved
                    ? '•••••••• (saved or from Meta App Setup — leave blank to keep)'
                    : 'App Secret for X-Hub-Signature-256 verification'
                }
                value={metaAppSecret}
                onChange={(e) => setMetaAppSecret(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              />
              <p className="text-xs text-slate-500 mt-1">Blank chhodne par upar wale Meta App Setup ka saved App Secret use hoga.</p>
            </div>
            <div>
              <label htmlFor="wa-verify-token" className="block text-sm font-medium text-slate-700 mb-1.5">
                Webhook Verify Token <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="wa-verify-token"
                type="password"
                autoComplete="new-password"
                placeholder={
                  whatsapp.metaVerifyTokenSaved
                    ? '•••••••• (saved or env — leave blank to keep)'
                    : 'Verify token for Meta webhook handshake'
                }
                value={metaVerifyToken}
                onChange={(e) => setMetaVerifyToken(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              />
              <p className="text-xs text-slate-500 mt-1">Meta webhook configuration me yahi Verify Token daalein. Blank par server ka WHATSAPP_WEBHOOK_VERIFY_TOKEN use hoga.</p>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="wa-business-account-id" className="block text-sm font-medium text-slate-700 mb-1.5">
                WhatsApp Business Account ID <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="wa-business-account-id"
                type="text"
                autoComplete="off"
                placeholder="e.g. 123456789012345"
                value={metaBusinessAccountId}
                onChange={(e) => setMetaBusinessAccountId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
              />
            </div>
          </div>
        )}

        <div>
          <label htmlFor="wa-owner-number" className="block text-sm font-medium text-slate-700 mb-1.5">
            Owner WhatsApp number (approval recipient)
          </label>
          <input
            id="wa-owner-number"
            type="text"
            autoComplete="off"
            placeholder="+919604919747"
            value={ownerNumber}
            onChange={(e) => setOwnerNumber(e.target.value)}
            className="w-full md:w-1/2 px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
          />
          <p className="text-xs text-slate-500 mt-1">
            Approval requests isi number par jayengi. Country code ke saath likhein (e.g. +919604919747). Blank chhodne par
            server ka <code>OWNER_WHATSAPP_NUMBER</code> use hoga.
          </p>
        </div>

        {err && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{ok}</span>
          </div>
        )}
        {testOk && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{testOk}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="wa-save-btn"
            type="submit"
            disabled={busy || removing}
            className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {busy ? 'Saving...' : whatsapp.configured ? 'Update WhatsApp credentials' : 'Save & go live'}
          </button>
          <button
            id="wa-test-btn"
            type="button"
            onClick={handleTest}
            disabled={liveDisabled}
            title={
              whatsapp.mock
                ? 'Save live credentials first — MOCK mode me real message deliver nahi hota.'
                : !whatsapp.configured
                  ? 'Live credentials save karein, phir test bhejein.'
                  : 'Saved live config par test message bhejein.'
            }
            className="px-4 py-2 rounded-md bg-green-600 hover:bg-green-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {testing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {testing ? 'Sending test...' : 'Send test message'}
          </button>
          {whatsapp.source === 'database' && (
            <button
              id="wa-remove-btn"
              type="button"
              onClick={handleRemove}
              disabled={busy || removing || testing}
              className="px-4 py-2 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {removing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Remove saved credentials
            </button>
          )}
          <span className="text-xs text-slate-500 inline-flex items-center gap-1 ml-auto">
            <Lock className="w-3.5 h-3.5" /> Secrets encrypted at rest and never shown again.
          </span>
        </div>
        <p className="text-xs text-slate-500">
          Test message saved live config par bheja jata hai. Real delivery tabhi hogi jab Twilio/Meta credentials valid
          hon aur owner number opt-in / allowed ho — warna upar exact provider error dikhega.
        </p>
      </form>
    </div>
  );
}

function GoogleSetupCard({
  google,
  onUpdated,
}: {
  google: GoogleIntegration;
  onUpdated: (g: GoogleIntegration, ads?: GoogleAdsIntegration) => void;
}) {
  const [clientId, setClientId] = useState(google.clientId || '');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<GoogleVerifyResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    setClientId(google.clientId || '');
    setClientSecret('');
  }, [google.clientId]);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1600);
    } catch {
      setErr('Copy failed — select and copy the URI manually.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    if (clientId.trim().length < 8) {
      setErr('Google OAuth Client ID daalein (Google Cloud Console → Credentials → OAuth 2.0 Client IDs).');
      return;
    }
    if (!clientSecret.trim() && !google.clientSecretSaved) {
      setErr('Google OAuth Client Secret daalein (pehli baar save karne par zaroori hai).');
      return;
    }
    setBusy(true);
    try {
      const res = await api.put<{ message: string; google: GoogleIntegration; googleAds?: GoogleAdsIntegration }>(
        '/api/settings/integrations/google',
        { clientId: clientId.trim(), clientSecret: clientSecret.trim() }
      );
      setOk(res.message || 'Google OAuth credentials saved.');
      setClientSecret('');
      onUpdated(res.google, res.googleAds);
    } catch (e: any) {
      setErr(e.message || 'Could not save Google OAuth credentials');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Saved Google OAuth Client ID & Secret remove karein? YouTube aur Google Ads connect tab tak kaam nahi karenge jab tak naye credentials save na karein (jab tak server env keys na hon).'
      )
    ) {
      return;
    }
    setErr('');
    setOk('');
    setRemoving(true);
    try {
      const res = await api.delete<{ message: string; google: GoogleIntegration; googleAds?: GoogleAdsIntegration }>(
        '/api/settings/integrations/google'
      );
      setOk(res.message || 'Saved Google OAuth credentials removed.');
      setVerifyResult(null);
      onUpdated(res.google, res.googleAds);
    } catch (e: any) {
      setErr(e.message || 'Could not remove Google OAuth credentials');
    } finally {
      setRemoving(false);
    }
  };

  const handleVerify = async () => {
    setErr('');
    setVerifyBusy(true);
    setVerifyResult(null);
    try {
      const res = await api.post<GoogleVerifyResult>('/api/settings/integrations/google/verify');
      setVerifyResult(res);
    } catch (e: any) {
      setErr(e.message || 'Could not verify Google setup');
    } finally {
      setVerifyBusy(false);
    }
  };

  return (
    <div id="google-oauth-card" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-red-600" /> Google OAuth Setup — YouTube &amp; Google Ads
        </h2>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            OWNER ONLY
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              google.configured
                ? 'bg-green-50 text-green-700 border-green-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {google.configured
              ? google.envManaged
                ? 'Configured (env)'
                : 'Configured (saved)'
              : 'Not configured'}
          </span>
        </div>
      </div>
      <p className="text-sm text-slate-600 mb-4">
        Ek hi Google Cloud OAuth Client (Web application) YouTube Connect aur Google Ads Connect dono ke liye use hota
        hai. Yahan Client ID &amp; Client Secret save karte hi <span className="font-medium">/social</span> par YouTube
        ka Connect button active ho jata hai aur <span className="font-medium">/ads</span> se Google Ads connect kiya ja
        sakta hai.
      </p>

      {google.error && (
        <div className="mb-3 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{google.error}</span>
        </div>
      )}

      {google.configured ? (
        <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Google OAuth configured{google.envManaged ? ' from server env' : ' (saved encrypted)'}
            {google.clientId ? (
              <>
                {' '}
                — Client ID <span className="font-mono break-all">{google.clientId}</span>
              </>
            ) : null}
            {google.updatedAt && !google.envManaged
              ? ` · saved ${new Date(google.updatedAt).toLocaleString('en-IN')}`
              : ''}
            . YouTube Connect is active on the{' '}
            <Link href="/social" className="underline font-medium">
              Social page
            </Link>
            .
          </span>
        </div>
      ) : (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Abhi koi Google OAuth credentials save nahi hain — isliye /social par YouTube “Not configured” dikhta hai
            aur /ads par Connect Google Ads button nahi aata.
          </span>
        </div>
      )}

      {/* Redirect URIs to whitelist */}
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
        <p className="text-sm font-medium text-slate-800">
          Google Cloud Console → Credentials → OAuth 2.0 Client ID (Web application) → Authorized redirect URIs me ye
          exact URIs add karein:
        </p>
        {(
          [
            { key: 'youtube', label: 'YouTube redirect URI', value: google.redirectUris.youtube },
            { key: 'googleAds', label: 'Google Ads redirect URI', value: google.redirectUris.googleAds },
          ] as const
        ).map((item) => (
          <div key={item.key}>
            <p className="text-xs font-medium text-slate-500 mb-1">{item.label}</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 text-xs bg-white border border-slate-200 rounded-md px-2.5 py-2 text-slate-700 break-all">
                {item.value}
              </code>
              <button
                type="button"
                onClick={() => copyValue(item.key, item.value)}
                className="shrink-0 px-2.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1"
              >
                {copied === item.key ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === item.key ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        ))}
        <p className="text-xs text-slate-500">
          Same Google Cloud project me <span className="font-medium">YouTube Data API v3</span> aur (Google Ads ke liye){' '}
          <span className="font-medium">Google Ads API</span> enable karein. OAuth consent screen “Testing” mode me ho
          to apna Google account Test users me add karein. Details:{' '}
          <a
            href="https://console.cloud.google.com/apis/credentials"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline inline-flex items-center gap-0.5"
          >
            Google Cloud Credentials <ExternalLink className="w-3 h-3" />
          </a>
        </p>
      </div>

      <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="google-client-id" className="block text-sm font-medium text-slate-700 mb-1.5">
              Google OAuth Client ID
            </label>
            <input
              id="google-client-id"
              type="text"
              autoComplete="off"
              placeholder="1234567890-xxxx.apps.googleusercontent.com"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="google-client-secret" className="block text-sm font-medium text-slate-700 mb-1.5">
              Google OAuth Client Secret
            </label>
            <input
              id="google-client-secret"
              type="password"
              autoComplete="new-password"
              placeholder={
                google.clientSecretSaved ? '•••••••• (saved — leave blank to keep)' : 'GOCSPX-...'
              }
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
            />
          </div>
        </div>

        {err && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{ok}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="google-save-btn"
            type="submit"
            disabled={busy || removing || clientId.trim().length < 8 || (!clientSecret.trim() && !google.clientSecretSaved)}
            className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {busy ? 'Saving...' : google.clientSecretSaved ? 'Update Google OAuth credentials' : 'Save Google OAuth credentials'}
          </button>
          {google.configured && (
            <button
              id="google-verify-btn"
              type="button"
              onClick={handleVerify}
              disabled={verifyBusy || busy || removing}
              className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {verifyBusy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              {verifyBusy ? 'Checking with Google...' : 'Check Google setup'}
            </button>
          )}
          {google.updatedAt && (
            <button
              id="google-remove-btn"
              type="button"
              onClick={handleRemove}
              disabled={busy || removing}
              className="px-4 py-2 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {removing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Remove saved credentials
            </button>
          )}
          <span className="text-xs text-slate-500 inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" /> Encrypted at rest.
          </span>
        </div>
      </form>

      {verifyResult && (
        <div
          className={`mt-4 rounded-md border p-3 text-sm ${
            verifyResult.ok ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
          }`}
        >
          <p className={`font-medium flex items-start gap-1.5 ${verifyResult.ok ? 'text-green-800' : 'text-red-800'}`}>
            {verifyResult.ok ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            )}
            <span>
              {verifyResult.ok
                ? 'Google OAuth client is ready — YouTube Connect and Connect Google Ads will work.'
                : verifyResult.error || 'Google setup me kuch points baaki hain — neeche wale fix karein, phir dobara check karein.'}
            </span>
          </p>
          <ul className="mt-2 space-y-1.5">
            {verifyResult.checks.map((c, i) => (
              <li key={`${c.id}-${i}`} className="flex items-start gap-2">
                {c.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                )}
                <span className={c.ok ? 'text-green-800' : 'text-red-800'}>
                  <span className="font-medium">{c.label}:</span> {c.message}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function formatCustomerIdInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return raw;
}

function GoogleAdsSetupCard({
  googleAds,
  onUpdated,
}: {
  googleAds: GoogleAdsIntegration;
  onUpdated: (ads: GoogleAdsIntegration, google?: GoogleIntegration) => void;
}) {
  const [customerId, setCustomerId] = useState(googleAds.customerId || '');
  const [loginCustomerId, setLoginCustomerId] = useState(googleAds.loginCustomerId || '');
  const [developerToken, setDeveloperToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    setCustomerId(googleAds.customerId || '');
    setLoginCustomerId(googleAds.loginCustomerId || '');
    setDeveloperToken('');
  }, [googleAds.customerId, googleAds.loginCustomerId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    const custDigits = customerId.replace(/\D/g, '');
    const loginDigits = loginCustomerId.replace(/\D/g, '');
    if (!/^\d{10}$/.test(custDigits)) {
      setErr('Google Ads Customer ID 10 digits ka hona chahiye (e.g. 123-456-7890).');
      return;
    }
    if (loginCustomerId.trim() && !/^\d{10}$/.test(loginDigits)) {
      setErr('Login Customer ID (MCC) 10 digits ka hona chahiye (e.g. 123-456-7890).');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, string> = {
        customerId: custDigits,
        loginCustomerId: loginDigits,
      };
      if (developerToken.trim() || googleAds.developerTokenSaved) {
        payload.developerToken = developerToken.trim();
      }
      const res = await api.put<{ message: string; googleAds: GoogleAdsIntegration }>(
        '/api/settings/integrations/google-ads',
        payload
      );
      setOk(res.message || 'Google Ads settings saved.');
      setDeveloperToken('');
      onUpdated(res.googleAds);
    } catch (e: any) {
      setErr(e.message || 'Could not save Google Ads settings');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Saved Google Ads settings aur connection remove karein? Koi campaign delete nahi hogi aur koi spend nahi hua tha.'
      )
    ) {
      return;
    }
    setErr('');
    setOk('');
    setRemoving(true);
    try {
      const res = await api.delete<{ message: string; googleAds: GoogleAdsIntegration }>(
        '/api/settings/integrations/google-ads'
      );
      setOk(res.message || 'Saved Google Ads settings removed.');
      onUpdated(res.googleAds);
    } catch (e: any) {
      setErr(e.message || 'Could not remove Google Ads settings');
    } finally {
      setRemoving(false);
    }
  };

  const handleConnect = async () => {
    setErr('');
    setOk('');
    setConnecting(true);
    try {
      const res = await api.get<{ authUrl: string; redirectUri?: string }>('/api/ads/google/oauth/start');
      if (res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        setErr('Google OAuth URL nahi mila. Dobara try karein.');
        setConnecting(false);
      }
    } catch (e: any) {
      setErr(e.message || 'Could not start Google Ads connection');
      setConnecting(false);
    }
  };

  return (
    <div id="google-ads-card" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-600" /> Google Ads Connection
        </h2>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            OWNER ONLY
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              googleAds.configured
                ? 'bg-green-50 text-green-700 border-green-200'
                : googleAds.connected || googleAds.updatedAt
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {googleAds.configured
              ? 'Connected'
              : googleAds.updatedAt
                ? 'Partially configured'
                : 'Not configured'}
          </span>
        </div>
      </div>
      <p className="text-sm text-slate-600 mb-4">
        Google Ads account ko read-only APIs ke liye connect karein. Yahan se koi campaign create/enable nahi hoti —
        campaign changes ke liye hamesha explicit owner approval + audit log chahiye aur koi auto-spend nahi hota.
      </p>

      {googleAds.error && (
        <div className="mb-3 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{googleAds.error}</span>
        </div>
      )}

      {googleAds.configured ? (
        <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Google Ads connected (Customer ID <span className="font-mono">{googleAds.customerId}</span>
            {googleAds.loginCustomerId && googleAds.loginCustomerId !== googleAds.customerId
              ? ` · Login Customer ID ${googleAds.loginCustomerId}`
              : ''}
            {googleAds.source === 'database' ? ' · saved encrypted' : googleAds.source === 'environment' ? ' · server env' : ''}
            ). Account info /ads par check karein.
          </span>
        </div>
      ) : (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            {!googleAds.oauthClientConfigured
              ? 'Pehle upar Google OAuth Setup card me Client ID & Client Secret save karein.'
              : !googleAds.customerId
                ? 'Google Ads Customer ID save karein (neeche 10 digits).'
                : !googleAds.connected
                  ? 'Customer ID saved hai — ab “Connect Google Ads” par click karke apna Google account authorize karein.'
                  : 'Google Ads connection incomplete hai — details neeche save karein.'}
          </span>
        </div>
      )}

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
        <p className="text-sm font-medium text-slate-800">Connect karne ke steps</p>
        <ol className="list-decimal pl-4 space-y-1">
          <li>
            Google Cloud Console me project kholein → <span className="font-medium">Google Ads API</span> enable karein
            (Test/Explorer access isi se milta hai; developer token Google ne Sept 2026 me sunset kar diya hai, isliye
            wo optional hai).
          </li>
          <li>
            OAuth consent screen me apna Google account Test user me add karein (ya app publish karein).
          </li>
          <li>
            Upar Google OAuth card me diye gaye dono redirect URIs ko OAuth 2.0 Client (Web application) me add karein
            aur Client ID &amp; Client Secret save karein.
          </li>
          <li>
            Neeche Google Ads Customer ID (10 digits) aur agar Manager (MCC) account use karte hain to Login Customer ID
            daal kar Save karein.
          </li>
          <li>
            <span className="font-medium">Connect Google Ads</span> par click karein aur usi Google account se sign-in
            karke permission dein jise is Ads account ka access hai.
          </li>
        </ol>
        <p className="pt-1">
          OAuth redirect URI:{' '}
          <code className="font-mono text-slate-700 break-all">{googleAds.redirectUri}</code>
        </p>
      </div>

      <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="gads-customer-id" className="block text-sm font-medium text-slate-700 mb-1.5">
              Google Ads Customer ID *
            </label>
            <input
              id="gads-customer-id"
              type="text"
              inputMode="numeric"
              placeholder="123-456-7890"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              onBlur={(e) => setCustomerId(formatCustomerIdInput(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="gads-login-customer-id" className="block text-sm font-medium text-slate-700 mb-1.5">
              Login Customer ID (MCC, optional)
            </label>
            <input
              id="gads-login-customer-id"
              type="text"
              inputMode="numeric"
              placeholder="Manager account ID (if any)"
              value={loginCustomerId}
              onChange={(e) => setLoginCustomerId(e.target.value)}
              onBlur={(e) => setLoginCustomerId(formatCustomerIdInput(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="gads-developer-token" className="block text-sm font-medium text-slate-700 mb-1.5">
              Developer Token (optional / legacy)
            </label>
            <input
              id="gads-developer-token"
              type="password"
              autoComplete="new-password"
              placeholder={googleAds.developerTokenSaved ? '•••••••• (saved — leave blank to keep)' : 'Optional'}
              value={developerToken}
              onChange={(e) => setDeveloperToken(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
            />
          </div>
        </div>

        {err && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{ok}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="google-ads-save-btn"
            type="submit"
            disabled={busy || removing || connecting || customerId.replace(/\D/g, '').length !== 10}
            className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {busy ? 'Saving...' : 'Save Google Ads settings'}
          </button>
          <button
            id="google-ads-connect-btn"
            type="button"
            onClick={handleConnect}
            disabled={connecting || busy || removing || !googleAds.oauthClientConfigured}
            className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            title={
              googleAds.oauthClientConfigured
                ? 'Authorize Google Ads with your Google account'
                : 'Save Google OAuth Client ID & Client Secret first'
            }
          >
            {connecting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
            {connecting ? 'Opening Google...' : googleAds.connected ? 'Reconnect Google Ads' : 'Connect Google Ads'}
          </button>
          {googleAds.updatedAt && (
            <button
              id="google-ads-remove-btn"
              type="button"
              onClick={handleRemove}
              disabled={busy || removing || connecting}
              className="px-4 py-2 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {removing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Remove saved settings
            </button>
          )}
          <Link
            href="/ads"
            className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
          >
            Open Ads Control <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <span className="text-xs text-slate-500 inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" /> Secrets encrypted at rest.
          </span>
        </div>
      </form>
    </div>
  );
}

function LinkedInSetupCard({
  linkedin,
  onUpdated,
}: {
  linkedin: LinkedInIntegration;
  onUpdated: (l: LinkedInIntegration) => void;
}) {
  const [clientId, setClientId] = useState(linkedin.clientId || '');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<LinkedInVerifyResult | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    setClientId(linkedin.clientId || '');
    setClientSecret('');
  }, [linkedin.clientId]);

  const handleVerify = async () => {
    setErr('');
    setOk('');
    setVerifyBusy(true);
    setVerifyResult(null);
    try {
      const res = await api.post<LinkedInVerifyResult>('/api/settings/integrations/linkedin/verify');
      setVerifyResult(res);
    } catch (e: any) {
      setErr(e.message || 'Could not verify LinkedIn setup');
    } finally {
      setVerifyBusy(false);
    }
  };

  const copyRedirect = async () => {
    try {
      await navigator.clipboard.writeText(linkedin.redirectUri);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setErr('Copy failed — select and copy the redirect URI manually.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    if (clientId.trim().length < 6) {
      setErr('LinkedIn Client ID daalein (LinkedIn Developer app → Auth tab se copy karein).');
      return;
    }
    if (!clientSecret.trim() && !linkedin.clientSecretSaved) {
      setErr('LinkedIn Client Secret daalein (pehli baar save karne par zaroori hai).');
      return;
    }
    setBusy(true);
    try {
      const res = await api.put<{ message: string; linkedin: LinkedInIntegration }>(
        '/api/settings/integrations/linkedin',
        { clientId: clientId.trim(), clientSecret: clientSecret.trim() }
      );
      setOk(res.message || 'LinkedIn OAuth credentials saved.');
      setClientSecret('');
      onUpdated(res.linkedin);
    } catch (e: any) {
      setErr(e.message || 'Could not save LinkedIn OAuth credentials');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Saved LinkedIn Client ID & Secret remove karein? LinkedIn Connect tab tak kaam nahi karega jab tak naye credentials save na karein (jab tak server env keys na hon).'
      )
    ) {
      return;
    }
    setErr('');
    setOk('');
    setRemoving(true);
    try {
      const res = await api.delete<{ message: string; linkedin: LinkedInIntegration }>(
        '/api/settings/integrations/linkedin'
      );
      setOk(res.message || 'Saved LinkedIn credentials removed.');
      onUpdated(res.linkedin);
    } catch (e: any) {
      setErr(e.message || 'Could not remove LinkedIn credentials');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div id="linkedin-oauth-card" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Link2 className="w-4 h-4 text-sky-700" /> LinkedIn OAuth Setup — Connect LinkedIn
        </h2>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            OWNER ONLY
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              linkedin.configured
                ? 'bg-green-50 text-green-700 border-green-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {linkedin.configured
              ? linkedin.envManaged
                ? 'Configured (env)'
                : 'Configured (saved)'
              : 'Not configured'}
          </span>
        </div>
      </div>
      <p className="text-sm text-slate-600 mb-4">
        LinkedIn app ka Client ID &amp; Client Secret yahan save karein. Save karte hi{' '}
        <span className="font-medium">/social</span> par LinkedIn ka Connect button active ho jata hai — usse apna
        LinkedIn account authorize karein. Publish hamesha owner approval ke baad hi hota hai.
      </p>

      {linkedin.error && (
        <div className="mb-3 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{linkedin.error}</span>
        </div>
      )}

      {linkedin.configured ? (
        <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            LinkedIn OAuth configured{linkedin.envManaged ? ' from server env' : ' (saved encrypted)'}
            {linkedin.clientId ? (
              <>
                {' '}
                — Client ID <span className="font-mono break-all">{linkedin.clientId}</span>
              </>
            ) : null}
            {linkedin.updatedAt && !linkedin.envManaged
              ? ` · saved ${new Date(linkedin.updatedAt).toLocaleString('en-IN')}`
              : ''}
            . LinkedIn Connect is active on the{' '}
            <Link href="/social" className="underline font-medium">
              Social page
            </Link>
            .
          </span>
        </div>
      ) : (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Abhi koi LinkedIn OAuth credentials save nahi hain — isliye /social par LinkedIn “Not configured” dikhta hai
            aur Connect button active nahi hai.
          </span>
        </div>
      )}

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">LinkedIn redirect URI (Authorized redirect URL)</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 min-w-0 text-xs bg-white border border-slate-200 rounded-md px-2.5 py-2 text-slate-700 break-all">
              {linkedin.redirectUri}
            </code>
            <button
              type="button"
              onClick={copyRedirect}
              className="shrink-0 px-2.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
        <div className="text-xs text-slate-600 space-y-1.5">
          <p className="text-sm font-medium text-slate-800">Setup steps</p>
          <ol className="list-decimal pl-4 space-y-1">
            <li>
              <a
                href="https://www.linkedin.com/developers/apps"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:underline inline-flex items-center gap-0.5"
              >
                LinkedIn Developer Portal <ExternalLink className="w-3 h-3" />
              </a>{' '}
              par app kholein ya “Create app” se nayi app banayein.
            </li>
            <li>
              App ke <span className="font-medium">Auth</span> tab me upar wala redirect URI “Authorized redirect URLs
              for your app” me exact add karein.
            </li>
            <li>
              <span className="font-medium">Products</span> tab me “Share on LinkedIn” aur “Sign In with LinkedIn using
              OpenID Connect” products add karein (scopes: <code>openid</code>, <code>profile</code>,{' '}
              <code>w_member_social</code>).
            </li>
            <li>Auth tab se Client ID &amp; Client Secret copy karke neeche save karein.</li>
            <li>
              Save ke baad{' '}
              <Link href="/social" className="text-blue-600 hover:underline font-medium">
                /social
              </Link>{' '}
              par <span className="font-medium">Connect LinkedIn</span> par click karke authorize karein.
            </li>
          </ol>
        </div>
      </div>

      <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="linkedin-client-id" className="block text-sm font-medium text-slate-700 mb-1.5">
              LinkedIn Client ID
            </label>
            <input
              id="linkedin-client-id"
              type="text"
              autoComplete="off"
              placeholder="e.g. 78xxxxxxxxxx"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="linkedin-client-secret" className="block text-sm font-medium text-slate-700 mb-1.5">
              LinkedIn Client Secret
            </label>
            <input
              id="linkedin-client-secret"
              type="password"
              autoComplete="new-password"
              placeholder={
                linkedin.clientSecretSaved ? '•••••••• (saved — leave blank to keep)' : 'Primary Client Secret'
              }
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
            />
          </div>
        </div>

        {err && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{ok}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="linkedin-save-btn"
            type="submit"
            disabled={
              busy ||
              removing ||
              clientId.trim().length < 6 ||
              (!clientSecret.trim() && !linkedin.clientSecretSaved)
            }
            className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {busy ? 'Saving...' : linkedin.clientSecretSaved ? 'Update LinkedIn credentials' : 'Save LinkedIn credentials'}
          </button>
          {linkedin.configured && (
            <button
              id="linkedin-verify-btn"
              type="button"
              onClick={handleVerify}
              disabled={verifyBusy || busy || removing}
              className="px-4 py-2 rounded-md bg-sky-700 hover:bg-sky-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {verifyBusy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              {verifyBusy ? 'Checking with LinkedIn...' : 'Check LinkedIn setup'}
            </button>
          )}
          {linkedin.updatedAt && (
            <button
              id="linkedin-remove-btn"
              type="button"
              onClick={handleRemove}
              disabled={busy || removing}
              className="px-4 py-2 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {removing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Remove saved credentials
            </button>
          )}
          <Link
            href="/social"
            className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
          >
            Open Social page <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <span className="text-xs text-slate-500 inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" /> Encrypted at rest.
          </span>
        </div>
      </form>

      {verifyResult && (
        <div
          className={`mt-4 rounded-md border p-3 text-sm ${
            verifyResult.ok ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
          }`}
        >
          <p className={`font-medium flex items-start gap-1.5 ${verifyResult.ok ? 'text-green-800' : 'text-red-800'}`}>
            {verifyResult.ok ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            )}
            <span>
              {verifyResult.ok
                ? 'LinkedIn OAuth app is ready — Connect LinkedIn will work.'
                : verifyResult.error ||
                  'LinkedIn setup me kuch points baaki hain — neeche wale fix karein, phir dobara check karein.'}
            </span>
          </p>
          <ul className="mt-2 space-y-1.5">
            {verifyResult.checks.map((c, i) => (
              <li key={`${c.id}-${i}`} className="flex items-start gap-2">
                {c.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                )}
                <span className={c.ok ? 'text-green-800' : 'text-red-800'}>
                  <span className="font-medium">{c.label}:</span> {c.message}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function FalSetupCard({
  fal,
  onUpdated,
}: {
  fal: FalIntegration;
  onUpdated: (f: FalIntegration) => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    setApiKey('');
  }, [fal]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    const key = apiKey.trim();
    if (key.length < 8) {
      setErr('fal.ai API key daalein (Settings → API Keys se copy karein).');
      return;
    }
    setBusy(true);
    try {
      const res = await api.put<{ message: string; fal: FalIntegration }>('/api/settings/integrations/fal', {
        apiKey: key,
      });
      setOk(res.message || 'fal.ai API key saved.');
      setApiKey('');
      onUpdated(res.fal);
    } catch (e: any) {
      setErr(e.message || 'Could not save fal.ai API key');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Saved fal.ai API key remove karein? Image & Video Studio tab tak generate nahi kar payega jab tak naya key save na karein (jab tak server FAL_KEY env na ho).'
      )
    ) {
      return;
    }
    setErr('');
    setOk('');
    setRemoving(true);
    try {
      const res = await api.delete<{ message: string; fal: FalIntegration }>('/api/settings/integrations/fal');
      setOk(res.message || 'Saved fal.ai API key removed.');
      onUpdated(res.fal);
    } catch (e: any) {
      setErr(e.message || 'Could not remove fal.ai API key');
    } finally {
      setRemoving(false);
    }
  };

  const modelChips = [
    'Wan 2.2 · Video',
    'LTX Video · Video',
    'Nano Banana · Image',
    'Nano Banana Pro · Image',
    'Nano Banana 2 · Image',
  ];

  return (
    <div id="fal-delivery-card" className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <Video className="w-4 h-4 text-purple-600" /> AI Image &amp; Video Generation — fal.ai
        </h2>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            OWNER ONLY
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              fal.configured
                ? 'bg-green-50 text-green-700 border-green-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {fal.configured ? (fal.source === 'database' ? 'Live configured' : 'Live (env key)') : 'Not configured'}
          </span>
        </div>
      </div>
      <p className="text-sm text-slate-600 mb-4">
        Ek fal.ai API key se multi-model image aur video generation live chalti hai — Wan 2.2, LTX Video aur Nano Banana
        family. Studio me generate karke output content item se attach karein, phir owner WhatsApp approval ke baad hi
        publish hota hai.
      </p>

      {fal.configured ? (
        <div className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Live fal.ai generation ready hai
            {fal.source === 'database'
              ? ` — API key Settings me save hai (encrypted${fal.updatedAt ? `, ${new Date(fal.updatedAt).toLocaleString('en-IN')}` : ''}).`
              : ' — server FAL_KEY env use ho raha hai.'}{' '}
            Image &amp; Video Studio me ek test image/video generate karke key confirm karein.
          </span>
        </div>
      ) : (
        <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            {fal.error ||
              'Abhi koi fal.ai API key save nahi hai — AI Image & Video Studio generate nahi kar sakta. Neeche key save karein (ya server FAL_KEY set karein).'}
          </span>
        </div>
      )}

      {fal.configured && (
        <div className="mt-3 p-3 rounded-md bg-slate-50 border border-slate-200 text-slate-700 text-xs space-y-1.5">
          <p className="font-medium text-slate-800 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600" /> Video / image generate nahi ho raha?
          </p>
          <p>
            Agar API error me <span className="font-medium">“account is locked — balance exhausted”</span> aaye to API
            key valid hai lekin fal.ai wallet me balance nahi hai. fal.ai dashboard par balance top up karne ke baad
            turant generation dobara chalu ho jayegi — nayi key ki zaroorat nahi.
          </p>
          <a
            href="https://fal.ai/dashboard/billing"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-purple-700 font-medium hover:underline"
          >
            Open fal.ai Billing &amp; top up <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-1.5">
        {modelChips.map((c) => (
          <span
            key={c}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 border border-slate-200 text-xs text-slate-700"
          >
            {c.startsWith('Wan') || c.startsWith('LTX') ? (
              <Video className="w-3 h-3 text-slate-500" />
            ) : (
              <ImageIcon className="w-3 h-3 text-slate-500" />
            )}
            {c}
          </span>
        ))}
      </div>

      <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
        <div>
          <label htmlFor="fal-api-key" className="block text-sm font-medium text-slate-700 mb-1.5">
            fal.ai API Key
          </label>
          <input
            id="fal-api-key"
            type="password"
            autoComplete="new-password"
            placeholder={
              fal.source === 'database' && fal.configured
                ? '•••••••• (saved — paste a new key to replace)'
                : 'Paste fal.ai key (typically key_id:key_secret)'
            }
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
          />
          <p className="text-xs text-slate-500 mt-1">
            fal.ai dashboard → Keys se copy karein. Key encrypted save hoti hai aur API response me kabhi wapas nahi
            aati.
          </p>
        </div>

        {err && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{ok}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="fal-save-btn"
            type="submit"
            disabled={busy || removing || apiKey.trim().length < 8}
            className="px-4 py-2 rounded-md bg-purple-700 hover:bg-purple-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {busy ? 'Saving...' : fal.source === 'database' && fal.configured ? 'Replace fal.ai key' : 'Save fal.ai key'}
          </button>
          {fal.source === 'database' && (
            <button
              id="fal-remove-btn"
              type="button"
              onClick={handleRemove}
              disabled={busy || removing}
              className="px-4 py-2 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {removing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Remove saved key
            </button>
          )}
          <Link
            href="/content/generate?tab=media"
            className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4" /> Open Image &amp; Video Studio
          </Link>
          <span className="text-xs text-slate-500 inline-flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" /> Encrypted at rest.
          </span>
        </div>
      </form>
    </div>
  );
}

function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    if (newPassword.length < 8) {
      setErr('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErr('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setErr('New password must be different from your current password.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ message: string }>('/api/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setOk(res.message || 'Password changed successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (e: any) {
      setErr(e.message || 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-2">
        <KeyRound className="w-4 h-4 text-slate-600" /> Password &amp; Security
      </h2>
      <p className="text-sm text-slate-600 mb-4">
        Apna password yahan se badal sakte hain. Agar aap logged out hain aur password bhool gaye
        hain to{' '}
        <Link href="/forgot-password" className="text-blue-600 font-medium hover:underline">
          Forgot password
        </Link>{' '}
        page use karein (email reset link ya owner recovery code).
      </p>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="current-password" className="block text-sm font-medium text-slate-700 mb-1">
              Current password
            </label>
            <input
              id="current-password"
              name="current-password"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              placeholder="Current password"
            />
          </div>
          <div>
            <label htmlFor="new-password" className="block text-sm font-medium text-slate-700 mb-1">
              New password
            </label>
            <input
              id="new-password"
              name="new-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              placeholder="Min 8 characters"
            />
          </div>
          <div>
            <label htmlFor="confirm-new-password" className="block text-sm font-medium text-slate-700 mb-1">
              Confirm new password
            </label>
            <input
              id="confirm-new-password"
              name="confirm-new-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
              placeholder="Re-enter new password"
            />
          </div>
        </div>
        {err && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{ok}</span>
          </div>
        )}
        <button
          id="change-password-btn"
          type="submit"
          disabled={busy}
          className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
          {busy ? 'Updating...' : 'Change password'}
        </button>
      </form>
    </div>
  );
}

export default function SettingsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [wa, setWa] = useState<WhatsAppStatus | null>(null);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [social, setSocial] = useState<{ accounts: SocialAccount[]; configured: Record<string, boolean> } | null>(null);
  const [meta, setMeta] = useState<MetaIntegration | null>(null);
  const [whatsappSetup, setWhatsappSetup] = useState<WhatsAppIntegration | null>(null);
  const [fal, setFal] = useState<FalIntegration | null>(null);
  const [google, setGoogle] = useState<GoogleIntegration | null>(null);
  const [googleAds, setGoogleAds] = useState<GoogleAdsIntegration | null>(null);
  const [linkedin, setLinkedin] = useState<LinkedInIntegration | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [integrationsTick, setIntegrationsTick] = useState(0);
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
      setWhatsappSetup(null);
      setFal(null);
      setGoogle(null);
      setGoogleAds(null);
      setLinkedin(null);
      return;
    }
    let mounted = true;
    setMetaLoading(true);
    api
      .get<{
        meta: MetaIntegration;
        whatsapp: WhatsAppIntegration;
        fal: FalIntegration;
        google?: GoogleIntegration;
        googleAds?: GoogleAdsIntegration;
        linkedin?: LinkedInIntegration;
      }>('/api/settings/integrations')
      .then((res) => {
        if (!mounted) return;
        setMeta(res.meta);
        setWhatsappSetup(res.whatsapp);
        setFal(res.fal);
        if (res.google) setGoogle(res.google);
        if (res.googleAds) setGoogleAds(res.googleAds);
        if (res.linkedin) setLinkedin(res.linkedin);
      })
      .catch((err: any) => {
        if (mounted) setError(err.message || 'Failed to load owner integration setup status');
      })
      .finally(() => {
        if (mounted) setMetaLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [isOwner, integrationsTick]);

  const handleGoogleUpdated = (next: GoogleIntegration, ads?: GoogleAdsIntegration) => {
    setGoogle(next);
    if (ads) setGoogleAds(ads);
  };

  const handleGoogleAdsUpdated = (next: GoogleAdsIntegration) => {
    setGoogleAds((prev) => ({ ...(prev || {}), ...next }));
  };

  const handleWhatsAppUpdated = (next: WhatsAppIntegration) => {
    setWhatsappSetup(next);
    api
      .get<WhatsAppStatus>('/api/whatsapp/status')
      .then((status) => setWa(status))
      .catch(() => undefined);
  };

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
            onClick={() => {
              load();
              setIntegrationsTick((n) => n + 1);
            }}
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

            {/* Password & Security */}
            <ChangePasswordCard />

            {/* Owner WhatsApp approval */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-2">
                <MessageCircle className="w-4 h-4 text-green-600" /> Owner WhatsApp Approval Channel
              </h2>
              <p className="text-sm text-slate-600 mb-3">
                Content approval requests and lead response suggestions are sent to the owner on WhatsApp. Nothing is published or sent to leads without owner approval.
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-green-50 border border-green-200 text-green-900 text-sm font-mono">
                <Phone className="w-4 h-4" /> {wa?.ownerWhatsAppNumber || OWNER_WHATSAPP}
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

            {/* Owner WhatsApp delivery setup (Twilio / Meta) */}
            {isOwner && (
              metaLoading && !whatsappSetup ? (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Loading WhatsApp delivery setup...
                </div>
              ) : whatsappSetup ? (
                <WhatsAppSetupCard whatsapp={whatsappSetup} onUpdated={handleWhatsAppUpdated} />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Could not load WhatsApp delivery setup from the API. Use Refresh to try again.
                </div>
              )
            )}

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

            {/* Google OAuth client (YouTube + Google Ads) owner setup */}
            {isOwner && (
              metaLoading && !google ? (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Loading Google OAuth setup status...
                </div>
              ) : google ? (
                <GoogleSetupCard google={google} onUpdated={handleGoogleUpdated} />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Could not load Google OAuth setup status from the API. Use Refresh to try again.
                </div>
              )
            )}

            {/* Google Ads connection (owner-only) */}
            {isOwner && (
              metaLoading && !googleAds ? (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Loading Google Ads connection status...
                </div>
              ) : googleAds ? (
                <GoogleAdsSetupCard googleAds={googleAds} onUpdated={handleGoogleAdsUpdated} />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Could not load Google Ads setup status from the API. Use Refresh to try again.
                </div>
              )
            )}

            {/* LinkedIn OAuth app (owner-only) */}
            {isOwner && (
              metaLoading && !linkedin ? (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Loading LinkedIn OAuth setup status...
                </div>
              ) : linkedin ? (
                <LinkedInSetupCard linkedin={linkedin} onUpdated={setLinkedin} />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Could not load LinkedIn OAuth setup status from the API. Use Refresh to try again.
                </div>
              )
            )}

            {/* fal.ai image/video generation (owner-only) */}
            {isOwner && (
              metaLoading && !fal ? (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Loading fal.ai generation setup...
                </div>
              ) : fal ? (
                <FalSetupCard fal={fal} onUpdated={setFal} />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 text-sm text-slate-500">
                  Could not load fal.ai setup from the API. Use Refresh to try again.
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
