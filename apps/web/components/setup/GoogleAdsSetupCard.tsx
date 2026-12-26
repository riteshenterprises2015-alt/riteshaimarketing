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
  Link2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { GoogleAdsIntegration, GoogleIntegration } from './types';

function formatCustomerIdInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return raw;
}

export default function GoogleAdsSetupCard({
  googleAds,
  onUpdated,
  returnTo = '/social',
}: {
  googleAds: GoogleAdsIntegration;
  onUpdated: (ads: GoogleAdsIntegration, google?: GoogleIntegration) => void;
  returnTo?: '/social' | '/ads';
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
      const qs = returnTo && returnTo !== '/ads' ? `?returnTo=${encodeURIComponent(returnTo)}` : '';
      const res = await api.get<{ authUrl: string; redirectUri?: string }>(`/api/ads/google/oauth/start${qs}`);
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
                : 'Save Google OAuth Client ID & Client Secret first (Social → Setup & Keys → Google OAuth Setup)'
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
