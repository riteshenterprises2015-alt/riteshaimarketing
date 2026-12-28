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
  User as UserIcon,
  Lock,
  KeyRound,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import { api } from '@/lib/api';

function BusinessProfileSkeleton() {
  return (
    <div className="card animate-pulse p-6" aria-busy="true">
      <span className="sr-only">Loading Business Profile...</span>
      <div className="h-5 w-52 rounded bg-slate-200" />
      <div className="mt-3 h-3 w-80 max-w-full rounded bg-slate-100" />
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="h-10 rounded bg-slate-100" />
        <div className="h-10 rounded bg-slate-100" />
        <div className="h-10 rounded bg-slate-100" />
        <div className="h-10 rounded bg-slate-100" />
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
    <div className="card p-5 sm:p-6">
      <div className="mb-4 flex items-start gap-3">
        <div className="icon-tile">
          <KeyRound className="h-5 w-5" />
        </div>
        <div>
          <h2 className="section-title">Password &amp; Security</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Change your password here. If you are logged out and forgot your password, use the{' '}
            <Link href="/forgot-password" className="font-semibold text-brand-600 hover:underline">
              Forgot password
            </Link>{' '}
            page (email reset link or owner recovery code).
          </p>
        </div>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="current-password" className="label">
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
              className="input"
              placeholder="Current password"
            />
          </div>
          <div>
            <label htmlFor="new-password" className="label">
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
              className="input"
              placeholder="Min 8 characters"
            />
          </div>
          <div>
            <label htmlFor="confirm-new-password" className="label">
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
              className="input"
              placeholder="Re-enter new password"
            />
          </div>
        </div>
        {err && (
          <div role="alert" className="alert-error">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {ok && (
          <div role="status" className="alert-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{ok}</span>
          </div>
        )}
        <button id="change-password-btn" type="submit" disabled={busy} className="btn-primary">
          {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
          {busy ? 'Updating...' : 'Change password'}
        </button>
      </form>
    </div>
  );
}

export default function SettingsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const meRes = await api.get<{ user: Me }>('/api/auth/me').catch(() => ({ user: null as any }));
      setMe(meRes?.user || null);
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

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Account</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <Shield className="h-6 w-6 text-brand-600" /> Settings &amp; Account
            </h1>
            <p className="page-subtitle max-w-3xl">
              Your profile, Business Profile, public business page, password and security. Facebook / Instagram
              accounts and Meta App keys are managed on the{' '}
              <Link href="/social" className="font-semibold text-brand-600 hover:underline">
                Social
              </Link>{' '}
              page. Content approvals are managed on the{' '}
              <Link href="/approvals" className="font-semibold text-brand-600 hover:underline">
                Approvals
              </Link>{' '}
              page. Products are managed in{' '}
              <Link href="/products" className="font-semibold text-brand-600 hover:underline">
                Product Master
              </Link>
              .
            </p>
          </div>
          <button onClick={load} disabled={loading} className="btn-secondary btn-sm">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {error && (
          <div className="alert-error mb-4">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="card p-10 text-center text-sm text-slate-500">Loading settings...</div>
        ) : (
          <div className="space-y-6">
            {/* Profile */}
            <div className="card p-5 sm:p-6">
              <div className="mb-4 flex items-start gap-3">
                <div className="icon-tile">
                  <UserIcon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="section-title">Your Profile</h2>
                  <p className="mt-0.5 text-sm text-slate-500">Account details you use to sign in.</p>
                </div>
              </div>
              {!me ? (
                <p className="text-sm text-slate-500">Could not load your profile. Please refresh the page.</p>
              ) : (
                <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 md:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Full name</p>
                    <p className="mt-0.5 font-medium text-slate-900">{me.fullName}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Email</p>
                    <p className="mt-0.5 break-all font-medium text-slate-900">{me.email}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Role</p>
                    <p className="mt-0.5 font-medium text-slate-900">{String(me.role).toUpperCase()}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Phone</p>
                    <p className="mt-0.5 font-medium text-slate-900">{me.phone || '—'}</p>
                  </div>
                </div>
              )}
              <p className="mt-4 text-xs leading-relaxed text-slate-500">
                Social accounts you connect and publish from belong only to your user. Leads visibility depends on your
                role: owners/admins see all leads, marketers see leads assigned to them.
              </p>
            </div>

            {/* Business Profile */}
            <BusinessProfileCard isOwner={isOwner} />

            {/* Where connections live now */}
            <div className="card overflow-hidden border-brand-200">
              <div className="flex flex-wrap items-start justify-between gap-4 bg-gradient-to-r from-brand-50 via-white to-violet-50 p-5 sm:p-6">
                <div className="max-w-2xl">
                  <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                    <Share2 className="h-4 w-4 text-brand-600" /> Social Connections
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    All Facebook Page and Instagram publishing connections live on the{' '}
                    <span className="font-semibold text-slate-800">Social</span> page, where the owner also saves Meta
                    App keys. Content approvals run from the{' '}
                    <span className="font-semibold text-slate-800">Approvals</span> page.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href="/social" className="btn-primary btn-sm">
                    Open Social <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/help" className="btn-secondary btn-sm">
                    <BookOpen className="h-4 w-4" /> Help &amp; Guide
                  </Link>
                </div>
              </div>
              <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-xs text-slate-500 sm:px-6">
                New AI tools, ads platforms and extra connections are listed in the{' '}
                <Link href="/coming-soon" className="font-semibold text-brand-600 hover:underline">
                  Coming Soon
                </Link>{' '}
                tab.
              </div>
            </div>

            {/* Password & Security */}
            <ChangePasswordCard />
          </div>
        )}
      </div>
    </div>
  );
}
