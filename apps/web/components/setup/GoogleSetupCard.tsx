'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Save,
  Trash2,
  Lock,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
} from 'lucide-react';
import { api } from '@/lib/api';
import { GoogleIntegration, GoogleAdsIntegration, GoogleVerifyResult } from './types';

export default function GoogleSetupCard({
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
      setErr('Enter the Google OAuth Client ID (Google Cloud Console → Credentials → OAuth 2.0 Client IDs).');
      return;
    }
    if (!clientSecret.trim() && !google.clientSecretSaved) {
      setErr('Enter the Google OAuth Client Secret (required when saving for the first time).');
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
        'Remove the saved Google OAuth Client ID & Secret? YouTube and Google Ads connect will not work until you save new credentials (unless server env keys are set).'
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
        A single Google Cloud OAuth Client (Web application) is used for both YouTube Connect and Google Ads Connect.
        As soon as you save the Client ID &amp; Client Secret here, the YouTube Connect button becomes active on{' '}
        <span className="font-medium">/social</span> and Google Ads can be connected from{' '}
        <span className="font-medium">/ads</span>.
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
            No Google OAuth credentials are saved yet — that is why YouTube shows “Not configured” on /social and the
            Connect Google Ads button is not shown on /ads.
          </span>
        </div>
      )}

      {/* Redirect URIs to whitelist */}
      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
        <p className="text-sm font-medium text-slate-800">
          In Google Cloud Console → Credentials → OAuth 2.0 Client ID (Web application) → Authorized redirect URIs, add
          these exact URIs:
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
          In the same Google Cloud project, enable <span className="font-medium">YouTube Data API v3</span> and (for
          Google Ads) <span className="font-medium">Google Ads API</span>. If the OAuth consent screen is in “Testing”
          mode, add your Google account under Test users. Details:{' '}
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
                : verifyResult.error || 'Some points are still pending in the Google setup — fix the ones below, then check again.'}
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
