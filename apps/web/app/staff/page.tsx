'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Briefcase,
  ClipboardCheck,
  LogOut,
  RefreshCw,
  Store,
} from 'lucide-react';
import {
  getStaffToken,
  staffApi,
  staffLogout,
} from '@/lib/staff-api';
import {
  DEAL_TYPE_LABELS,
  dealStatusBadgeClass,
  dealStatusLabel,
  formatINR,
  type DealListResponse,
  type DealType,
} from '@/lib/deals';
import StaffDealsTab, { type StaffMe, type StaffPortalOutlet } from '@/components/staff/StaffDealsTab';
import StaffStockTab from '@/components/staff/StaffStockTab';

const KEY_TO_TYPE: Record<string, DealType> = {
  orders: 'ORDER',
  quotations: 'QUOTATION',
  complaints: 'COMPLAINT',
  tasks: 'TASK',
  leads: 'LEAD',
  outstanding: 'OUTSTANDING',
  expiry: 'EXPIRY',
  highlights: 'HIGHLIGHT',
};

export default function StaffPortalPage() {
  const router = useRouter();
  const [me, setMe] = useState<StaffMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('dashboard');
  const [outlets, setOutlets] = useState<StaffPortalOutlet[]>([]);
  const [outletsLoaded, setOutletsLoaded] = useState(false);

  const [dashDeals, setDashDeals] = useState<DealListResponse | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [dashError, setDashError] = useState('');

  const loadMe = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.get<StaffMe>('/api/staff-portal/me');
      setMe(res);
      const firstTab = res.can?.view?.includes('dashboard')
        ? 'dashboard'
        : res.can?.view?.[0] || 'dashboard';
      setTab(firstTab);
    } catch (e: any) {
      if (e?.status !== 401) {
        setError(
          e?.message ||
            'Could not load your staff profile. If you signed in as an owner, please sign out and use the Staff Login page.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!getStaffToken()) {
      router.replace('/staff/login');
      return;
    }
    void loadMe();
  }, [router, loadMe]);

  const loadOutlets = useCallback(async () => {
    if (!me) return;
    if (!me.can.view.includes('outlets') && !me.can.create.includes('orders') && !me.can.view.includes('orders')) return;
    try {
      const res = await staffApi.get<{ outlets: StaffPortalOutlet[] }>('/api/staff-portal/outlets');
      setOutlets(Array.isArray(res.outlets) ? res.outlets : []);
    } catch {
      /* outlets may not be permitted; deal forms will show the API message */
    } finally {
      setOutletsLoaded(true);
    }
  }, [me]);

  useEffect(() => {
    if (!me) return;
    void loadOutlets();
  }, [me, loadOutlets]);

  const loadDashboard = useCallback(async () => {
    if (!me) return;
    setDashLoading(true);
    setDashError('');
    try {
      const res = await staffApi.get<DealListResponse>('/api/staff-portal/deals?limit=100&page=1');
      setDashDeals(res);
    } catch (e: any) {
      setDashError(e?.message || 'Could not load your dashboard.');
    } finally {
      setDashLoading(false);
    }
  }, [me]);

  useEffect(() => {
    if (me && tab === 'dashboard') void loadDashboard();
  }, [me, tab, loadDashboard]);

  const tabs = useMemo(() => {
    if (!me) return [];
    const order = ['dashboard', 'outlets', 'orders', 'quotations', 'complaints', 'tasks', 'leads', 'outstanding', 'expiry', 'highlights', 'stockCount'];
    return order
      .filter((k) => me.can.view.includes(k))
      .map((k) => ({ key: k, label: me.menuLabels?.[k] || k }));
  }, [me]);

  const handleSignOut = async () => {
    await staffLogout();
    router.replace('/staff/login');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="card px-6 py-8 text-center text-sm text-slate-500">Loading Staff Portal...</div>
      </div>
    );
  }

  if (error || !me) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="card w-full max-w-md space-y-4 p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-red-500" />
          <p className="text-sm font-medium text-slate-800">{error || 'Could not load your staff profile.'}</p>
          <div className="flex justify-center gap-2">
            <button type="button" className="btn-secondary h-10" onClick={() => void loadMe()}>
              Try again
            </button>
            <button
              type="button"
              className="btn-primary h-10"
              onClick={() => {
                void staffLogout().then(() => router.replace('/staff/login'));
              }}
            >
              Staff Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  const staff = me.staff;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="container-app flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 font-display text-lg font-extrabold text-white">
              {String(staff.name || 'S').slice(0, 1).toUpperCase()}
            </span>
            <div className="leading-tight">
              <p className="font-display text-sm font-bold text-slate-900">
                Staff Portal{me.businessName ? ` · ${me.businessName}` : ''}
              </p>
              <p className="text-xs text-slate-500">
                {staff.name}
                {staff.designation ? ` · ${staff.designation}` : ''}
                {staff.loginId ? ` · ${staff.loginId}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void handleSignOut()} className="btn-secondary h-9" data-staff-signout>
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </header>

      <div className="border-b border-slate-200 bg-white">
        <div className="container-app flex flex-wrap items-center gap-1.5 py-2.5">
          {tabs.length === 0 ? (
            <span className="text-xs text-slate-500">No menu access has been given to you yet. Contact your owner.</span>
          ) : (
            tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                data-staff-tab={t.key}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  tab === t.key
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                }`}
              >
                {t.key === 'dashboard' ? <Briefcase className="h-3.5 w-3.5" /> : null}
                {t.key === 'outlets' ? <Store className="h-3.5 w-3.5" /> : null}
                {t.key === 'stockCount' ? <ClipboardCheck className="h-3.5 w-3.5" /> : null}
                {t.label}
              </button>
            ))
          )}
        </div>
      </div>

      <main className="container-app py-6">
        {tabs.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">
            Your owner has not given you access to any menu yet. Please contact them to set your menu permissions.
          </div>
        ) : tab === 'dashboard' ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <span className="eyebrow">My Dashboard</span>
                <h1 className="font-display text-2xl font-extrabold text-slate-900">Welcome, {staff.name}</h1>
                <p className="text-sm text-slate-500">All work assigned to you across your outlets.</p>
              </div>
              <button type="button" className="btn-secondary h-10" onClick={() => void loadDashboard()} disabled={dashLoading}>
                <RefreshCw className={`h-4 w-4 ${dashLoading ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
            {dashError ? (
              <div className="alert-error" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{dashError}</span>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="card p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Total Work</p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900">{dashDeals?.summary?.total ?? 0}</p>
              </div>
              <div className="card p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">My Outlets</p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900">{outlets.length}</p>
              </div>
              {Object.entries(dashDeals?.summary?.byType || {})
                .slice(0, 2)
                .map(([type, count]) => (
                  <div key={type} className="card p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {DEAL_TYPE_LABELS[type as DealType] || type}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-slate-900">{count}</p>
                  </div>
                ))}
            </div>

            {dashDeals && Object.keys(dashDeals.summary?.byType || {}).length > 0 ? (
              <div className="card p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Work by Type</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(dashDeals.summary.byType).map(([type, count]) => {
                    const menuKey = Object.keys(KEY_TO_TYPE).find((k) => KEY_TO_TYPE[k] === type);
                    const allowed = menuKey && me.can.view.includes(menuKey);
                    return (
                      <button
                        key={type}
                        type="button"
                        disabled={!allowed}
                        onClick={() => allowed && menuKey && setTab(menuKey)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                          allowed
                            ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:border-indigo-400'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        {DEAL_TYPE_LABELS[type as DealType] || type}: {count}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="card overflow-hidden">
              <div className="border-b border-slate-200 px-4 py-3">
                <p className="text-sm font-bold text-slate-900">Recent work assigned to me</p>
              </div>
              {(dashDeals?.deals || []).length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-500">No work is assigned to you yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="th">Type</th>
                        <th className="th">Title / Ref</th>
                        <th className="th">Outlet</th>
                        <th className="th">Status</th>
                        <th className="th text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {(dashDeals?.deals || []).slice(0, 12).map((d) => (
                        <tr key={d.id}>
                          <td className="td text-xs font-semibold text-indigo-700">{DEAL_TYPE_LABELS[d.type]}</td>
                          <td className="td">
                            <p className="font-medium text-slate-900">
                              {d.order?.orderNo || d.quoteNo || d.title || d.productName || '—'}
                            </p>
                          </td>
                          <td className="td text-xs text-slate-600">{d.outlet?.name || '—'}</td>
                          <td className="td">
                            <span className={`badge ${dealStatusBadgeClass(d.status)}`}>{dealStatusLabel(d.status)}</span>
                          </td>
                          <td className="td text-right font-semibold">
                            {d.amount !== null && d.amount !== undefined ? formatINR(d.amount) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : tab === 'outlets' ? (
          <div className="space-y-4">
            <div>
              <span className="eyebrow">My Outlets</span>
              <h2 className="font-display text-xl font-extrabold text-slate-900">Assigned Outlets</h2>
              <p className="text-sm text-slate-500">
                Outlets where you are set as the salesman in Outlet Master. You can add work only for these outlets.
              </p>
            </div>
            {outlets.length === 0 ? (
              <div className="card p-10 text-center text-sm text-slate-500">
                {outletsLoaded ? 'No outlets are assigned to you yet. Ask your owner to set you as salesman on an outlet.' : 'Loading outlets...'}
              </div>
            ) : (
              <div className="table-shell overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="th">Outlet</th>
                      <th className="th">Code</th>
                      <th className="th">Contact</th>
                      <th className="th">Area / Route / City</th>
                      <th className="th">Address</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {outlets.map((o) => (
                      <tr key={o.id} className="align-top hover:bg-slate-50/60">
                        <td className="td">
                          <p className="flex items-center gap-2 font-semibold text-slate-900">
                            {o.color ? (
                              <span
                                className="inline-block h-2.5 w-2.5 rounded-full border border-slate-300"
                                style={{ backgroundColor: o.color }}
                              />
                            ) : null}
                            {o.name}
                          </p>
                        </td>
                        <td className="td text-xs text-slate-600">{o.outletCode || '—'}</td>
                        <td className="td text-xs text-slate-600">
                          {o.contactPerson || '—'}
                          {o.phone ? <span className="block">{o.phone}</span> : null}
                        </td>
                        <td className="td text-xs text-slate-600">
                          {[o.area, o.route, o.city].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="td max-w-[240px] text-xs text-slate-600">{o.address || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === 'stockCount' ? (
          <StaffStockTab me={me} />
        ) : KEY_TO_TYPE[tab] ? (
          <StaffDealsTab key={tab} type={KEY_TO_TYPE[tab]} me={me} outlets={outlets} />
        ) : null}
      </main>
    </div>
  );
}
