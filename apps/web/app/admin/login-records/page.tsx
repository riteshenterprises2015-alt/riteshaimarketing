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
            ? 'Ye page sirf Owner ya Admin ke liye hai. Aapke account ko iski permission nahi hai.'
            : err.message
        );
      } else {
        setError(err?.message || 'Login records load nahi ho paye.');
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
      <div className="min-h-screen bg-slate-50 py-10">
        <div className="max-w-xl mx-auto px-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center">
            <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto mb-4">
              <Shield className="w-7 h-7 text-amber-700" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Access denied</h1>
            <p className="text-sm text-slate-600 mt-2">
              Login Records sirf <strong>Owner</strong> aur <strong>Admin</strong> dekh sakte hain. Aapke account ko
              iski permission nahi hai.
            </p>
            <Link
              href="/dashboard"
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
            >
              Dashboard par wapas jayein
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-6 h-6 text-blue-600" /> Login Records
            </h1>
            <p className="text-slate-600 mt-1 max-w-3xl">
              Website par login karne wale customers/users ka real record — kaun, kab aur kahan se login hua. Sirf
              Owner/Admin ko dikhta hai; passwords ya tokens kabhi save/show nahi hote.
            </p>
          </div>
          <button
            type="button"
            onClick={() => load(page)}
            disabled={loading}
            className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="mb-6 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
          {summary?.trackingSince ? (
            <>
              <strong>Tracking shuru:</strong> {formatDateTime(summary.trackingSince)}. Isse pehle ke logins ka data
              system me record nahi tha, isliye yahan nahi dikhta. Har naya successful login yahan turant jud jata hai.
            </>
          ) : (
            <>
              Abhi tak koi login record nahi hai. Login tracking is feature ke live hone ke baad shuru hoti hai — pehla
              successful login hote hi yahan dikhega.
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
            { label: 'Total Logins', value: summary?.totalLogins, icon: LogIn, hint: 'Sabhi successful logins' },
            { label: 'Unique Users Logged In', value: summary?.uniqueUsers, icon: UserCheck, hint: 'Alag-alag users jinhone login kiya' },
            { label: 'Today Logins', value: summary?.todayLogins, icon: Clock, hint: 'Aaj (India time) ke logins' },
            { label: 'Last 7 Days Logins', value: summary?.last7DaysLogins, icon: RefreshCw, hint: 'Pichhle 7 din ke logins' },
            { label: 'Active Registered Users', value: summary?.activeAccounts, icon: Users, hint: summary ? `Total accounts: ${summary.totalAccounts}` : 'Registered accounts' },
          ].map((card) => (
            <div key={card.label} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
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
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mb-8">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Registered Users — Login Summary</h2>
              <p className="text-xs text-slate-500 mt-0.5">Saare registered accounts aur unke recorded logins.</p>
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
                      Login records load ho rahe hain...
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
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Abhi tak login nahi (tracked)'}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{formatDateTime(u.createdAt)}</td>
                  </tr>
                ))}
                {data && data.users.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                      Koi registered account nahi mila.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent login events */}
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Login Events</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Har row ek real successful login hai (refresh token ya page load naya login nahi ginta).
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
                      Recent logins load ho rahe hain...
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
                      Abhi tak koi login event record nahi hua. Pehla successful login hote hi yahan dikhega.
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
