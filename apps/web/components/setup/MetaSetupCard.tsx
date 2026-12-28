'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Share2,
  ExternalLink,
  Save,
  Trash2,
  Lock,
  ShieldCheck,
  Check,
} from 'lucide-react';
import { api } from '@/lib/api';
import { MetaIntegration, MetaVerifyResult } from './types';

export default function MetaSetupCard({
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
      setErr('Enter the Meta App ID.');
      return;
    }
    if (!secret && !meta.appSecretSaved) {
      setErr('Enter the Meta App Secret.');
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
        Facebook Page and Instagram both connect through a <span className="font-medium">single Meta app</span>. As soon
        as you save the App ID &amp; App Secret here, the Connect buttons for both become active on the{' '}
        <span className="font-medium">/social</span> page.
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
            No Meta app credentials are saved yet — that is why Facebook &amp; Instagram show “Not configured” on
            /social and the Connect button is not available.
          </span>
        </div>
      )}

      {meta.configured && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm text-slate-700">
              <span className="font-medium">Last step:</span> after setting App Domains, Redirect URIs and Permissions
              in the Meta app, run a live check here.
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
                    : 'Some settings are still pending in the Meta app — fix the points below, then check again.'}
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
            <p className="font-semibold text-slate-900 mb-2">Steps to create a Meta app (one time):</p>
            <ol className="list-decimal pl-5 space-y-2 text-slate-700">
              <li>
                Open{' '}
                <a
                  href="https://developers.facebook.com/apps/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 font-medium hover:underline inline-flex items-center gap-0.5"
                >
                  developers.facebook.com/apps <ExternalLink className="w-3 h-3" />
                </a>{' '}
                → <span className="font-medium">Create App</span> → choose app type{' '}
                <span className="font-medium">Business</span> (or Other → Business).
              </li>
              <li>
                From App → <span className="font-medium">App Settings → Basic</span>, copy the{' '}
                <span className="font-medium">App ID</span> and <span className="font-medium">App Secret</span>. On the
                same page, add <code>riteshe-api.vercel.app</code> under{' '}
                <span className="font-medium">App Domains</span> and click{' '}
                <span className="font-medium">Save changes</span>.
              </li>
              <li>
                Add the <span className="font-medium">Facebook Login for Business</span> (or Facebook Login) product to
                the app → in its <span className="font-medium">Settings</span>, turn ON{' '}
                <span className="font-medium">Client OAuth Login</span> +{' '}
                <span className="font-medium">Web OAuth Login</span>, and add these two exact URLs under{' '}
                <span className="font-medium">Valid OAuth Redirect URIs</span>:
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
                Under <span className="font-medium">Permissions</span> (use case / App Review → Permissions and
                Features), add/enable these 5: <code>pages_show_list</code>, <code>pages_read_engagement</code>,{' '}
                <code>pages_manage_posts</code>, <code>instagram_basic</code>, <code>instagram_content_publish</code>.
              </li>
              <li>
                <span className="font-medium">App mode:</span> In Development mode, only the app&apos;s Admin /
                Developer / Tester can log in — keep your Facebook account added to the app roles (or switch the app to
                Live). Keep a Facebook Page and its linked{' '}
                <span className="font-medium">Instagram Professional/Business</span> account ready.
              </li>
              <li>
                Save the credentials below → click <span className="font-medium">Check Meta setup</span> → once
                everything is green, click <span className="font-medium">Connect Facebook</span> on{' '}
                <Link href="/social" className="text-blue-600 font-medium hover:underline">
                  /social
                </Link>
                .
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
                    Secret already saved (hidden). If you only want to change the App ID, leave the secret blank.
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
