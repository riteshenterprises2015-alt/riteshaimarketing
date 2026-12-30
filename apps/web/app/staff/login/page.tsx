'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, Briefcase, Eye, EyeOff, Lock, User } from 'lucide-react';
import { getStaffToken, staffLogin } from '@/lib/staff-api';

export default function StaffLoginPage() {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (getStaffToken()) router.replace('/staff');
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!userId.trim() || !password) {
      setError('Enter your User ID and password.');
      return;
    }
    setLoading(true);
    try {
      await staffLogin(userId.trim(), password);
      router.replace('/staff');
    } catch (err: any) {
      setError(err?.message || 'Login failed. Please check your User ID and password.');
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
      <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-white p-7 shadow-2xl sm:p-9">
        <div className="mb-6">
          <span className="eyebrow">Staff Portal</span>
          <h1 className="page-title mt-1 flex items-center gap-2">
            <Briefcase className="h-6 w-6 text-indigo-600" /> Staff Login
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in with the User ID and password given by your owner in Staff Master to see and complete your assigned
            work.
          </p>
        </div>

        {error ? (
          <div role="alert" className="alert-error mb-5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="staff-login-user" className="label">
              User ID
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="staff-login-user"
                data-testid="staff-login-user"
                name="userId"
                type="text"
                autoComplete="username"
                className="input pl-10"
                placeholder="e.g. rahul01"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="staff-login-password" className="label">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="staff-login-password"
                data-testid="staff-login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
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

          <button
            type="submit"
            disabled={loading}
            className="btn-primary mt-1 w-full py-3"
            data-testid="staff-login-submit"
          >
            {loading ? 'Signing in...' : 'Sign in to Staff Portal'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-500">
          Owner or admin?{' '}
          <Link href="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">
            Sign in here
          </Link>
        </p>
      </div>
    </div>
  );
}
