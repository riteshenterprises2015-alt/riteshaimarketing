'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { isAuthenticated, getUser } from '@/lib/auth';

interface Props {
  children: React.ReactNode;
  allowedRoles?: string[];
}

/**
 * Client-side route guard.
 * - Shows a loading spinner while auth is being checked (never a blank screen).
 * - Redirects unauthenticated users to /login?next=<current path>.
 * - Role checks are case-insensitive (DB roles are OWNER/ADMIN/MARKETER/VIEWER).
 */
export default function ProtectedRoute({ children, allowedRoles }: Props) {
  const [ready, setReady] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!isAuthenticated()) {
      router.replace(`/login?next=${encodeURIComponent(pathname || '/dashboard')}`);
      return;
    }
    if (allowedRoles && allowedRoles.length) {
      const user = getUser();
      const allowed = allowedRoles.map((r) => r.toUpperCase());
      if (!user || !allowed.includes(String(user.role).toUpperCase())) {
        router.replace('/dashboard');
        return;
      }
    }
    setReady(true);
  }, [router, pathname, allowedRoles]);

  if (!ready) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-500 mx-auto mb-3" />
          <p className="text-sm text-slate-500">Checking access...</p>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
