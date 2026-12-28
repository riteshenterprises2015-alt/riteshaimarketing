'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, ShieldAlert, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { api } from '@/lib/api';
import { setToken, setUser } from '@/lib/auth';

// Very common webmail typos (e.g. gamil.com instead of gmail.com).
// Purely a client-side helpful suggestion — the server still validates the email.
const DOMAIN_TYPOS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmali.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmailcom': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhaoo.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
};

function suggestEmailFix(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  const at = email.lastIndexOf('@');
  if (at <= 0) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).replace(/\.+$/, '');
  const fixed = DOMAIN_TYPOS[domain];
  return fixed ? `${local}@${fixed}` : null;
}

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [nextPath, setNextPath] = useState('/social');
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('registered') === '1') {
      setNotice('Account created successfully. Please sign in with your new credentials.');
    }
    if (params.get('reset') === '1') {
      setNotice('Password updated successfully. Please sign in with your new password.');
    }
    const prefill = params.get('email');
    if (prefill) setEmail(prefill);
    const next = params.get('next');
    if (next && next.startsWith('/') && !next.startsWith('//')) setNextPath(next);
  }, []);

  const trimmedEmail = email.trim();
  const typoSuggestion = suggestEmailFix(email);
  const forgotHref = trimmedEmail
    ? `/forgot-password?email=${encodeURIComponent(trimmedEmail)}`
    : '/forgot-password';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await api.post('/api/auth/login', { email: trimmedEmail, password });
      setToken(data.accessToken);
      setUser(data.user);
      router.replace(nextPath || '/social');
    } catch (err: any) {
      const status = Number(err?.status || 0);
      if (status === 401) {
        setError(
          'Invalid email or password. Please check the spelling of your email (for example gmail.com, not gamil.com) and your password, then try again.'
        );
      } else if (status === 404) {
        setError('Login service is not reachable right now. Please try again in a moment.');
      } else {
        setError(err?.message || 'Login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-4 py-12">
      <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-60" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-indigo-600/30 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 -right-20 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-3xl border border-white/10 bg-white shadow-2xl md:grid-cols-[1.05fr_1fr]">
        {/* Brand panel */}
        <div className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-indigo-800 p-8 text-white md:flex md:flex-col md:justify-between">
          <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-50" aria-hidden="true" />
          <div className="relative">
            <Link href="/" className="inline-flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 font-display text-lg font-extrabold backdrop-blur">
                R
              </span>
              <div className="leading-tight">
                <p className="font-display text-sm font-bold">Ritesh Enterprises</p>
                <p className="text-[11px] font-medium text-indigo-100/80">AI Marketing Platform</p>
              </div>
            </Link>

            <h2 className="mt-10 font-display text-3xl font-extrabold leading-tight">
              Content, approval aur publishing — ek hi jagah.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-indigo-100/85">
              Facebook aur Instagram publishing, manual WhatsApp approvals aur live analytics — sab owner approval ke
              saath.
            </p>
          </div>

          <div className="relative mt-10 space-y-2.5 text-xs font-medium text-indigo-50">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 backdrop-blur">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-200" /> Owner-approved publishing only
            </p>
            <p className="flex items-center gap-2 text-indigo-100/80">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> Real data — no fake numbers
            </p>
          </div>
        </div>

        {/* Form panel */}
        <div className="bg-white p-7 sm:p-9">
          <div className="mb-7">
            <span className="eyebrow">Welcome back</span>
            <h1 className="page-title mt-1">Sign in</h1>
            <p className="mt-1 text-sm text-slate-500">Ritesh Enterprises — AI Marketing Platform</p>
          </div>

          {notice && (
            <div className="alert-success mb-5" role="status">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div role="alert" className="alert-error mb-5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="label">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="input pl-10"
                  placeholder="you@ritesheenterprises.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {typoSuggestion && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <span>
                    Did you mean <span className="font-semibold">{typoSuggestion}</span>?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(typoSuggestion);
                      setError('');
                    }}
                    className="shrink-0 font-semibold text-brand-700 hover:underline"
                  >
                    Use this
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <Link href={forgotHref} className="text-xs font-semibold text-brand-600 hover:text-brand-700">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  className="input pl-10 pr-10"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn-primary mt-1 w-full py-3">
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            First time here?{' '}
            <Link href="/register" className="font-semibold text-brand-600 hover:text-brand-700">
              Create account
            </Link>
          </p>
          <p className="mt-2 text-center text-xs text-slate-400">
            <Link href="/" className="transition hover:text-slate-600">
              ← Back to home
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
