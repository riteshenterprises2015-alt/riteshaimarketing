'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Clock,
  Globe,
  LogIn,
  RefreshCw,
  Shield,
  UserCheck,
  Users,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { getUser } from '@/lib/auth';
import Pagination from '@/components/ui/Pagination';

interface LoginRecordSummary {
  totalLogins: number;
  uniqueUsers: number;
  todayLogins: number;
  last7DaysLogins: number;
  totalAccounts: number;
  activeAccounts: number;
  trackingSince: string | null;
}

interface LoginRecordUser {
  id: string;
  email: string;
  fullName: string | null;
  role: string;
  isActive: boolean;
  createdAt: string;
  loginCount: number;
  lastLoginAt: string | null;
}

interface LoginRecordEvent {
  id: string;
  userId: string | null;
  createdAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  method: string;
  user: { id: string; email: string; fullName: string | null; role: string; isActive: boolean } | null;
  email: string | null;
  fullName: string | null;
  role: string | null;
}

interface LoginRecordsResponse {
  summary: LoginRecordSummary;
  users: LoginRecordUser[];
  recent: LoginRecordEvent[];
  pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean };
  note: string;
}

const PAGE_SIZE = 20;

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function roleBadgeClass(role?: string | null): string {
  const r = String(role || '').toUpperCase();
  if (r === 'OWNER') return 'bg-purple-50 text-purple-800 border-purple-200';
  if (r === 'ADMIN') return 'bg-blue-50 text-blue-800 border-blue-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function methodLabel(method: string): string {
  if (method === 'register') return 'Register (auto login)';
  return 'Password login';
}

export default function AdminLoginRecordsPage() {
  const [data, setData] = useState<LoginRecordsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [localRole, setLocalRole] = useState<string | null>(null);

  useEffect(() => {
    const u = getUser();
    setLocalRole(String(u?.role || '').toUpperCase() || null);
  }, []);

  const load = useCallback(async (nextPage: number) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<LoginRecordsResponse>(
        `/api/admin/login-records?page=${nextPage}&limit=${PAGE_SIZE}`
      );
      setData(res);
      setForbidden(false);
      setPage(nextPage);
    } catch (err: any) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 401)) {
        setForbidden(true);
        setError(
          err.status === 403
            ? 'This page is only for Owners and Admins. Your account does not have permission to view it.'
            : err.message
        );
      } else {
        setError(err?.message || 'Could not load login records.');
      }
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(1);
  }, [load]);

  const summary = data?.summary;
  const isRoleDeniedLocally =
    !!localRole && localRole !== 'OWNER' && localRole !== 'ADMIN' && !data;

  if (forbidden || isRoleDeniedLocally) {
    return (
      <div className="app-page">
        <div className="mx-auto max-w-xl px-4">
          <div className="card p-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50">
              <Shield className="w-7 h-7 text-amber-700" />
            </div>
            <h1 className="page-title">Access denied</h1>
            <p className="text-sm text-slate-600 mt-2">
              Login Records can only be viewed by the <strong>Owner</strong> and <strong>Admin</strong>. Your account
              does not have permission to view it.
            </p>
            <Link
              href="/dashboard"
              className="btn-primary btn-sm mt-5"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Admin</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <UserCheck className="w-6 h-6 text-brand-600" /> Login Records
            </h1>
            <p className="page-subtitle max-w-3xl">
              A real record of customers/users who sign in to the website — who, when and from where. Visible only to
              Owner/Admin; passwords and tokens are never stored or shown.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/admin" className="btn-secondary btn-sm">
              Admin Dashboard
            </Link>
            <button
              type="button"
              onClick={() => load(page)}
              disabled={loading}
              className="btn-secondary btn-sm"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        <div className="alert-info mb-6 text-xs">
          {summary?.trackingSince ? (
            <>
              <strong>Tracking started:</strong> {formatDateTime(summary.trackingSince)}. Logins before this were not
              recorded in the system, so they are not shown here. Every new successful login appears here immediately.
            </>
          ) : (
            <>
              No login records yet. Login tracking starts once this feature goes live — the first successful login will
              appear here.
            </>
          )}
        </div>

        {error && !forbidden && (
          <div
            role="alert"
            className="mb-5 p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{error}</span>
          </div>
        )}

        {/* Summary cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
          {[
            { label: 'Total Logins', value: summary?.totalLogins, icon: LogIn, hint: 'All successful logins' },
            { label: 'Unique Users Logged In', value: summary?.uniqueUsers, icon: UserCheck, hint: 'Different users who have logged in' },
            { label: 'Today Logins', value: summary?.todayLogins, icon: Clock, hint: "Today's logins (India time)" },
            { label: 'Last 7 Days Logins', value: summary?.last7DaysLogins, icon: RefreshCw, hint: 'Logins in the last 7 days' },
            { label: 'Active Registered Users', value: summary?.activeAccounts, icon: Users, hint: summary ? `Total accounts: ${summary.totalAccounts}` : 'Registered accounts' },
          ].map((card) => (
            <div key={card.label} className="card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">{card.label}</p>
                <card.icon className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-1">
                {loading && !data ? '—' : typeof card.value === 'number' ? card.value : '—'}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">{card.hint}</p>
            </div>
          ))}
        </div>

        {/* Users summary */}
        <section className="table-shell mb-8">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Registered Users — Login Summary</h2>
              <p className="text-xs text-slate-500 mt-0.5">All registered accounts and their recorded logins.</p>
            </div>
            {data?.users?.length ? (
              <span className="text-xs text-slate-500">{data.users.length} accounts</span>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-500">User</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Role</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Status</th>
                  <th className="px-5 py-3 font-medium text-slate-500 text-right">Logins</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Last Login</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && !data && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      Loading login records...
                    </td>
                  </tr>
                )}
                {data?.users?.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 transition">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{u.fullName || u.email}</div>
                      <div className="text-xs text-slate-500 break-all">{u.email}</div>
                    </td>
                    <td className="px-5 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${roleBadgeClass(u.role)}`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                          u.isActive
                            ? 'bg-green-50 text-green-800 border-green-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900">{u.loginCount}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'No login yet (tracked)'}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{formatDateTime(u.createdAt)}</td>
                  </tr>
                ))}
                {data && data.users.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      No registered accounts found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent login events */}
        <section className="table-shell">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Login Events</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Each row is a real successful login (a token refresh or page load does not count as a new login).
              </p>
            </div>
            {data?.pagination && (
              <span className="text-xs text-slate-500">{data.pagination.total} total logins</span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-500">User</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Role</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Login Time</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Method</th>
                  <th className="px-5 py-3 font-medium text-slate-500">IP Address</th>
                  <th className="px-5 py-3 font-medium text-slate-500">Device / Browser</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && !data && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      Loading recent logins...
                    </td>
                  </tr>
                )}
                {data?.recent?.map((ev) => {
                  const email = ev.user?.email || ev.email || 'Unknown user';
                  const fullName = ev.user?.fullName || ev.fullName || '';
                  const role = ev.user?.role || ev.role || null;
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50 transition align-top">
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{fullName || email}</div>
                        <div className="text-xs text-slate-500 break-all">{email}</div>
                      </td>
                      <td className="px-5 py-3">
                        {role ? (
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${roleBadgeClass(role)}`}>
                            {role}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-700 whitespace-nowrap">{formatDateTime(ev.createdAt)}</td>
                      <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">{methodLabel(ev.method)}</td>
                      <td className="px-5 py-3 text-xs text-slate-600 font-mono whitespace-nowrap">
                        {ev.ipAddress || '—'}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600 max-w-[320px]">
                        {ev.userAgent ? (
                          <span className="block truncate" title={ev.userAgent}>
                            <Globe className="w-3 h-3 inline mr-1 text-slate-400" />
                            {ev.userAgent}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
                {data && data.recent.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      No login events recorded yet. The first successful login will appear here.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {data?.pagination && data.pagination.total > 0 && (
            <Pagination
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              total={data.pagination.total}
              limit={data.pagination.limit}
              itemLabel="logins"
              onPageChange={(next) => load(next)}
              disabled={loading}
            />
          )}
        </section>
      </div>
    </div>
  );
}
