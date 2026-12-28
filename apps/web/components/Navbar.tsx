'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  LogOut,
  Menu,
  X,
  Shield,
  LayoutDashboard,
  BarChart3,
  Film,
  MessageCircle,
  Target,
  Share2,
  Users,
  Mail,
  CalendarClock,
  HelpCircle,
  UserCheck,
} from 'lucide-react';
import { removeToken, getUser, isAuthenticated, AuthUser } from '@/lib/auth';
import { api } from '@/lib/api';

const NAV_ITEMS: Array<{
  name: string;
  href: string;
  icon: any;
  soon?: boolean;
  adminOnly?: boolean;
}> = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Leads', href: '/leads', icon: Users },
  { name: 'Content', href: '/content', icon: Mail },
  { name: 'Schedule', href: '/schedule', icon: CalendarClock },
  { name: 'AI Generator', href: '/content/generate', icon: Film, soon: true },
  { name: 'Social', href: '/social', icon: Share2 },
  { name: 'Approvals', href: '/approvals', icon: MessageCircle },
  { name: 'Analytics', href: '/analytics', icon: BarChart3 },
  { name: 'Ads', href: '/ads', icon: Target },
  { name: 'Login Records', href: '/admin/login-records', icon: UserCheck, adminOnly: true },
  { name: 'Settings', href: '/settings', icon: Shield },
  { name: 'Help', href: '/help', icon: HelpCircle },
];

const ROLE_COLORS: Record<string, string> = {
  OWNER: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  ADMIN: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  MARKETER: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  VIEWER: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
};

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (isAuthenticated()) setUser(getUser());
    else setUser(null);
  }, [pathname]);

  const signOut = async () => {
    // Revoke the refresh cookie on the server too; local cleanup always runs.
    try {
      await api.post('/api/auth/logout');
    } catch {
      /* proceed with local sign-out even if the API call fails */
    }
    removeToken();
    router.replace('/login');
  };

  const isActive = (href: string) =>
    href === '/content'
      ? pathname === '/content' || pathname.startsWith('/content/topics') || pathname.startsWith('/content/items')
      : pathname === href || pathname.startsWith(`${href}/`);

  const role = String(user?.role || '').toUpperCase();
  const isAdminOrOwner = role === 'OWNER' || role === 'ADMIN';
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdminOrOwner);

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 border-b border-slate-700 bg-slate-900/95 backdrop-blur">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5">
        <div className="flex items-center justify-between h-16 gap-3">
          <Link href="/dashboard" className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center text-white font-bold">R</div>
            <span className="hidden sm:inline text-base font-bold tracking-tight text-white whitespace-nowrap">
              Ritesh AI Marketing
            </span>
          </Link>

          {/* Desktop nav */}
          <div className="hidden lg:flex items-center gap-1 xl:gap-2 overflow-x-auto">
            {visibleItems.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className={`px-2.5 py-2 rounded-md text-[13px] font-medium transition flex items-center gap-1.5 whitespace-nowrap ${
                  isActive(item.href)
                    ? 'bg-slate-700/80 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.name}
                {item.soon && (
                  <span className="px-1 py-0 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[9px] font-semibold uppercase">
                    Soon
                  </span>
                )}
              </Link>
            ))}
          </div>

          <div className="hidden lg:flex items-center gap-3 shrink-0">
            {user && (
              <div className="flex items-center gap-2">
                <div className="text-right leading-tight">
                  <div className="text-xs font-medium text-white max-w-[140px] truncate">{user.fullName}</div>
                  <span
                    className={`inline-block mt-0.5 px-1.5 py-0 rounded border text-[10px] font-semibold ${
                      ROLE_COLORS[String(user.role).toUpperCase()] || ROLE_COLORS.VIEWER
                    }`}
                  >
                    {String(user.role).toUpperCase()}
                  </span>
                </div>
              </div>
            )}
            <button
              onClick={signOut}
              className="text-sm font-medium text-slate-300 hover:text-red-400 transition flex items-center gap-1.5"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden xl:inline">Sign out</span>
            </button>
          </div>

          <button
            onClick={() => setOpen(!open)}
            className="lg:hidden text-slate-300 hover:text-white p-1"
            aria-label="Toggle menu"
          >
            {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="lg:hidden bg-slate-900 border-t border-slate-700 px-4 py-3 max-h-[calc(100vh-4rem)] overflow-y-auto">
          {user && (
            <div className="pb-3 mb-2 border-b border-slate-700 text-xs text-slate-300">
              {user.fullName} · <span className="font-semibold text-white">{String(user.role).toUpperCase()}</span>
            </div>
          )}
          {visibleItems.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              onClick={() => setOpen(false)}
              className={`flex items-center gap-2 px-3 py-2.5 text-sm font-medium rounded-md transition ${
                isActive(item.href) ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.name}
              {item.soon && (
                <span className="px-1.5 py-0 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] font-semibold uppercase">
                  Soon
                </span>
              )}
            </Link>
          ))}
          <button
            onClick={signOut}
            className="mt-2 flex items-center gap-2 w-full px-3 py-2.5 text-sm font-medium text-red-400 hover:bg-slate-800 rounded-md transition"
          >
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      )}
    </nav>
  );
}
