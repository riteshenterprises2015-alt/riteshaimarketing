'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertCircle,
  BarChart3,
  CalendarClock,
  CalendarX2,
  ChevronDown,
  ClipboardList,
  Database,
  FileText,
  Handshake,
  HelpCircle,
  History,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MoreHorizontal,
  Package,
  Rocket,
  ScanLine,
  Settings,
  Share2,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { removeToken, getUser, isAuthenticated, AuthUser } from '@/lib/auth';
import { api } from '@/lib/api';

interface NavLeaf {
  name: string;
  href: string;
  icon: any;
  description?: string;
  highlight?: boolean;
}

interface NavGroup {
  id: string;
  label: string;
  icon: any;
  items: NavLeaf[];
  adminOnly?: boolean;
}

type NavEntry =
  | { kind: 'link'; name: string; href: string; icon: any; highlight?: boolean; adminOnly?: boolean }
  | ({ kind: 'group' } & NavGroup);

/**
 * Top navigation. Field-sales modules are grouped as requested:
 *  Digital Karo  -> Social, Content, Schedule, Analytics
 *  Master        -> Product, Outlet, Staff, Task, Complaint
 *  Deal          -> Order, Catalog Order, Quotation, Stock Count, Complaint, Task, Lead, Outstanding, Expiry, Highlight
 * Existing standalone pages stay one click away (Dashboard, Activity, Settings, More).
 */
const NAV_ENTRIES: NavEntry[] = [
  { kind: 'link', name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  {
    kind: 'group',
    id: 'digital-karo',
    label: 'Digital Karo',
    icon: Sparkles,
    items: [
      { name: 'Social', href: '/social', icon: Share2, description: 'Connected accounts and publishing' },
      { name: 'Content', href: '/content', icon: Mail, description: 'Posts, topics and media' },
      { name: 'Schedule', href: '/schedule', icon: CalendarClock, description: 'Calendar and publishing queue' },
      { name: 'Analytics', href: '/analytics', icon: BarChart3, description: 'Performance across channels' },
    ],
  },
  {
    kind: 'group',
    id: 'master',
    label: 'Master',
    icon: Database,
    items: [
      { name: 'Product Master', href: '/products', icon: Package, description: 'Products and price list' },
      { name: 'Outlet Master', href: '/master/outlets', icon: Store, description: 'Outlets, Excel import and filters' },
      { name: 'Staff Master', href: '/master/staff', icon: UserCheck, description: 'Salesmen and field staff' },
      { name: 'Task Master', href: '/master/tasks', icon: ClipboardList, description: 'Reusable task types' },
      { name: 'Complaint Master', href: '/master/complaints', icon: AlertCircle, description: 'Reusable complaint types' },
    ],
  },
  {
    kind: 'group',
    id: 'deal',
    label: 'Deal',
    icon: Handshake,
    items: [
      { name: 'Order', href: '/deal/orders', icon: ShoppingBag, description: 'Create orders with search, free qty, discount and GST' },
      { name: 'Catalog Order', href: '/orders', icon: Package, description: 'Existing catalog orders for outlets' },
      { name: 'Quotation', href: '/deal/quotations', icon: FileText, description: 'Create single or bulk quotations and print them' },
      { name: 'Stock Count', href: '/deal/stock-count', icon: ScanLine, description: 'Physical stock count, approval and comparison report' },
      { name: 'Complaint', href: '/deal/complaints', icon: AlertCircle, description: 'Outlet complaints' },
      { name: 'Task', href: '/deal/tasks', icon: ClipboardList, description: 'Outlet tasks' },
      { name: 'Lead', href: '/leads', icon: Users, description: 'Leads and follow-ups' },
      { name: 'Outstanding', href: '/deal/outstanding', icon: IndianRupee, description: 'Pending payments to recover' },
      { name: 'Expiry', href: '/deal/expiry', icon: CalendarX2, description: 'Expired stock claims' },
      { name: 'Highlight', href: '/deal/highlights', icon: Star, description: 'Highlight points with outlet colours' },
    ],
  },
  { kind: 'link', name: 'Activity', href: '/activity', icon: History },
  {
    kind: 'group',
    id: 'admin',
    label: 'Admin',
    icon: Shield,
    adminOnly: true,
    items: [
      { name: 'Admin Dashboard', href: '/admin', icon: Shield, description: 'Platform overview for Owner/Admin' },
      { name: 'Login Records', href: '/admin/login-records', icon: UserCheck, description: 'Recent sign-ins' },
    ],
  },
  { kind: 'link', name: 'Settings', href: '/settings', icon: Settings },
  {
    kind: 'group',
    id: 'more',
    label: 'More',
    icon: MoreHorizontal,
    items: [
      { name: 'Coming Soon', href: '/coming-soon', icon: Rocket, description: 'Features on the roadmap', highlight: true },
      { name: 'Help', href: '/help', icon: HelpCircle, description: 'Guides and support' },
    ],
  },
];

const ROLE_COLORS: Record<string, string> = {
  OWNER: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
  ADMIN: 'bg-violet-400/15 text-violet-300 border-violet-400/30',
  MARKETER: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
  VIEWER: 'bg-slate-400/15 text-slate-300 border-slate-400/30',
};

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isAuthenticated()) setUser(getUser());
    else setUser(null);
    setOpen(false);
    setOpenGroup(null);
  }, [pathname]);

  useEffect(() => {
    if (!openGroup) return;
    const onDocClick = (e: MouseEvent) => {
      const root = navRef.current;
      if (!root) return;
      const target = e.target as Element | null;
      if (target && target.closest && target.closest('[data-nav-group]') === root.querySelector(`[data-nav-group="${openGroup}"]`)) {
        return;
      }
      setOpenGroup(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenGroup(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [openGroup]);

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
    if (href === '/master/outlets') return pathname === '/master/outlets' || pathname.startsWith('/master/outlets/');
    if (href === '/master/staff') return pathname === '/master/staff' || pathname.startsWith('/master/staff/');
    if (href === '/master/tasks') return pathname === '/master/tasks' || pathname.startsWith('/master/tasks/');
    if (href === '/master/complaints') return pathname === '/master/complaints' || pathname.startsWith('/master/complaints/');
    if (href === '/deal/complaints') return pathname === '/deal/complaints' || pathname.startsWith('/deal/complaints/');
    if (href === '/deal/tasks') return pathname === '/deal/tasks' || pathname.startsWith('/deal/tasks/');
    if (href === '/deal/outstanding') return pathname === '/deal/outstanding' || pathname.startsWith('/deal/outstanding/');
    if (href === '/deal/expiry') return pathname === '/deal/expiry' || pathname.startsWith('/deal/expiry/');
    if (href === '/deal/highlights') return pathname === '/deal/highlights' || pathname.startsWith('/deal/highlights/');
    if (href === '/deal/quotations') return pathname === '/deal/quotations' || pathname.startsWith('/deal/quotations/');
    if (href === '/deal/stock-count') return pathname === '/deal/stock-count' || pathname.startsWith('/deal/stock-count/');
    if (href === '/orders') return pathname === '/orders' || pathname.startsWith('/orders/');
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const role = String(user?.role || '').toUpperCase();
  const isAdminOrOwner = role === 'OWNER' || role === 'ADMIN';

  const visibleEntries = NAV_ENTRIES.filter((entry) => !entry.adminOnly || isAdminOrOwner).map((entry) =>
    entry.kind === 'group' ? { ...entry, items: entry.items } : entry
  );
  const visibleGroups = visibleEntries.filter((e): e is { kind: 'group' } & NavGroup => e.kind === 'group');
  const mobileDirectLinks = visibleEntries.filter(
    (e): e is { kind: 'link'; name: string; href: string; icon: any; highlight?: boolean; adminOnly?: boolean } =>
      e.kind === 'link'
  );

  const initials = (user?.fullName || user?.email || 'R')
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <nav
      ref={navRef}
      className="nav-glass fixed inset-x-0 top-0 z-50 border-b border-white/10 shadow-nav backdrop-blur-xl"
      data-main-nav
    >
      <div className="mx-auto max-w-[1600px] px-3 sm:px-5">
        <div className="flex h-16 items-center justify-between gap-3">
          {/* Brand */}
          <Link href="/dashboard" className="group flex shrink-0 items-center gap-2.5" aria-label="Ritesh AI Marketing home">
            <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient text-base font-extrabold text-white shadow-brand ring-1 ring-white/20 transition group-hover:brightness-110">
              R
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-slate-950" />
            </span>
            <span className="hidden flex-col leading-none 2xl:flex">
              <span className="text-[15px] font-bold tracking-tight text-white">Ritesh AI Marketing</span>
              <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">
                Ritesh Enterprises
              </span>
            </span>
          </Link>

          {/* Desktop nav */}
          <div className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:flex" data-nav-desktop>
            {visibleEntries.map((entry) => {
              if (entry.kind === 'link') {
                const active = isActive(entry.href);
                return (
                  <Link
                    key={entry.name}
                    href={entry.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-[12.5px] font-medium transition xl:px-2.5 xl:text-[13px] ${
                      active
                        ? 'bg-white/10 text-white shadow-inner ring-1 ring-white/15'
                        : entry.highlight
                          ? 'text-amber-200 hover:bg-amber-400/10 hover:text-amber-100'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <entry.icon
                      className={`hidden h-4 w-4 shrink-0 xl:block ${
                        active ? 'text-brand-200' : entry.highlight ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    />
                    {entry.name}
                  </Link>
                );
              }

              const groupActive = entry.items.some((item) => isActive(item.href));
              const isOpen = openGroup === entry.id;
              return (
                <div
                  key={entry.id}
                  className="relative"
                  data-nav-group={entry.id}
                  onMouseEnter={() => setOpenGroup(entry.id)}
                  onMouseLeave={() => setOpenGroup((cur) => (cur === entry.id ? null : cur))}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    data-nav-group-button={entry.id}
                    onClick={() => setOpenGroup((cur) => (cur === entry.id ? null : entry.id))}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-[12.5px] font-medium transition xl:px-2.5 xl:text-[13px] ${
                      groupActive || isOpen
                        ? 'bg-white/10 text-white shadow-inner ring-1 ring-white/15'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <entry.icon
                      className={`hidden h-4 w-4 shrink-0 xl:block ${groupActive || isOpen ? 'text-brand-200' : 'text-slate-400'}`}
                    />
                    {entry.label}
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-white' : 'text-slate-400'}`}
                    />
                  </button>

                  {/* Always rendered (hidden when closed) so every route stays discoverable in the DOM. */}
                  <div className={`absolute left-0 top-full z-50 w-[310px] pt-2 ${isOpen ? 'block' : 'hidden'}`}>
                    <div
                      role="menu"
                      aria-label={entry.label}
                      className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900 p-2 shadow-2xl ring-1 ring-black/20"
                    >
                      <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                        {entry.label}
                      </p>
                      {entry.items.map((item) => {
                        const active = isActive(item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            role="menuitem"
                            aria-current={active ? 'page' : undefined}
                            onClick={() => setOpenGroup(null)}
                            className={`flex items-start gap-2.5 rounded-xl px-2.5 py-2 transition ${
                              active ? 'bg-brand-500/20 text-white ring-1 ring-brand-400/30' : 'text-slate-200 hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            <span
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                                active
                                  ? 'border-brand-400/40 bg-brand-500/25 text-brand-100'
                                  : item.highlight
                                    ? 'border-amber-400/25 bg-amber-400/10 text-amber-300'
                                    : 'border-white/10 bg-white/5 text-slate-300'
                              }`}
                            >
                              <item.icon className="h-3.5 w-3.5" />
                            </span>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight">
                                {item.name}
                                {item.highlight ? <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" /> : null}
                              </span>
                              {item.description ? (
                                <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">{item.description}</span>
                              ) : null}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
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
        <div
          className="nav-glass max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-white/10 px-4 pb-4 pt-3 lg:hidden"
          data-nav-mobile
        >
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
            {mobileDirectLinks.map((item) => {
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

          {visibleGroups.map((group) => (
            <div key={group.id} className="mt-4" data-nav-mobile-group={group.id}>
              <p className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
                <group.icon className="h-3.5 w-3.5 text-brand-300" /> {group.label}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {group.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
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
            </div>
          ))}

          <button
            onClick={signOut}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-300 transition hover:bg-red-500/20"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </nav>
  );
}
