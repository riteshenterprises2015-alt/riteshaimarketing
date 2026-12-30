'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Store,
} from 'lucide-react';
import { api } from '@/lib/api';
import {
  DEAL_TYPE_LABELS,
  dealStatusBadgeClass,
  dealStatusLabel,
  formatDate,
  formatINR,
  type DealType,
} from '@/lib/deals';

interface DashboardResponse {
  staff: {
    id: string;
    name: string;
    designation: string;
    phone: string;
    email: string;
    area: string;
    route: string;
    loginId: string;
    isActive: boolean;
    lastLoginAt: string | null;
    permissions?: Record<string, string>;
    outletCount?: number;
  };
  outlets: Array<{ id: string; name: string; outletCode: string; area: string; route: string; city: string; phone: string; color?: string }>;
  deals: Array<{
    id: string;
    type: DealType;
    title: string;
    description: string;
    status: string;
    priority: string | null;
    amount: number | null;
    paidAmount: number | null;
    dueDate: string | null;
    createdAt: string | null;
    outlet: { id: string; name: string; outletCode: string } | null;
  }>;
  summary: { totalDeals: number; totalOutlets: number; byType: Record<string, number>; byStatus: Record<string, number> };
  stockCounts: Array<{ id: string; countDate: string | null; title: string; status: string }>;
  stockUpdates: Array<{
    id: string;
    stockCountId: string;
    name: string;
    itemCode: string;
    barcode: string;
    batchNo: string;
    physicalStock: number | null;
    computerStock: number;
    difference: number | null;
    approvalStatus: string;
    updatedAt: string | null;
    countDate: string | null;
  }>;
}

export default function StaffDashboardPage() {
  const params = useParams<{ id: string }>();
  const staffId = String(params?.id || '');
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get<DashboardResponse>(`/api/staff/${staffId}/dashboard`);
      setData(res);
    } catch (e: any) {
      setError(e?.message || 'Could not load this staff dashboard.');
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="app-page">
        <div className="container-app">
          <div className="card p-10 text-center text-sm text-slate-500">Loading staff dashboard...</div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="app-page">
        <div className="container-app">
          <Link href="/master/staff" className="btn-ghost mb-3 h-9 px-2 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Staff Master
          </Link>
          <div className="alert-error" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error || 'Staff dashboard not found.'}</span>
          </div>
        </div>
      </div>
    );
  }

  const { staff, outlets, deals, summary, stockCounts, stockUpdates } = data;

  return (
    <div className="app-page">
      <div className="container-app space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href="/master/staff" className="btn-ghost mb-2 h-8 px-2 text-xs">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Staff Master
            </Link>
            <span className="eyebrow">Staff Dashboard</span>
            <h1 className="page-title mt-1 flex items-center gap-2">
              <Briefcase className="h-7 w-7 text-indigo-600" /> {staff.name}
            </h1>
            <p className="page-subtitle">
              {[staff.designation, staff.phone, staff.email, staff.area, staff.route].filter(Boolean).join(' · ') ||
                'Staff member'}
              {staff.loginId ? ` · Login ID: ${staff.loginId}` : ' · Portal login not set'}
              {staff.lastLoginAt ? ` · Last login: ${formatDate(staff.lastLoginAt)}` : ''}
            </p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} className="btn-secondary h-10">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="card p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Assigned Outlets</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">{summary.totalOutlets}</p>
          </div>
          <div className="card p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Deals / Work</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">{summary.totalDeals}</p>
          </div>
          <div className="card p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Stock Counts Created</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">{stockCounts.length}</p>
          </div>
          <div className="card p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Stock Items Updated</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">{stockUpdates.length}</p>
          </div>
        </div>

        {Object.keys(summary.byType || {}).length > 0 ? (
          <div className="card p-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Work by Type</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(summary.byType).map(([type, count]) => (
                <span key={type} className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                  {DEAL_TYPE_LABELS[type as DealType] || type}: {count}
                </span>
              ))}
              {Object.entries(summary.byStatus || {}).map(([st, count]) => (
                <span key={st} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">
                  {dealStatusLabel(st)}: {count}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <Store className="h-4 w-4 text-indigo-600" />
            <p className="text-sm font-bold text-slate-900">Assigned Outlets ({outlets.length})</p>
          </div>
          {outlets.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">No outlets are assigned to this staff member yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Outlet</th>
                    <th className="th">Code</th>
                    <th className="th">Area / Route / City</th>
                    <th className="th">Phone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {outlets.map((o) => (
                    <tr key={o.id}>
                      <td className="td font-medium text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          {o.color ? (
                            <span className="inline-block h-2.5 w-2.5 rounded-full border border-slate-300" style={{ backgroundColor: o.color }} />
                          ) : null}
                          {o.name}
                        </span>
                      </td>
                      <td className="td text-xs text-slate-600">{o.outletCode || '—'}</td>
                      <td className="td text-xs text-slate-600">{[o.area, o.route, o.city].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="td text-xs text-slate-600">{o.phone || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <Briefcase className="h-4 w-4 text-indigo-600" />
            <p className="text-sm font-bold text-slate-900">Work Assigned ({deals.length})</p>
          </div>
          {deals.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">No work is assigned to this staff member yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Type</th>
                    <th className="th">Title</th>
                    <th className="th">Outlet</th>
                    <th className="th">Status</th>
                    <th className="th">Due</th>
                    <th className="th text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {deals.map((d) => (
                    <tr key={d.id} className="align-top">
                      <td className="td text-xs font-semibold text-indigo-700">{DEAL_TYPE_LABELS[d.type] || d.type}</td>
                      <td className="td">
                        <p className="font-medium text-slate-900">{d.title || '—'}</p>
                        {d.description ? <p className="line-clamp-2 text-[11px] text-slate-500">{d.description}</p> : null}
                      </td>
                      <td className="td text-xs text-slate-600">{d.outlet?.name || '—'}</td>
                      <td className="td">
                        <span className={`badge ${dealStatusBadgeClass(d.status)}`}>{dealStatusLabel(d.status)}</span>
                      </td>
                      <td className="td text-xs text-slate-600">{d.dueDate ? formatDate(d.dueDate) : '—'}</td>
                      <td className="td text-right text-xs font-semibold">{d.amount !== null && d.amount !== undefined ? formatINR(d.amount) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <ClipboardCheck className="h-4 w-4 text-indigo-600" />
            <p className="text-sm font-bold text-slate-900">Stock Count Updates by {staff.name} ({stockUpdates.length})</p>
          </div>
          {stockUpdates.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">This staff member has not updated any stock count items yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Count Date</th>
                    <th className="th">Item</th>
                    <th className="th">Batch</th>
                    <th className="th text-right">Computer</th>
                    <th className="th text-right">Physical</th>
                    <th className="th text-right">Difference</th>
                    <th className="th">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {stockUpdates.map((u) => (
                    <tr key={u.id} className="align-top">
                      <td className="td">{formatDate(u.countDate)}</td>
                      <td className="td">
                        <p className="font-semibold text-slate-900">{u.name}</p>
                        <p className="text-[11px] text-slate-500">{[u.itemCode, u.barcode].filter(Boolean).join(' · ')}</p>
                      </td>
                      <td className="td">{u.batchNo || '—'}</td>
                      <td className="td text-right">{u.computerStock}</td>
                      <td className="td text-right font-semibold">{u.physicalStock ?? '—'}</td>
                      <td className="td text-right font-bold">{u.difference === null ? '—' : u.difference > 0 ? `+${u.difference}` : u.difference}</td>
                      <td className="td">
                        {u.approvalStatus === 'APPROVED' ? (
                          <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> Approved
                          </span>
                        ) : (
                          <span className="badge border-amber-200 bg-amber-50 text-amber-800">Pending</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {stockCounts.length > 0 ? (
          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <p className="text-sm font-bold text-slate-900">Stock Count Sessions Created ({stockCounts.length})</p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Count Date</th>
                    <th className="th">Title</th>
                    <th className="th">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {stockCounts.map((s) => (
                    <tr key={s.id}>
                      <td className="td">{formatDate(s.countDate)}</td>
                      <td className="td">{s.title || 'Stock Count'}</td>
                      <td className="td">{s.status === 'COMPLETED' ? 'Closed' : 'Open'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
