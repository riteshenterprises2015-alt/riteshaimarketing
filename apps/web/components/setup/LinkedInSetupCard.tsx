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
  Copy,
  Link2,
  Check,
} from 'lucide-react';
import { api } from '@/lib/api';
import { LinkedInIntegration, LinkedInVerifyResult } from './types';

export default function LinkedInSetupCard({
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
