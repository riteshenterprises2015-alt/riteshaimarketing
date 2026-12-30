'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { isAuthenticated } from '@/lib/auth';
import { api, restoreSession } from '@/lib/api';

const PUBLIC_PATHS = ['/', '/login', '/register', '/forgot-password', '/reset-password'];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const isStaffPublic = pathname === '/staff' || pathname === '/staff/login';
  const isPublic =
    PUBLIC_PATHS.includes(pathname) ||
    pathname === '/business' ||
    pathname.startsWith('/business/') ||
    isStaffPublic;
  const [authed, setAuthed] = useState<boolean | null>(isPublic ? true : null);

  useEffect(() => {
    if (isPublic) {
      setAuthed(true);
      return;
    }
    if (isAuthenticated()) {
      setAuthed(true);
      return;
    }
    // Access token missing/expired (15 min TTL) — try the httpOnly refresh
    // cookie once before sending the user to login.
    let cancelled = false;
    (async () => {
      const ok = await restoreSession();
      if (cancelled) return;
      if (ok) {
        setAuthed(true);
      } else {
        setAuthed(false);
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname, isPublic, router]);

  // Keep scheduled posts on time: while any signed-in user has the dashboard
  // open, ask the API to run due auto-publishing. This is the same runner the
  // cron uses; it publishes due scheduled posts each to the creator's own
  // connected account and skips anything already published, so polling is safe.
  // Poll every 60s (was 30s) and throttle visibility/focus triggers so one tab
  // does not fire duplicate requests on every focus change.
  const lastDueRunRef = useRef(0);
  useEffect(() => {
    if (isPublic || !authed) return;
    let cancelled = false;
    let inFlight = false;
    const runDue = (force = false) => {
      if (cancelled || inFlight) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (!force && now - lastDueRunRef.current < 45_000) return;
      lastDueRunRef.current = now;
      inFlight = true;
      api
        .post('/api/content/run-due')
        .catch(() => {
          /* silent background helper; real failures surface on the schedule/history pages */
        })
        .finally(() => {
          inFlight = false;
        });
    };
    runDue(true);
    const timer = window.setInterval(() => runDue(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') runDue();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [isPublic, authed]);

  if (isPublic) {
    return <>{children}</>;
  }

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-brand-100 border-t-brand-600" />
          <p className="text-sm font-medium text-slate-500">Checking your session...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Navbar />
      <div className="pt-16">{children}</div>
    </>
  );
}
