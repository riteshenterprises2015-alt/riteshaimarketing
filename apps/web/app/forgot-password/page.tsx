'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  KeyRound,
  Mail,
  Lock,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  RefreshCw,
  Eye,
  EyeOff,
} from 'lucide-react';
import { api } from '@/lib/api';

interface ResetStatus {
  emailConfigured: boolean;
  emailProvider?: string;
  recoveryCodeEnabled: boolean;
  resetTtlMinutes?: number;
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [status, setStatus] = useState<ResetStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [statusLoading, setStatusLoading] = useState(true);
  const [mode, setMode] = useState<'email' | 'recovery'>('email');

  const [email, setEmail] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailResult, setEmailResult] = useState<{
    delivery: string;
    emailConfigured: boolean;
    message: string;
  } | null>(null);

  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [recovered, setRecovered] = useState(false);
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadStatus = async () => {
    setStatusLoading(true);
    setStatusError('');
    try {
      const res = await api.get<ResetStatus>('/api/auth/password-reset/status');
      setStatus(res);
      setMode(res.emailConfigured ? 'email' : res.recoveryCodeEnabled ? 'recovery' : 'email');
    } catch (err: any) {
      setStatusError(err?.message || 'Could not load password reset options.');
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const prefill = params.get('email');
    if (prefill) setEmail(prefill);
    loadStatus();
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!recovered) return;
    redirectTimer.current = setTimeout(() => {
      router.replace(`/login?reset=1&email=${encodeURIComponent(email.trim())}`);
    }, 1800);
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recovered]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailResult(null);
    setEmailBusy(true);
    try {
      const res = await api.post<{
        delivery: string;
        emailConfigured: boolean;
        message: string;
      }>('/api/auth/forgot-password', { email: email.trim() });
      setEmailResult(res);
    } catch (err: any) {
      setEmailError(err?.message || 'Could not request a password reset.');
    } finally {
      setEmailBusy(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError('');
    if (newPassword.length < 8) {
      setRecoveryError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setRecoveryError('New passwords do not match.');
      return;
    }
    setRecoveryBusy(true);
    try {
      await api.post('/api/auth/reset-password/recovery', {
        email: email.trim(),
        recovery_code: recoveryCode.trim(),
        new_password: newPassword,
      });
      setRecovered(true);
    } catch (err: any) {
      setRecoveryError(err?.message || 'Could not reset the password.');
    } finally {
      setRecoveryBusy(false);
    }
  };

  const bothOptions = !!status?.emailConfigured && !!status?.recoveryCodeEnabled;
  const neitherConfigured =
    !!status && !status.emailConfigured && !status.recoveryCodeEnabled;

  return (
    <div className="relative min-h-screen flex items-center justify-center overflow-hidden bg-slate-950 px-4 py-12">
      <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-60" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-indigo-600/30 blur-3xl"
        aria-hidden="true"
      />
      <div className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-white p-7 shadow-2xl sm:p-8">
        <div className="mb-7 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-brand">
            <KeyRound className="w-6 h-6 text-white" />
          </div>
          <span className="eyebrow">Account recovery</span>
          <h1 className="page-title mt-1">Forgot password</h1>
          <p className="mt-1 text-sm text-slate-500">Reset your Ritesh AI Marketing account password</p>
        </div>

        {statusLoading ? (
          <div className="py-6 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" /> Checking available reset options...
          </div>
        ) : statusError ? (
          <div>
            <div
              role="alert"
              className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{statusError}</span>
            </div>
            <button
              type="button"
              onClick={loadStatus}
              className="btn-secondary w-full"
            >
              <RefreshCw className="w-4 h-4" /> Try again
            </button>
          </div>
        ) : neitherConfigured ? (
          <div className="p-4 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">Password reset is not available yet.</p>
              <p className="mt-1 text-amber-800">
                Email delivery and the owner recovery code are not set up yet. Please contact the
                owner/admin to enable password recovery.
              </p>
            </div>
          </div>
        ) : recovered ? (
          <div>
            <div className="p-4 rounded-md bg-green-50 border border-green-200 text-green-800 text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">Password updated successfully.</p>
                <p className="mt-1">
                  Taking you to the sign-in page... If it does not open automatically, use the
                  button below.
                </p>
              </div>
            </div>
            <Link
              href={`/login?reset=1&email=${encodeURIComponent(email.trim())}`}
              className="btn-primary mt-4 w-full py-3"
            >
              Go to Sign in
            </Link>
          </div>
        ) : (
          <>
            {bothOptions && (
              <div className="mb-5 grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  id="tab-email-reset"
                  onClick={() => setMode('email')}
                  className={`py-2 px-3 rounded-md text-sm font-medium transition ${
                    mode === 'email'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Email reset link
                </button>
                <button
                  type="button"
                  id="tab-recovery-reset"
                  onClick={() => setMode('recovery')}
                  className={`py-2 px-3 rounded-md text-sm font-medium transition ${
                    mode === 'recovery'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Recovery code
                </button>
              </div>
            )}

            {mode === 'email' && status?.emailConfigured && (
              <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
                <p className="text-sm text-slate-600">
                  Apna account email daalein — hum ek one-time reset link bhejenge (valid for{' '}
                  {status.resetTtlMinutes || 30} minutes).
                </p>
                <div>
                  <label htmlFor="forgot-email" className="label">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                    <input
                      id="forgot-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="email"
                      className="input pl-10 pr-4"
                      placeholder="ragrawal183@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                {emailError && (
                  <div
                    role="alert"
                    className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{emailError}</span>
                  </div>
                )}
                {emailResult && (
                  <div
                    role="status"
                    className={`p-3 rounded-md border text-sm flex items-start gap-2 ${
                      emailResult.delivery === 'email'
                        ? 'bg-green-50 border-green-200 text-green-800'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    {emailResult.delivery === 'email' ? (
                      <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    )}
                    <span>
                      {emailResult.message}
                      {emailResult.delivery === 'email' && (
                        <> Check your inbox and spam folder — the link expires in {status.resetTtlMinutes || 30} minutes.</>
                      )}
                    </span>
                  </div>
                )}

                <button
                  id="forgot-email-submit"
                  type="submit"
                  disabled={emailBusy}
                  className="btn-primary w-full py-3"
                >
                  {emailBusy ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" /> Sending...
                    </>
                  ) : (
                    'Send reset link'
                  )}
                </button>
              </form>
            )}

            {mode === 'recovery' && status?.recoveryCodeEnabled && (
              <form onSubmit={handleRecoverySubmit} className="space-y-4" noValidate>
                <div className="p-3 rounded-md bg-blue-50 border border-blue-200 text-blue-900 text-sm flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>
                    {status.emailConfigured
                      ? 'Owner recovery code se bhi password reset kar sakte hain (email delivery ki zaroorat nahi).'
                      : 'Email delivery abhi configure nahi hai, isliye apna owner recovery code use karein.'}
                  </span>
                </div>

                <div>
                  <label htmlFor="recovery-email" className="label">
                    Owner account email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                    <input
                      id="recovery-email"
                      name="recovery-email"
                      type="email"
                      required
                      autoComplete="email"
                      className="input pl-10 pr-4"
                      placeholder="ragrawal183@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="recovery-code" className="label">
                    Recovery code
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                    <input
                      id="recovery-code"
                      name="recovery-code"
                      type="text"
                      required
                      autoComplete="off"
                      spellCheck={false}
                      className="input pl-10 pr-4 font-mono"
                      placeholder="RTSH-XXXX-XXXX-XXXX-XXXX"
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                    />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Ye code owner/admin ke paas hota hai. Ise kisi ke saath share na karein.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reset-new-password" className="label">
                      New password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                      <input
                        id="reset-new-password"
                        name="new-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        className="input pl-10 pr-10"
                        placeholder="Min 8 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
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
                    <label htmlFor="reset-confirm-password" className="label">
                      Confirm password
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                      <input
                        id="reset-confirm-password"
                        name="confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        className="input pl-10 pr-4"
                        placeholder="Re-enter password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {recoveryError && (
                  <div
                    role="alert"
                    className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{recoveryError}</span>
                  </div>
                )}

                <button
                  id="recovery-submit"
                  type="submit"
                  disabled={recoveryBusy}
                  className="btn-primary w-full py-3"
                >
                  {recoveryBusy ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" /> Resetting password...
                    </>
                  ) : (
                    'Reset password'
                  )}
                </button>
              </form>
            )}
          </>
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
