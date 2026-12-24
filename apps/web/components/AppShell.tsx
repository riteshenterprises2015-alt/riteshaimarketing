'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import { isAuthenticated } from '@/lib/auth';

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
    if (!isAuthenticated()) {
      setAuthed(false);
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    setAuthed(true);
  }, [pathname, isPublic, router]);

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
