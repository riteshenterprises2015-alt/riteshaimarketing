'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { isAdminOrOwner, isAuthenticated } from '@/lib/auth';
import { api, restoreSession } from '@/lib/api';

const PUBLIC_PATHS = ['/', '/login', '/register', '/forgot-password', '/reset-password'];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const isPublic = PUBLIC_PATHS.includes(pathname);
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

  // Keep scheduled posts on time: while an owner/admin has the dashboard open,
  // ask the API to run due approvals/publishing. This is the same runner the
  // cron uses; it only publishes content with a valid owner approval and skips
  // anything already published, so polling it is safe.
  useEffect(() => {
    if (isPublic || !authed || !isAdminOrOwner()) return;
    let cancelled = false;
    const runDue = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      api.post('/api/content/run-due').catch(() => {
        /* silent background helper; real failures surface on schedule/approvals pages */
      });
    };
    runDue();
    const timer = window.setInterval(runDue, 30_000);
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
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-500 mx-auto mb-3" />
          <p className="text-sm text-slate-500">Checking your session...</p>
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
