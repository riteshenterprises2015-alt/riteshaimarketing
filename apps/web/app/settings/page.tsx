'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Shield,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Share2,
  Bot,
  User as UserIcon,
  ExternalLink,
  Save,
  Trash2,
  Lock,
  KeyRound,
  Video,
  Image as ImageIcon,
  Sparkles,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import { api } from '@/lib/api';

function BusinessProfileSkeleton() {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 animate-pulse" aria-busy="true">
      <span className="sr-only">Loading Business Profile...</span>
      <div className="h-5 w-52 bg-slate-200 rounded" />
      <div className="h-3 w-80 max-w-full bg-slate-100 rounded mt-3" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
        <div className="h-10 bg-slate-100 rounded" />
        <div className="h-10 bg-slate-100 rounded" />
        <div className="h-10 bg-slate-100 rounded" />
        <div className="h-10 bg-slate-100 rounded" />
      </div>
    </div>
  );
}

// Business Profile editor is a large owner form; load it as its own chunk so
// the rest of Settings renders immediately.
const BusinessProfileCard = dynamic(() => import('./BusinessProfileCard'), {
  ssr: false,
  loading: () => <BusinessProfileSkeleton />,
});

interface Me {
  id: string;
  email: string;
  fullName: string;
  role: string;
  phone?: string | null;
  isActive: boolean;
}

interface FalIntegration {
  configured: boolean;
  source: 'database' | 'environment' | 'none';
  updatedAt: string | null;
  error: string | null;
}

interface AiStatus {
  provider: string;
  model?: string;
  mock: boolean;
  configured: boolean;
  message?: string;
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
      setErr('fal.ai API key daalein (fal.ai dashboard → Keys se copy karein).');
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
            className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 text-sm font-medium inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 text-amber-600" /> Image &amp; Video Studio
            <span className="px-1.5 py-0 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-semibold uppercase">
              Coming Soon
            </span>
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
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [fal, setFal] = useState<FalIntegration | null>(null);
  const [falLoading, setFalLoading] = useState(false);
  const [integrationsTick, setIntegrationsTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [meRes, aiRes] = await Promise.all([
        api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as any })),
        api.get<AiStatus>('/api/ai/status').catch(() => null),
      ]);
      setMe(meRes?.user || null);
      setAi(aiRes);
    } catch (err: any) {
      setError(err.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // BusinessProfileCard is lazy-loaded; retry the #business-profile hash
  // scroll briefly until the card has mounted.
  useEffect(() => {
    if (loading) return;
    const hash = window.location.hash.replace('#', '');
    if (!hash) return;
    let attempts = 0;
    let timer: number | undefined;
    const scroll = () => {
      const el = document.getElementById(hash);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      }
      return false;
    };
    const first = window.setTimeout(() => {
      if (scroll()) return;
      timer = window.setInterval(() => {
        attempts += 1;
        if (scroll() || attempts >= 30) {
          if (timer) window.clearInterval(timer);
        }
      }, 100);
    }, 100);
    return () => {
      window.clearTimeout(first);
      if (timer) window.clearInterval(timer);
    };
  }, [loading]);

  const isOwner = !!me && String(me.role).toUpperCase() === 'OWNER';

  useEffect(() => {
    if (!isOwner) {
      setFal(null);
      return;
    }
    let mounted = true;
    setFalLoading(true);
    api
      .get<{ fal: FalIntegration }>('/api/settings/integrations')
      .then((res) => {
        if (mounted) setFal(res.fal);
      })
      .catch((err: any) => {
        if (mounted) setError(err.message || 'Failed to load owner integration setup status');
      })
      .finally(() => {
        if (mounted) setFalLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [isOwner, integrationsTick]);

  const Badge = ({ ok, okText, warnText }: { ok: boolean; okText: string; warnText: string }) => (
    <span
      className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
        ok ? 'bg-green-50 text-green-700 border-green-200' : 'bg-amber-50 text-amber-800 border-amber-200'
      }`}
    >
      {ok ? okText : warnText}
    </span>
  );

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-6 h-6 text-slate-700" /> Settings &amp; Account
            </h1>
            <p className="text-slate-600 mt-1">
              Your profile, Business Profile (AI knowledge base), password, AI status aur fal.ai generation setup.
              AI Generator aur Gemini API abhi <strong>Coming Soon</strong> hain — aapki saved Gemini API key safe hai.
              Social accounts, Google Ads, WhatsApp aur OAuth keys{' '}
              <Link href="/social" className="font-medium text-blue-600 hover:underline">Social</Link> page par manage
              hote hain (LinkedIn aur WhatsApp auto connection bhi Coming Soon hain; manual WhatsApp approval active
              hai).
            </p>
          </div>
          <button
            onClick={() => {
              load();
              setIntegrationsTick((n) => n + 1);
            }}
            disabled={loading}
            className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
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
                <p className="text-sm text-slate-500">Could not load your profile. Please refresh the page.</p>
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

            {/* Business Profile / AI knowledge base */}
            <BusinessProfileCard isOwner={isOwner} />

            {/* Where connections live now */}
            <div className="bg-white rounded-xl border border-blue-200 shadow-sm p-6">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="max-w-2xl">
                  <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 mb-2">
                    <Share2 className="w-4 h-4 text-blue-600" /> Social &amp; WhatsApp Connections
                  </h2>
                  <p className="text-sm text-slate-600">
                    Facebook Page, Instagram, YouTube, Google Ads, LinkedIn aur WhatsApp Approval Delivery ki saari
                    connections ab ek hi jagah — <span className="font-medium">Social</span> page par milti hain.
                    Owner OAuth keys (Meta app, Google OAuth, LinkedIn, WhatsApp) bhi wahi se save hoti hain.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/social"
                    className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center gap-1.5"
                  >
                    Open Social Connections <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    href="/help"
                    className="px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium inline-flex items-center gap-1.5"
                  >
                    <BookOpen className="w-4 h-4" /> Help &amp; Screenshots
                  </Link>
                </div>
              </div>
            </div>

            {/* Password & Security */}
            <ChangePasswordCard />

            {/* fal.ai image/video generation (owner-only) */}
            {isOwner && (
              falLoading && !fal ? (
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
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
                  <Bot className="w-4 h-4 text-slate-600" /> AI Content Generator
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                    Coming Soon
                  </span>
                </h2>
                {ai ? <Badge ok={!ai.mock && ai.configured} okText="Live AI" warnText={ai.mock ? 'MOCK AI mode' : 'Not configured'} /> : <Badge ok={false} okText="" warnText="Unknown" />}
              </div>
              {ai ? (
                <p className="text-sm text-slate-600">
                  Provider:{' '}
                  <span className="font-medium">
                    {ai.provider === 'gemini'
                      ? 'Google Gemini'
                      : ai.provider === 'nemotron'
                        ? 'NVIDIA Nemotron'
                        : ai.provider}
                  </span>
                  {ai.model ? <> · Model: <span className="font-medium">{ai.model}</span></> : null}
                  {ai.message ? <> · {ai.message}</> : null}
                </p>
              ) : (
                <p className="text-sm text-slate-600">AI status endpoint did not respond.</p>
              )}
              <p className="text-xs text-slate-500 mt-2">
                MOCK mode generates simulated suggestions for development. AI output must still be approved by the owner before publishing.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  href="/content/generate"
                  className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" /> AI Generator
                  <span className="px-1.5 py-0 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-semibold uppercase">
                    Coming Soon
                  </span>
                </Link>
                <Link
                  href="/social?tab=setup#gemini-connection-card"
                  className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Bot className="w-3.5 h-3.5" /> Gemini Connection — saved key safe
                </Link>
                <Link
                  href="/content/generate?tab=media"
                  className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> Image &amp; Video Studio
                  <span className="px-1.5 py-0 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-semibold uppercase">
                    Coming Soon
                  </span>
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
