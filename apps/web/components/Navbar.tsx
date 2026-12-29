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
  Share2,
  Users,
  Mail,
  CalendarClock,
  HelpCircle,
  UserCheck,
  Rocket,
  Package,
  ShoppingBag,
  History,
} from 'lucide-react';
import { removeToken, getUser, isAuthenticated, AuthUser } from '@/lib/auth';
import { api } from '@/lib/api';

const NAV_ITEMS: Array<{
  name: string;
  href: string;
  icon: any;
  highlight?: boolean;
  adminOnly?: boolean;
}> = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Leads', href: '/leads', icon: Users },
  { name: 'Content', href: '/content', icon: Mail },
  { name: 'Product Master', href: '/products', icon: Package },
  { name: 'Orders', href: '/orders', icon: ShoppingBag },
  { name: 'Schedule', href: '/schedule', icon: CalendarClock },
  { name: 'Social', href: '/social', icon: Share2 },
  { name: 'Analytics', href: '/analytics', icon: BarChart3 },
  { name: 'Activity', href: '/activity', icon: History },
  { name: 'Admin', href: '/admin', icon: Shield, adminOnly: true },
  { name: 'Login Records', href: '/admin/login-records', icon: UserCheck, adminOnly: true },
  { name: 'Coming Soon', href: '/coming-soon', icon: Rocket, highlight: true },
  { name: 'Settings', href: '/settings', icon: Shield },
  { name: 'Help', href: '/help', icon: HelpCircle },
];

const ROLE_COLORS: Record<string, string> = {
  OWNER: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
  ADMIN: 'bg-violet-400/15 text-violet-300 border-violet-400/30',
  MARKETER: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
  VIEWER: 'bg-slate-400/15 text-slate-300 border-slate-400/30',
};

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (isAuthenticated()) setUser(getUser());
    else setUser(null);
    setOpen(false);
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

  const isActive = (href: string) => {
    // "Admin" is the admin dashboard only; /admin/login-records belongs to Login Records.
    if (href === '/admin') return pathname === '/admin';
    if (href === '/content') {
      return (
        pathname === '/content' ||
        pathname.startsWith('/content/topics') ||
        pathname.startsWith('/content/items')
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const role = String(user?.role || '').toUpperCase();
  const isAdminOrOwner = role === 'OWNER' || role === 'ADMIN';
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdminOrOwner);
  const initials = (user?.fullName || user?.email || 'R')
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <nav className="nav-glass fixed inset-x-0 top-0 z-50 border-b border-white/10 shadow-nav backdrop-blur-xl">
      <div className="mx-auto max-w-[1600px] px-3 sm:px-5">
        <div className="flex h-16 items-center justify-between gap-3">
          {/* Brand */}
          <Link href="/dashboard" className="group flex shrink-0 items-center gap-2.5" aria-label="Ritesh AI Marketing home">
            <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient text-base font-extrabold text-white shadow-brand ring-1 ring-white/20 transition group-hover:brightness-110">
              R
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-slate-950" />
            </span>
            <span className="hidden flex-col leading-none xl:flex">
              <span className="text-[15px] font-bold tracking-tight text-white">Ritesh AI Marketing</span>
              <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">
                Ritesh Enterprises
              </span>
            </span>
          </Link>

          {/* Desktop nav */}
          <div className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:flex">
            {visibleItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-[12.5px] font-medium transition xl:px-2.5 xl:text-[13px] ${
                    active
                      ? 'bg-white/10 text-white shadow-inner ring-1 ring-white/15'
                      : item.highlight
                        ? 'text-amber-200 hover:bg-amber-400/10 hover:text-amber-100'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <item.icon
                    className={`hidden h-4 w-4 shrink-0 xl:block ${
                      active ? 'text-brand-200' : item.highlight ? 'text-amber-300' : 'text-slate-400'
                    }`}
                  />
                  {item.name}
                  {item.highlight && !active ? (
                    <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                  ) : null}
                </Link>
              );
            })}
          </div>

          {/* User */}
          <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
            {user && (
              <div className="flex items-center gap-2">
                <div className="hidden h-8 w-8 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-white ring-1 ring-white/15 xl:flex">
                  {initials || 'R'}
                </div>
                <div className="text-right leading-tight">
                  <div className="max-w-[120px] truncate text-xs font-semibold text-white">{user.fullName}</div>
                  <span
                    className={`mt-0.5 inline-block rounded border px-1.5 py-0 text-[9px] font-bold tracking-wide ${
                      ROLE_COLORS[role] || ROLE_COLORS.VIEWER
                    }`}
                  >
                    {role || 'USER'}
                  </span>
                </div>
              </div>
            )}
            <button
              onClick={signOut}
              className="rounded-lg p-2 text-slate-300 transition hover:bg-white/10 hover:text-red-300"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          {/* Mobile toggle */}
          <button
            onClick={() => setOpen(!open)}
            className="rounded-lg p-2 text-slate-300 transition hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Toggle menu"
            aria-expanded={open}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {open && (
        <div className="nav-glass max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-white/10 px-4 pb-4 pt-3 lg:hidden">
          {user && (
            <div className="mb-3 flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-white">
                {initials || 'R'}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user.fullName}</p>
                <p className="text-[11px] font-medium text-slate-400">
                  {role || 'USER'} · {user.email}
                </p>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            {visibleItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                    active
                      ? 'bg-white/10 text-white ring-1 ring-white/15'
                      : item.highlight
                        ? 'text-amber-200 hover:bg-white/5'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {item.name}
                </Link>
              );
            })}
          </div>
          <button
            onClick={signOut}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-300 transition hover:bg-red-500/20"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </nav>
  );
}
