'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserPlus, Mail, Lock, User, Phone, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { api } from '@/lib/api';
import { setToken, setUser } from '@/lib/auth';

const ROLE_OPTIONS = [
  { value: 'marketer', label: 'Marketer — create content, manage own leads' },
  { value: 'viewer', label: 'Viewer — read-only access' },
];

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState('marketer');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setErrorStatus(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (phone && !/^\+?[0-9\s-]{8,16}$/.test(phone.trim())) {
      setError('Please enter a valid phone number (e.g. +919604919747).');
      return;
    }

    setLoading(true);
    try {
      const data = await api.post('/api/auth/register', {
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || undefined,
        password,
        role,
      });

      if (data.accessToken && data.user) {
        // Log the new user in directly and open the dashboard.
        setToken(data.accessToken);
        setUser(data.user);
        router.replace('/dashboard');
      } else {
        router.replace(`/login?registered=1&email=${encodeURIComponent(email.trim().toLowerCase())}`);
      }
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please try again.');
      setErrorStatus(Number(err?.status || 0) || null);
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
      <div className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-white p-7 shadow-2xl sm:p-8">
        <div className="mb-7 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-brand">
            <UserPlus className="w-6 h-6 text-white" />
          </div>
          <span className="eyebrow">Get started</span>
          <h1 className="page-title mt-1">Create account</h1>
          <p className="mt-1 text-sm text-slate-500">Ritesh Enterprises — AI Marketing Platform</p>
        </div>

        {error && (
          <div role="alert" className="mb-5 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              <span>{error}</span>
              {(errorStatus === 409 || /already registered/i.test(error)) && (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <Link
                    href={`/login?email=${encodeURIComponent(email.trim().toLowerCase())}`}
                    className="font-medium text-blue-700 hover:underline"
                  >
                    Sign in with this email
                  </Link>
                  <Link
                    href={`/forgot-password?email=${encodeURIComponent(email.trim().toLowerCase())}`}
                    className="font-medium text-blue-700 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="fullName" className="label">
              Full name *
            </label>
            <div className="relative">
              <User className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
              <input
                id="fullName"
                name="fullName"
                type="text"
                required
                autoComplete="name"
                className="input pl-10 pr-4"
                placeholder="e.g. Ritesh Kumar"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="email" className="label">
                Email address *
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="input pl-10 pr-3"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label htmlFor="phone" className="label">
                WhatsApp number (optional)
              </label>
              <div className="relative">
                <Phone className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  className="input pl-10 pr-3"
                  placeholder="+919604919747"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="password" className="label">
                Password *
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                <input
                  id="password"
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
                  className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="confirmPassword" className="label">
                Confirm password *
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="input pl-10 pr-3"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="role" className="label">
              Account type
            </label>
            <select
              id="role"
              name="role"
              className="input"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 mt-1.5">
              The very first account created becomes the business Owner. Owner/Admin roles after that can
              only be granted by an existing Owner.
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3"
          >
            {loading ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-brand-600 hover:text-brand-700">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
