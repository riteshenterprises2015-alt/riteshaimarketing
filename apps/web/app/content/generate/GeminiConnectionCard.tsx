'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '@/lib/api';

export interface GeminiSummary {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  updatedAt: string | null;
  error: string | null;
  textModel: string;
  imageModel: string;
  textModels: { id: string; label: string; description: string }[];
}

interface AiStatusResponse {
  gemini?: GeminiSummary;
}

interface VerifyCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

interface VerifyResult {
  ok: boolean;
  keyValid: boolean;
  checks: VerifyCheck[];
  message?: string;
  error?: string;
  source?: 'database' | 'environment' | 'none';
  textModel?: string;
  imageModel?: string;
}

const GEMINI_KEY_URL = 'https://aistudio.google.com/app/apikey';

/**
 * Google Gemini API connection card (Social → Setup & Keys).
 *
 * The owner can paste / replace / remove the Gemini API key here (stored
 * encrypted on the server and never returned by the API) and verify it live
 * against Google. The same key powers AI Generator text and Gemini image
 * generation; non-owners see a read-only status line.
 */
export default function GeminiConnectionCard({
  onChanged,
  className = '',
}: {
  onChanged?: () => void;
  className?: string;
}) {
  const [isOwner, setIsOwner] = useState(false);
  const [gemini, setGemini] = useState<GeminiSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [verify, setVerify] = useState<VerifyResult | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [meRes, statusRes] = await Promise.all([
        api.get<{ user?: { role?: string } }>('/api/auth/me').catch(() => null),
        api.get<AiStatusResponse>('/api/ai/status'),
      ]);
      const owner = String(meRes?.user?.role || '').toUpperCase() === 'OWNER';
      setIsOwner(owner);
      const summary = statusRes?.gemini || null;
      setGemini(summary);
      if (summary && !summary.configured && owner) setShowForm(true);
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load Google Gemini connection status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runVerify = async (quiet = false) => {
    setVerifying(true);
    if (!quiet) {
      setErr('');
      setOk('');
    }
    try {
      const res = await api.post<VerifyResult>('/api/settings/integrations/gemini/verify');
      setVerify(res);
      if (res.ok) {
        setOk(res.message || 'Google Gemini connection verified.');
        setErr('');
      } else {
        setErr(res.message || res.error || 'Google Gemini connection could not be verified.');
        setOk('');
      }
    } catch (e: any) {
      setVerify(null);
      setErr(e?.message || 'Could not verify Google Gemini connection.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setOk('');
    setVerify(null);
    const key = apiKey.trim().replace(/^["']|["']$/g, '').trim();
    if (key.length < 10) {
      setErr('Paste the Gemini API key (copy it from Google AI Studio → Get API key).');
      return;
    }
    if (/\s/.test(key)) {
      setErr('The Gemini API key must not contain spaces or line breaks.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.put<{ message: string; gemini: GeminiSummary }>('/api/settings/integrations/gemini', {
        apiKey: key,
      });
      setApiKey('');
      setGemini(res.gemini);
      setShowForm(false);
      setOk(res.message || 'Gemini API key saved (encrypted).');
      onChanged?.();
      // Auto-verify the freshly saved key against Google.
      await runVerify(true);
    } catch (e: any) {
      setErr(e?.message || 'Could not save Gemini API key.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    if (
      !window.confirm(
        'Remove the saved Gemini API key? Text and image generation will not work through Gemini until you save a new key (unless a server GEMINI_API_KEY env is set).'
      )
    ) {
      return;
    }
    setErr('');
    setOk('');
    setVerify(null);
    setRemoving(true);
    try {
      const res = await api.delete<{ message: string; gemini: GeminiSummary }>('/api/settings/integrations/gemini');
      setGemini(res.gemini);
      setOk(res.message || 'Saved Gemini API key removed.');
      onChanged?.();
    } catch (e: any) {
      setErr(e?.message || 'Could not remove Gemini API key.');
    } finally {
      setRemoving(false);
    }
  };

  if (loading) {
    return (
      <div id="gemini-connection-card" className={`bg-white rounded-xl border border-slate-200 shadow-sm p-4 text-sm text-slate-500 flex items-center gap-2 ${className}`}>
        <RefreshCw className="w-4 h-4 animate-spin" /> Checking Google Gemini connection...
      </div>
    );
  }

  if (loadError || !gemini) {
    return (
      <div id="gemini-connection-card" className={`bg-white rounded-xl border border-slate-200 shadow-sm p-4 ${className}`}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <p className="text-sm font-medium text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" /> Google Gemini API Connection
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
        <p className="text-xs text-red-700 mt-2 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          {loadError || 'Could not load the Google Gemini connection status.'}
        </p>
      </div>
    );
  }

  const connected = gemini.configured;
  const savedInApp = connected && gemini.source === 'database';
  const keyUrl = GEMINI_KEY_URL;

  return (
    <div
      id="gemini-connection-card"
      data-gemini-configured={connected ? 'true' : 'false'}
      data-gemini-source={gemini.source}
      className={`bg-white rounded-xl border shadow-sm ${connected ? 'border-emerald-200' : 'border-amber-200'} ${className}`}
    >
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 shrink-0" /> Google Gemini API Connection
              <span className="text-[11px] font-normal text-slate-500">
                (Text Generator + Image Generation)
              </span>
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              A single Gemini API key generates both text (hooks, scripts, captions, hashtags) and images (Nano Banana
              models). The key is saved encrypted and is never returned in API responses.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isOwner && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                OWNER ONLY
              </span>
            )}
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-medium border inline-flex items-center gap-1 ${
                connected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {connected ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              {connected ? (savedInApp ? 'Connected (saved key)' : 'Connected (env key)') : 'Not connected'}
            </span>
          </div>
        </div>

        <div
          className={`mt-3 p-3 rounded-md border text-xs sm:text-sm flex items-start gap-2 ${
            connected
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {connected ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <div className="min-w-0 space-y-1">
            {connected ? (
              <>
                <p>
                  <span className="font-medium">Google Gemini connected</span>{' '}
                  {savedInApp
                    ? `— key is saved in Social → Setup & Keys (encrypted${
                        gemini.updatedAt ? `, ${new Date(gemini.updatedAt).toLocaleString('en-IN')}` : ''
                      }).`
                    : '— the server GEMINI_API_KEY env is being used.'}
                </p>
                <p className="text-[11px] sm:text-xs text-emerald-800/90 break-words">
                  Text model: <span className="font-mono">{gemini.textModel}</span> · Image model:{' '}
                  <span className="font-mono">{gemini.imageModel}</span>
                </p>
              </>
            ) : (
              <p>
                {gemini.error ||
                  (isOwner
                    ? 'The Gemini API key is not saved. Paste a key below and click Save — text and image generation will go live with that key (until another env text provider is set, text will stay in MOCK mode).'
                    : 'The Gemini API key is not saved yet. The owner can paste the key in Social → Setup & Keys to connect.')}
              </p>
            )}
          </div>
        </div>

        {/* Owner actions / form */}
        {isOwner && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                id="gemini-toggle-form-btn"
                type="button"
                onClick={() => {
                  setShowForm((v) => !v);
                  setErr('');
                  setOk('');
                }}
                className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {showForm
                  ? 'Hide key form'
                  : savedInApp
                    ? 'Replace Gemini key'
                    : connected
                      ? 'Save key here (override env)'
                      : 'Add Gemini API key'}
              </button>
              {connected && (
                <button
                  id="gemini-verify-btn"
                  type="button"
                  onClick={() => void runVerify()}
                  disabled={verifying || busy || removing}
                  className="px-3 py-1.5 rounded-md border border-blue-200 bg-blue-50 text-blue-800 text-xs font-medium hover:bg-blue-100 inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {verifying ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                  {verifying ? 'Verifying...' : 'Verify connection'}
                </button>
              )}
              {savedInApp && (
                <button
                  id="gemini-remove-btn"
                  type="button"
                  onClick={() => void handleRemove()}
                  disabled={busy || removing || verifying}
                  className="px-3 py-1.5 rounded-md border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100 inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {removing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  Remove saved key
                </button>
              )}
              <a
                href={keyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1"
              >
                Get a Gemini API key in Google AI Studio <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {showForm && (
              <form onSubmit={handleSave} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5" noValidate>
                <label htmlFor="gemini-api-key" className="block text-xs font-medium text-slate-700">
                  Gemini API Key
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="gemini-api-key"
                    type="password"
                    autoComplete="new-password"
                    spellCheck={false}
                    placeholder={
                      savedInApp || connected
                        ? '•••••••• (saved — paste a new key to replace)'
                        : 'Paste Gemini API key (starts with AIza...)'
                    }
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition font-mono text-sm"
                  />
                  <button
                    id="gemini-save-btn"
                    type="submit"
                    disabled={busy || verifying || removing || apiKey.trim().length < 10}
                    className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    {busy ? 'Saving...' : 'Save & verify'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Copy the key from Google AI Studio → Get API key. As soon as you save it, we verify it live with
                  Google (using the API key, a short text prompt and generating a small image). If Google returns a
                  &quot;limit 0 / Free Tier&quot; quota error for images, billing must be enabled on that key&apos;s
                  Google Cloud / AI Studio project.
                </p>
              </form>
            )}

            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <Lock className="w-3 h-3" /> Encrypted at rest · overrides server GEMINI_API_KEY env
            </p>
          </div>
        )}

        {!isOwner && (
          <p className="mt-3 text-xs text-slate-500">
            The owner manages the Gemini connection from Social → Setup &amp; Keys. You can generate text and images
            once the connection is live.
          </p>
        )}

        {err && (
          <div role="alert" className="mt-3 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="break-words">{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="mt-3 p-3 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="break-words">{ok}</span>
          </div>
        )}

        {verify && (
          <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-800 mb-2 flex items-center gap-1.5">
              {verify.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : verify.checks.some((c) => c.ok) ? (
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-red-600" />
              )}
              Live verification {verify.ok ? 'passed' : verify.checks.some((c) => c.ok) ? 'partial — some checks failed' : 'failed'}
            </p>
            <ul className="space-y-1.5">
              {verify.checks.map((c) => (
                <li key={c.id} className="text-xs flex items-start gap-1.5">
                  {c.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-600 mt-0.5 shrink-0" />
                  )}
                  <span className="text-slate-700">
                    <span className="font-medium">{c.label}:</span> {c.detail}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
