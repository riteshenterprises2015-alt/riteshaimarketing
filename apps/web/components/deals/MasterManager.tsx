'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import Modal from '@/components/ui/Modal';
import {
  DEAL_PRIORITIES,
  DEAL_PRIORITY_LABELS,
  STAFF_MENU_KEYS,
  STAFF_MENU_LABELS,
  STAFF_PERMISSION_LABELS,
  STAFF_PERMISSION_LEVELS,
  formatDate,
  normalizeStaffPermissions,
  priorityBadgeClass,
  priorityLabel,
  type ComplaintMasterRow,
  type StaffPermissionLevel,
  type StaffPermissions,
  type StaffRow,
  type TaskMasterRow,
} from '@/lib/deals';

function allViewPermissions(): StaffPermissions {
  const out = {} as StaffPermissions;
  for (const key of STAFF_MENU_KEYS) out[key] = 'VIEW';
  return out;
}

function allDeletePermissions(): StaffPermissions {
  const out = {} as StaffPermissions;
  for (const key of STAFF_MENU_KEYS) out[key] = 'DELETE';
  return out;
}

export type MasterKind = 'staff' | 'task' | 'complaint';

interface MasterConfig {
  eyebrow: string;
  title: string;
  subtitle: string;
  listPath: string;
  listKey: string;
  itemKey: string;
  addLabel: string;
  editLabel: string;
  entityName: string;
  emptyTitle: string;
  emptyHint: string;
  icon: any;
  deleteNote: string;
}

const CONFIG: Record<MasterKind, MasterConfig> = {
  staff: {
    eyebrow: 'Master · Staff',
    title: 'Staff Master',
    subtitle:
      'Salesmen and field staff. Assign them to outlets in Outlet Master and to complaints, tasks and outstanding deals.',
    listPath: '/api/staff',
    listKey: 'staff',
    itemKey: 'staff',
    addLabel: 'Add Staff',
    editLabel: 'Edit Staff Member',
    entityName: 'staff member',
    emptyTitle: 'No staff members yet',
    emptyHint: 'Add your salesmen and field staff so outlets and deals can be assigned to them.',
    icon: UserCheck,
    deleteNote: 'This removes the staff member from Staff Master.',
  },
  task: {
    eyebrow: 'Master · Task',
    title: 'Task Master',
    subtitle:
      'Reusable task types for outlet visits — stock checks, display setup, collections and more. Pick them while adding a Task deal.',
    listPath: '/api/task-masters',
    listKey: 'taskMasters',
    itemKey: 'taskMaster',
    addLabel: 'Add Task Type',
    editLabel: 'Edit Task Type',
    entityName: 'task',
    emptyTitle: 'No task types yet',
    emptyHint: 'Create the tasks your field team repeats, so they can be picked in one click on Task deals.',
    icon: ClipboardList,
    deleteNote: 'Existing task deals keep their saved title and details.',
  },
  complaint: {
    eyebrow: 'Master · Complaint',
    title: 'Complaint Master',
    subtitle:
      'Reusable complaint types with a default priority. Pick them while logging a Complaint deal for an outlet.',
    listPath: '/api/complaint-masters',
    listKey: 'complaintMasters',
    itemKey: 'complaintMaster',
    addLabel: 'Add Complaint Type',
    editLabel: 'Edit Complaint Type',
    entityName: 'complaint type',
    emptyTitle: 'No complaint types yet',
    emptyHint: 'Add the complaints you hear often so your team can log them consistently.',
    icon: AlertCircle,
    deleteNote: 'Existing complaint deals keep their saved title and details.',
  },
};

interface MasterRow {
  id: string;
  isActive: boolean;
  createdAt: string | null;
  name?: string;
  title?: string;
  phone?: string;
  email?: string;
  designation?: string;
  employeeCode?: string;
  area?: string;
  route?: string;
  outletCount?: number;
  category?: string;
  defaultPriority?: string;
  description?: string;
  loginId?: string;
  hasPassword?: boolean;
  portalEnabled?: boolean;
  permissions?: StaffPermissions;
  lastLoginAt?: string | null;
  defaultStaffId?: string | null;
  defaultStaff?: { id: string; name: string } | null;
}

interface FormState {
  name: string;
  title: string;
  phone: string;
  email: string;
  designation: string;
  employeeCode: string;
  area: string;
  route: string;
  category: string;
  defaultPriority: string;
  description: string;
  isActive: boolean;
  loginId: string;
  password: string;
  permissions: StaffPermissions;
  defaultStaffId: string;
}

const EMPTY_FORM: FormState = {
  name: '',
  title: '',
  phone: '',
  email: '',
  designation: '',
  employeeCode: '',
  area: '',
  route: '',
  category: '',
  defaultPriority: 'MEDIUM',
  description: '',
  isActive: true,
  loginId: '',
  password: '',
  permissions: allViewPermissions(),
  defaultStaffId: '',
};

function formFromRow(kind: MasterKind, row: MasterRow): FormState {
  return {
    name: (kind === 'complaint' ? row.name : kind === 'staff' ? row.name : '') || '',
    title: (kind === 'task' ? row.title : '') || '',
    phone: row.phone || '',
    email: row.email || '',
    designation: row.designation || '',
    employeeCode: row.employeeCode || '',
    area: row.area || '',
    route: row.route || '',
    category: row.category || '',
    defaultPriority: row.defaultPriority || 'MEDIUM',
    description: row.description || '',
    isActive: row.isActive !== false,
    loginId: row.loginId || '',
    password: '',
    permissions: row.permissions ? normalizeStaffPermissions(row.permissions) : allViewPermissions(),
    defaultStaffId: row.defaultStaffId || '',
  };
}

const inputCls = 'input !py-2';
const GRID_CLS = 'grid grid-cols-1 gap-4 sm:grid-cols-2';

/**
 * Shared CRUD screen for Staff Master, Task Master and Complaint Master.
 */
export default function MasterManager({ kind }: { kind: MasterKind }) {
  const config = CONFIG[kind];
  const Icon = config.icon;

  const [rows, setRows] = useState<MasterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editRow, setEditRow] = useState<MasterRow | null>(null);
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [staffOptions, setStaffOptions] = useState<StaffRow[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<MasterRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const seqRef = useRef(0);
  const hasRowsRef = useRef(false);
  hasRowsRef.current = rows.length > 0;

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    if (hasRowsRef.current) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      const suffix = params.toString() ? `?${params.toString()}` : '';
      const res = await api.get<Record<string, any>>(`${config.listPath}${suffix}`);
      if (seq !== seqRef.current) return;
      const list = Array.isArray(res?.[config.listKey]) ? res[config.listKey] : [];
      setRows(list);
    } catch (err: any) {
      if (seq !== seqRef.current) return;
      setError(err?.message || `Could not load ${config.title}. Please try again.`);
    } finally {
      if (seq === seqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [config.listPath, config.listKey, config.title, q]);

  useEffect(() => {
    void load();
  }, [load, reloadTick]);

  useEffect(() => {
    if (kind !== 'task') return;
    let cancelled = false;
    api
      .get<{ staff: StaffRow[] }>('/api/staff?activeOnly=true')
      .then((res) => {
        if (!cancelled) setStaffOptions(Array.isArray(res?.staff) ? res.staff : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [kind, reloadTick]);

  useEffect(() => {
    setRows([]);
    setLoading(true);
    setError('');
    setNotice('');
    setQ('');
    setQInput('');
    setFormOpen(false);
    setDeleteTarget(null);
    setEditRow(null);
  }, [kind]);

  const openCreate = () => {
    setEditRow(null);
    setForm({ ...EMPTY_FORM });
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (row: MasterRow) => {
    setEditRow(row);
    setForm(formFromRow(kind, row));
    setFormError('');
    setFormOpen(true);
  };

  const set = (patch: Partial<FormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const submitForm = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setFormError('');
    let payload: Record<string, any>;
    if (kind === 'staff') {
      if (!form.name.trim()) {
        setFormError('Staff name is required.');
        return;
      }
      if (form.loginId.trim() && form.password.trim() && form.password.trim().length < 4) {
        setFormError('Password must be at least 4 characters.');
        return;
      }
      if (!editRow && form.loginId.trim() && !form.password.trim()) {
        setFormError('Set a password (at least 4 characters) for this User ID.');
        return;
      }
      if (form.password.trim() && !form.loginId.trim()) {
        setFormError('Enter a User ID before setting a password.');
        return;
      }
      payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        designation: form.designation.trim(),
        employeeCode: form.employeeCode.trim(),
        area: form.area.trim(),
        route: form.route.trim(),
        isActive: form.isActive,
        loginId: form.loginId.trim(),
        permissions: form.permissions,
      };
      if (form.password.trim()) payload.password = form.password;
    } else if (kind === 'task') {
      if (!form.title.trim()) {
        setFormError('Task title is required.');
        return;
      }
      payload = {
        title: form.title.trim(),
        category: form.category.trim(),
        defaultPriority: form.defaultPriority,
        description: form.description.trim(),
        isActive: form.isActive,
        defaultStaffId: form.defaultStaffId || null,
      };
    } else {
      if (!form.name.trim()) {
        setFormError('Complaint name is required.');
        return;
      }
      payload = {
        name: form.name.trim(),
        defaultPriority: form.defaultPriority,
        description: form.description.trim(),
        isActive: form.isActive,
      };
    }

    setSaving(true);
    try {
      if (editRow) {
        const res = await api.patch<Record<string, any>>(`${config.listPath}/${editRow.id}`, payload);
        setNotice(res.message || 'Changes saved.');
      } else {
        const res = await api.post<Record<string, any>>(config.listPath, payload);
        setNotice(res.message || 'Added.');
      }
      setFormOpen(false);
      setEditRow(null);
      setReloadTick((n) => n + 1);
    } catch (err: any) {
      setFormError(err?.message || `Could not save this ${config.entityName}. Please try again.`);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await api.delete<{ message: string }>(`${config.listPath}/${deleteTarget.id}`);
      setNotice(res.message || 'Deleted.');
      setDeleteTarget(null);
      setReloadTick((n) => n + 1);
    } catch (err: any) {
      setDeleteError(err?.message || `Could not delete this ${config.entityName}.`);
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = rows.filter((r) => r.isActive !== false).length;
  const inactiveCount = rows.length - activeCount;
  const rowLabel = (row: MasterRow) => (kind === 'task' ? row.title || '' : row.name || '');
  const deleteBlocked = kind === 'staff' && Number(deleteTarget?.outletCount || 0) > 0;

  return (
    <div className="app-page">
      <div className="container-app">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="eyebrow">{config.eyebrow}</span>
            <h1 className="page-title mt-1">{config.title}</h1>
            <p className="page-subtitle max-w-3xl">{config.subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              disabled={loading || refreshing}
              className="btn-secondary h-10"
              aria-label={`Refresh ${config.title}`}
            >
              <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={openCreate} className="btn-primary h-10" data-master-add>
              <Plus className="h-4 w-4" /> {config.addLabel}
            </button>
          </div>
        </div>

        {notice ? (
          <div className="alert-success mb-4" role="status" data-master-notice>
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice('')}
              className="text-xs font-semibold underline"
              aria-label="Dismiss message"
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {error ? (
          <div className="alert-error mb-4" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{error}</span>
            <button
              type="button"
              onClick={() => {
                setError('');
                setReloadTick((n) => n + 1);
              }}
              className="text-xs font-semibold underline"
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* Summary + search */}
        <div className="mb-4 grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="card flex items-center gap-5 px-4 py-3 lg:col-span-5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Total</p>
              <p className="text-2xl font-extrabold text-slate-900" data-master-total>
                {loading ? '—' : rows.length}
              </p>
            </div>
            <div className="h-9 w-px bg-slate-200" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Active</p>
              <p className="text-2xl font-extrabold text-emerald-700">{loading ? '—' : activeCount}</p>
            </div>
            <div className="h-9 w-px bg-slate-200" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Inactive</p>
              <p className="text-2xl font-extrabold text-slate-500">{loading ? '—' : inactiveCount}</p>
            </div>
          </div>
          <form
            className="card flex flex-wrap items-end gap-2 p-3.5 lg:col-span-7"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput.trim());
            }}
          >
            <div className="min-w-[200px] flex-1">
              <label className="label !mb-1 text-xs" htmlFor={`master-search-${kind}`}>
                Search {config.title}
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id={`master-search-${kind}`}
                  className={`${inputCls} !pl-9`}
                  placeholder={
                    kind === 'staff'
                      ? 'Name, phone, employee code, area, route...'
                      : kind === 'task'
                        ? 'Task title, category...'
                        : 'Complaint name...'
                  }
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  maxLength={120}
                />
              </div>
            </div>
            <button type="submit" className="btn-secondary h-10 px-4 text-xs">
              <Search className="h-3.5 w-3.5" /> Search
            </button>
            {q ? (
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setQInput('');
                }}
                className="btn-ghost h-10 px-3 text-xs"
              >
                <X className="h-3.5 w-3.5" /> Clear
              </button>
            ) : null}
          </form>
        </div>

        {/* Table */}
        {loading ? (
          <div className="card flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading {config.title.toLowerCase()}...
          </div>
        ) : rows.length === 0 ? (
          <div className="card p-10 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-brand-600">
              <Icon className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">{q ? 'No matching results' : config.emptyTitle}</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              {q ? `Nothing matched “${q}”. Try a different keyword.` : config.emptyHint}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {q ? (
                <button
                  type="button"
                  onClick={() => {
                    setQ('');
                    setQInput('');
                  }}
                  className="btn-secondary h-10"
                >
                  <X className="h-4 w-4" /> Clear Search
                </button>
              ) : null}
              <button type="button" onClick={openCreate} className="btn-primary h-10" data-master-empty-add>
                <Plus className="h-4 w-4" /> {config.addLabel}
              </button>
            </div>
          </div>
        ) : (
          <div className={`table-shell transition ${refreshing ? 'opacity-70' : ''}`} data-master-table={kind}>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    {kind === 'staff' ? (
                      <>
                        <th className="th">Staff Member</th>
                        <th className="th">Contact</th>
                        <th className="th">Employee Code</th>
                        <th className="th">Area / Route</th>
                        <th className="th">Outlets</th>
                        <th className="th">Portal Login</th>
                        <th className="th">Last Login</th>
                        <th className="th">Status</th>
                      </>
                    ) : (
                      <>
                        <th className="th">{kind === 'task' ? 'Task' : 'Complaint Type'}</th>
                        <th className="th">{kind === 'task' ? 'Category' : 'Default Priority'}</th>
                        {kind === 'task' ? <th className="th">Default Staff</th> : null}
                        {kind === 'task' ? <th className="th">Default Priority</th> : null}
                        <th className="th">Status</th>
                      </>
                    )}
                    <th className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {rows.map((row) => (
                    <tr key={row.id} className="align-top hover:bg-slate-50/60" data-master-row={row.id}>
                      {kind === 'staff' ? (
                        <>
                          <td className="td">
                            <p className="font-semibold text-slate-900">{row.name}</p>
                            {row.designation ? <p className="mt-0.5 text-xs text-slate-500">{row.designation}</p> : null}
                          </td>
                          <td className="td">
                            <p className="text-xs text-slate-700">{row.phone || <span className="text-slate-400">No phone</span>}</p>
                            {row.email ? <p className="mt-0.5 text-xs text-slate-500">{row.email}</p> : null}
                          </td>
                          <td className="td">
                            {row.employeeCode ? (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                {row.employeeCode}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="td">
                            <p className="text-xs text-slate-700">{row.area || <span className="text-slate-400">No area</span>}</p>
                            {row.route ? <p className="mt-0.5 text-xs text-slate-500">{row.route}</p> : null}
                          </td>
                          <td className="td">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                              <Store className="h-3.5 w-3.5 text-slate-400" /> {Number(row.outletCount || 0)}
                            </span>
                          </td>
                          <td className="td">
                            {row.loginId ? (
                              <>
                                <p className="flex items-center gap-1 font-mono text-xs font-semibold text-slate-800">
                                  <KeyRound className="h-3 w-3 text-indigo-500" /> {row.loginId}
                                </p>
                                <span
                                  className={`badge mt-1 ${
                                    row.portalEnabled
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                      : 'border-amber-200 bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {row.portalEnabled ? 'Enabled' : 'Password not set'}
                                </span>
                              </>
                            ) : (
                              <span className="badge border-slate-200 bg-slate-50 text-slate-500">Not set</span>
                            )}
                          </td>
                          <td className="td text-xs text-slate-600">
                            {row.lastLoginAt ? formatDate(row.lastLoginAt) : <span className="text-slate-400">Never</span>}
                          </td>
                          <td className="td">
                            <span
                              className={`badge ${
                                row.isActive !== false
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-slate-200 bg-slate-100 text-slate-500'
                              }`}
                            >
                              {row.isActive !== false ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="td max-w-[420px]">
                            <p className="break-words font-semibold text-slate-900">
                              {kind === 'task' ? row.title : row.name}
                            </p>
                            {row.description ? (
                              <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">{row.description}</p>
                            ) : null}
                          </td>
                          {kind === 'task' ? (
                            <td className="td">
                              {row.category ? (
                                <span className="badge border-slate-200 bg-slate-50 text-slate-700">{row.category}</span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          ) : null}
                          {kind === 'task' ? (
                            <td className="td text-xs">
                              {row.defaultStaff?.name ? (
                                <span className="font-semibold text-slate-800">{row.defaultStaff.name}</span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          ) : null}
                          <td className="td">
                            <span className={`badge ${priorityBadgeClass(row.defaultPriority)}`}>
                              {priorityLabel(row.defaultPriority) || 'Medium'}
                            </span>
                          </td>
                          <td className="td">
                            <span
                              className={`badge ${
                                row.isActive !== false
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-slate-200 bg-slate-100 text-slate-500'
                              }`}
                            >
                              {row.isActive !== false ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                        </>
                      )}
                      <td className="td">
                        <div className="flex items-center justify-end gap-1.5">
                          {kind === 'staff' ? (
                            <Link
                              href={`/staff/${row.id}`}
                              className="btn-secondary btn-sm h-8"
                              aria-label={`Open dashboard for ${rowLabel(row)}`}
                              data-master-dashboard={row.id}
                            >
                              <LayoutDashboard className="h-3.5 w-3.5" /> Dashboard
                            </Link>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            className="btn-secondary btn-sm h-8"
                            aria-label={`Edit ${rowLabel(row)}`}
                            data-master-edit={row.id}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(row);
                            }}
                            className="btn-ghost btn-sm h-8 px-2.5 text-slate-500 hover:text-red-700"
                            aria-label={`Delete ${rowLabel(row)}`}
                            data-master-delete={row.id}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Create / edit modal */}
        <Modal
          open={formOpen}
          onClose={() => {
            if (saving) return;
            setFormOpen(false);
          }}
          title={editRow ? config.editLabel : config.addLabel}
          subtitle={
            kind === 'staff'
              ? 'Staff members appear as salesman options in Outlet Master and assignee options in deals.'
              : kind === 'task'
                ? 'Task types appear as quick picks when adding a Task deal.'
                : 'Complaint types appear as quick picks when logging a Complaint deal.'
          }
          icon={<Icon className="h-4 w-4" />}
          size={kind === 'staff' ? 'xl' : 'md'}
          testId={`master-form-modal-${kind}`}
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn-secondary h-10"
                onClick={() => setFormOpen(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="master-form"
                className="btn-primary h-10"
                disabled={saving}
                data-master-submit
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {saving ? 'Saving...' : editRow ? 'Save Changes' : config.addLabel}
              </button>
            </div>
          }
        >
          <form id="master-form" onSubmit={submitForm} className="space-y-4" noValidate>
            {formError ? (
              <div className="alert-error" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            ) : null}

            {kind === 'staff' ? (
              <div className={GRID_CLS}>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="master-name">
                    Staff Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="master-name"
                    className={inputCls}
                    placeholder="e.g. Amit Kumar"
                    value={form.name}
                    onChange={(e) => set({ name: e.target.value })}
                    maxLength={120}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="label" htmlFor="master-phone">
                    Phone
                  </label>
                  <input
                    id="master-phone"
                    className={inputCls}
                    placeholder="e.g. 9876543210"
                    value={form.phone}
                    onChange={(e) => set({ phone: e.target.value })}
                    maxLength={30}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="master-email">
                    Email
                  </label>
                  <input
                    id="master-email"
                    type="email"
                    className={inputCls}
                    placeholder="staff@example.com"
                    value={form.email}
                    onChange={(e) => set({ email: e.target.value })}
                    maxLength={160}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="master-designation">
                    Designation
                  </label>
                  <input
                    id="master-designation"
                    className={inputCls}
                    placeholder="e.g. Salesman, Field Executive"
                    value={form.designation}
                    onChange={(e) => set({ designation: e.target.value })}
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="master-employee-code">
                    Employee Code
                  </label>
                  <input
                    id="master-employee-code"
                    className={inputCls}
                    placeholder="e.g. EMP-01"
                    value={form.employeeCode}
                    onChange={(e) => set({ employeeCode: e.target.value })}
                    maxLength={40}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="master-area">
                    Area
                  </label>
                  <input
                    id="master-area"
                    className={inputCls}
                    placeholder="e.g. Vijay Nagar"
                    value={form.area}
                    onChange={(e) => set({ area: e.target.value })}
                    maxLength={120}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="master-route">
                    Route
                  </label>
                  <input
                    id="master-route"
                    className={inputCls}
                    placeholder="e.g. Route 1"
                    value={form.route}
                    onChange={(e) => set({ route: e.target.value })}
                    maxLength={120}
                  />
                </div>

                <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 sm:col-span-2">
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-indigo-700">
                    <KeyRound className="h-3.5 w-3.5" /> Staff Portal Login
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label" htmlFor="master-login-id">
                        User ID
                      </label>
                      <input
                        id="master-login-id"
                        className={inputCls}
                        placeholder="e.g. rahul01"
                        value={form.loginId}
                        onChange={(e) => set({ loginId: e.target.value })}
                        maxLength={60}
                        autoComplete="off"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Staff sign in at /staff/login with this User ID. Leave blank to disable portal login.
                      </p>
                    </div>
                    <div>
                      <label className="label" htmlFor="master-password">
                        Password {editRow ? '(leave blank to keep)' : ''}
                      </label>
                      <input
                        id="master-password"
                        type="password"
                        className={inputCls}
                        placeholder={editRow && editRow.hasPassword ? '•••••••• (unchanged)' : 'At least 4 characters'}
                        value={form.password}
                        onChange={(e) => set({ password: e.target.value })}
                        maxLength={120}
                        autoComplete="new-password"
                      />
                      {editRow?.hasPassword ? (
                        <p className="mt-1 text-[11px] text-emerald-700">A password is already set. Enter a new one only to change it.</p>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                      <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" /> Menu Permissions
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        className="btn-secondary btn-sm h-7 text-[11px]"
                        onClick={() => set({ permissions: allViewPermissions() })}
                      >
                        View Only
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm h-7 text-[11px]"
                        onClick={() => set({ permissions: allDeletePermissions() })}
                      >
                        Full Access
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm h-7 text-[11px]"
                        onClick={() => {
                          const hidden = {} as StaffPermissions;
                          for (const key of STAFF_MENU_KEYS) hidden[key] = 'HIDDEN';
                          set({ permissions: hidden });
                        }}
                      >
                        Hide All
                      </button>
                    </div>
                  </div>
                  <p className="mb-2 text-[11px] text-slate-500">
                    Not Seen = hidden from the staff menu. Only Print = can open and print records. View = can see.
                    New = can add and edit. Delete = can add, edit and delete.
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {STAFF_MENU_KEYS.map((key) => (
                      <div key={key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                        <span className="text-xs font-semibold text-slate-700">{STAFF_MENU_LABELS[key]}</span>
                        <select
                          className="input !w-auto !py-1 text-xs"
                          value={form.permissions[key] || 'VIEW'}
                          onChange={(e) =>
                            set({ permissions: { ...form.permissions, [key]: e.target.value as StaffPermissionLevel } })
                          }
                          aria-label={`Permission for ${STAFF_MENU_LABELS[key]}`}
                          data-staff-perm={key}
                        >
                          {STAFF_PERMISSION_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {STAFF_PERMISSION_LABELS[lvl]}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : kind === 'task' ? (
              <div className={GRID_CLS}>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="master-title">
                    Task Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="master-title"
                    className={inputCls}
                    placeholder="e.g. Check display stock and share photos"
                    value={form.title}
                    onChange={(e) => set({ title: e.target.value })}
                    maxLength={160}
                    autoFocus
                  />
                </div>
                <div>
                  <label className="label" htmlFor="master-category">
                    Category
                  </label>
                  <input
                    id="master-category"
                    className={inputCls}
                    placeholder="e.g. Merchandising, Collection"
                    value={form.category}
                    onChange={(e) => set({ category: e.target.value })}
                    maxLength={80}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="master-priority">
                    Default Priority
                  </label>
                  <select
                    id="master-priority"
                    className={inputCls}
                    value={form.defaultPriority}
                    onChange={(e) => set({ defaultPriority: e.target.value })}
                  >
                    {DEAL_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {DEAL_PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="master-default-staff">
                    Default Staff
                  </label>
                  <select
                    id="master-default-staff"
                    className={inputCls}
                    value={form.defaultStaffId}
                    onChange={(e) => set({ defaultStaffId: e.target.value })}
                    data-task-default-staff
                  >
                    <option value="">No default staff</option>
                    {staffOptions.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                        {st.designation ? ` — ${st.designation}` : ''}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    When this task type is picked while adding a Task deal, this staff member is selected automatically.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="master-description">
                    Description
                  </label>
                  <textarea
                    id="master-description"
                    className={`${inputCls} min-h-[80px]`}
                    placeholder="What should the field staff do for this task?"
                    value={form.description}
                    onChange={(e) => set({ description: e.target.value })}
                    rows={3}
                    maxLength={2000}
                  />
                </div>
              </div>
            ) : (
              <div className={GRID_CLS}>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="master-name">
                    Complaint Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="master-name"
                    className={inputCls}
                    placeholder="e.g. Damaged packaging in last lot"
                    value={form.name}
                    onChange={(e) => set({ name: e.target.value })}
                    maxLength={160}
                    autoFocus
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="master-priority">
                    Default Priority
                  </label>
                  <select
                    id="master-priority"
                    className={inputCls}
                    value={form.defaultPriority}
                    onChange={(e) => set({ defaultPriority: e.target.value })}
                  >
                    {DEAL_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {DEAL_PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Pre-filled when this complaint type is chosen while logging a complaint.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="master-description">
                    Description
                  </label>
                  <textarea
                    id="master-description"
                    className={`${inputCls} min-h-[80px]`}
                    placeholder="Guidance for the team on when to use this complaint type"
                    value={form.description}
                    onChange={(e) => set({ description: e.target.value })}
                    rows={3}
                    maxLength={2000}
                  />
                </div>
              </div>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                checked={form.isActive}
                onChange={(e) => set({ isActive: e.target.checked })}
              />
              Active (shown in dropdowns when adding deals)
            </label>
          </form>
        </Modal>

        {/* Delete confirm */}
        <Modal
          open={!!deleteTarget}
          onClose={() => {
            if (deleting) return;
            setDeleteTarget(null);
            setDeleteError('');
          }}
          title={`Delete ${config.entityName}?`}
          subtitle={deleteTarget ? rowLabel(deleteTarget) : undefined}
          icon={<Trash2 className="h-4 w-4" />}
          size="sm"
          testId={`master-delete-modal-${kind}`}
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn-secondary h-10"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError('');
                }}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger h-10"
                onClick={() => void confirmDelete()}
                disabled={deleting || deleteBlocked}
                data-master-delete-confirm
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {deleting ? 'Deleting...' : `Delete ${config.entityName}`}
              </button>
            </div>
          }
        >
          {deleteError ? (
            <div className="alert-error mb-3" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{deleteError}</span>
            </div>
          ) : null}
          {deleteBlocked ? (
            <div className="alert-warning" role="status">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                This staff member is assigned to {deleteTarget?.outletCount} outlet
                {Number(deleteTarget?.outletCount) === 1 ? '' : 's'}. Reassign those outlets in Outlet Master (or
                deactivate the staff member instead) before deleting.
              </span>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-slate-600">
              {config.deleteNote} This action cannot be undone.
            </p>
          )}
        </Modal>
      </div>
    </div>
  );
}
