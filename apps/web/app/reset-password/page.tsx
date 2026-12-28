'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, KeyRound, AlertCircle, CheckCircle2, ArrowLeft, RefreshCw, Eye, EyeOff } from 'lucide-react';
import { api } from '@/lib/api';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [tokenChecked, setTokenChecked] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken((params.get('token') || '').trim());
    setTokenChecked(true);
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!done) return;
    redirectTimer.current = setTimeout(() => {
      router.replace('/login?reset=1');
    }, 1800);
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, [done, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/api/auth/reset-password', { token, password });
      setDone(true);
    } catch (err: any) {
      setError(err?.message || 'Could not reset the password. The link may have expired.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center overflow-hidden bg-slate-950 px-4 py-12">
      <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-60" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-indigo-600/30 blur-3xl"
        aria-hidden="true"
      />
      <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-white p-7 shadow-2xl sm:p-8">
        <div className="mb-7 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-brand">
            <KeyRound className="w-6 h-6 text-white" />
          </div>
          <span className="eyebrow">Account security</span>
          <h1 className="page-title mt-1">Set a new password</h1>
          <p className="mt-1 text-sm text-slate-500">Ritesh Enterprises — AI Marketing Platform</p>
        </div>

        {tokenChecked && !token ? (
          <div>
            <div
              role="alert"
              className="p-4 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">This reset link is missing its token.</p>
                <p className="mt-1">
                  Please open the full link from your email, or request a fresh reset link.
                </p>
              </div>
            </div>
            <Link
              href="/forgot-password"
              className="btn-primary mt-4 w-full py-3"
            >
              Request a new reset link
            </Link>
          </div>
        ) : done ? (
          <div>
            <div className="p-4 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">Password updated successfully.</p>
                <p className="mt-1">
                  Taking you to the sign-in page... You can now sign in with your new password.
                </p>
              </div>
            </div>
            <Link
              href="/login?reset=1"
              className="btn-primary mt-4 w-full py-3"
            >
              Go to Sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="reset-password" className="label">
                New password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                <input
                  id="reset-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="input pl-10 pr-10"
                  placeholder="Min 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reset-confirm" className="label">
                Confirm new password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                <input
                  id="reset-confirm"
                  name="confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="input pl-10 pr-4"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <span>{error}</span>
                  <div className="mt-1.5">
                    <Link href="/forgot-password" className="font-medium text-blue-700 hover:underline">
                      Request a new reset link
                    </Link>
                  </div>
                </div>
              </div>
            )}

            <button
              id="reset-submit"
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Updating password...
                </>
              ) : (
                'Update password'
              )}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-slate-600">
          <Link href="/login" className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
