/**
 * Field Sales Master CRUD: Staff Master, Task Master and Complaint Master.
 *
 * Strict per-user isolation for every role: rows are always filtered and
 * written with ownerId = signed-in user id.
 *
 * GET/POST      /api/staff              PATCH/DELETE /api/staff/:id
 * GET/POST      /api/task-masters       PATCH/DELETE /api/task-masters/:id
 * GET/POST      /api/complaint-masters  PATCH/DELETE /api/complaint-masters/:id
 */
import { Router, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { db } from '../../lib/db';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth';
import {
  DEAL_PRIORITIES,
  normalizeStaffPermissions,
} from '../../services/deals';

const router = Router();

// Path-scoped auth: this router is mounted at /api, so an unscoped
// router.use(authenticate) would intercept unrelated routes (e.g. /api/cron).
for (const base of ['/staff', '/task-masters', '/complaint-masters']) {
  router.use(base, authenticate);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const optionalEmail = z
  .string()
  .trim()
  .max(160, 'Email is too long.')
  .optional()
  .nullable()
  .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.');

const prioritySchema = z.preprocess(
  (v) => String(v ?? 'MEDIUM').trim().toUpperCase(),
  z.enum(DEAL_PRIORITIES, { message: `Priority must be one of: ${DEAL_PRIORITIES.join(', ')}.` })
);

const isActiveSchema = z.preprocess((v) => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'string') return v === 'true' || v === '1';
  return Boolean(v);
}, z.boolean().optional());

const StaffCreateSchema = z.object({
  name: z.string().trim().min(1, 'Staff name is required.').max(120, 'Staff name is too long.'),
  phone: z.string().trim().max(30, 'Phone number is too long.').optional().nullable(),
  email: optionalEmail,
  designation: z.string().trim().max(80, 'Designation is too long.').optional().nullable(),
  employeeCode: z.string().trim().max(40, 'Employee code is too long.').optional().nullable(),
  area: z.string().trim().max(120, 'Area is too long.').optional().nullable(),
  route: z.string().trim().max(120, 'Route is too long.').optional().nullable(),
  loginId: z.string().trim().max(60, 'User ID is too long.').optional().nullable(),
  password: z.string().max(120, 'Password is too long.').optional().nullable(),
  permissions: z.record(z.string(), z.unknown()).optional().nullable(),
  isActive: isActiveSchema,
});
const StaffUpdateSchema = StaffCreateSchema.partial();

const TaskMasterCreateSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required.').max(160, 'Task title is too long.'),
  category: z.string().trim().max(80, 'Category is too long.').optional().nullable(),
  defaultPriority: prioritySchema.optional(),
  description: z.string().trim().max(2000, 'Description is too long.').optional().nullable(),
  defaultStaffId: z.string().trim().optional().nullable(),
  isActive: isActiveSchema,
});
const TaskMasterUpdateSchema = TaskMasterCreateSchema.partial();

const ComplaintMasterCreateSchema = z.object({
  name: z.string().trim().min(1, 'Complaint name is required.').max(160, 'Complaint name is too long.'),
  defaultPriority: prioritySchema.optional(),
  description: z.string().trim().max(2000, 'Description is too long.').optional().nullable(),
  isActive: isActiveSchema,
});
const ComplaintMasterUpdateSchema = ComplaintMasterCreateSchema.partial();

function cleanOrNull(value: unknown, max: number): string | null {
  const text = String(value ?? '').trim().slice(0, max);
  return text ? text : null;
}

function issueMessage(error: z.ZodError): string {
  return error.issues[0]?.message || 'Please check the submitted details and try again.';
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const d = new Date(value as any);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function audit(data: any): Promise<void> {
  try {
    await db.auditLog.create({ data });
  } catch {
    /* audit logging must never fail the main action */
  }
}

function serializeStaff(row: any, outletCount = 0) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone || '',
    email: row.email || '',
    designation: row.designation || '',
    employeeCode: row.employeeCode || '',
    area: row.area || '',
    route: row.route || '',
    loginId: row.loginId || '',
    hasPassword: !!row.passwordHash,
    portalEnabled: !!(row.loginId && row.passwordHash),
    permissions: normalizeStaffPermissions(row.permissions),
    lastLoginAt: iso(row.lastLoginAt),
    isActive: row.isActive !== false,
    outletCount,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function normalizeLoginId(value: unknown): string | null {
  const raw = String(value ?? '').trim().toLowerCase();
  return raw ? raw.slice(0, 60) : null;
}

async function hashStaffPassword(password: string): Promise<string> {
  return bcrypt.hash(password, Number(process.env.BCRYPT_SALT_ROUNDS) || 10);
}

function serializeTaskMaster(row: any) {
  return {
    id: row.id,
    title: row.title,
    category: row.category || '',
    defaultPriority: row.defaultPriority || 'MEDIUM',
    description: row.description || '',
    defaultStaffId: row.defaultStaffId || null,
    defaultStaff: row.defaultStaff ? { id: row.defaultStaff.id, name: row.defaultStaff.name } : null,
    isActive: row.isActive !== false,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function serializeComplaintMaster(row: any) {
  return {
    id: row.id,
    name: row.name,
    defaultPriority: row.defaultPriority || 'MEDIUM',
    description: row.description || '',
    isActive: row.isActive !== false,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

// ============================================================================
// Staff Master
// ============================================================================

router.get('/staff', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const activeOnly = String(req.query.activeOnly ?? '') === 'true';
  const where: Record<string, any> = { ownerId: user.id };
  if (activeOnly) where.isActive = true;
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q, mode: 'insensitive' } },
      { employeeCode: { contains: q, mode: 'insensitive' } },
      { area: { contains: q, mode: 'insensitive' } },
      { route: { contains: q, mode: 'insensitive' } },
      { designation: { contains: q, mode: 'insensitive' } },
    ];
  }
  const rows: any[] = await db.staff.findMany({
    where,
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    include: { _count: { select: { outlets: true } } },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    staff: (rows || []).map((r) => serializeStaff(r, Number(r?._count?.outlets ?? 0))),
    total: (rows || []).length,
  });
});

router.post('/staff', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const parsed = StaffCreateSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: issueMessage(parsed.error) });
  const input = parsed.data;
  const loginId = normalizeLoginId(input.loginId);
  const rawPassword = input.password === undefined || input.password === null ? '' : String(input.password);
  if (loginId && rawPassword.trim().length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters when a User ID is set.' });
  }
  if (!loginId && rawPassword.trim()) {
    return res.status(400).json({ error: 'Enter a User ID along with the password.' });
  }
  const passwordHash = loginId ? await hashStaffPassword(rawPassword) : null;
  const permissions = input.permissions ? normalizeStaffPermissions(input.permissions) : normalizeStaffPermissions(null);
  try {
    const created = await db.staff.create({
      data: {
        ownerId: user.id,
        name: input.name,
        phone: cleanOrNull(input.phone, 30),
        email: cleanOrNull(input.email, 160),
        designation: cleanOrNull(input.designation, 80),
        employeeCode: cleanOrNull(input.employeeCode, 40),
        area: cleanOrNull(input.area, 120),
        route: cleanOrNull(input.route, 120),
        loginId,
        passwordHash,
        permissions,
        isActive: input.isActive !== false,
      },
    });
    await audit({
      userId: user.id,
      action: 'staff_created',
      resourceType: 'staff',
      resourceId: created.id,
      details: { name: created.name, employeeCode: created.employeeCode },
    });
    res.status(201).json({ message: 'Staff member added.', staff: serializeStaff(created, 0) });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'This User ID is already used by another staff member. Choose a different User ID.' });
    }
    throw err;
  }
});

router.patch('/staff/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Staff member not found.' });
  const parsed = StaffUpdateSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: issueMessage(parsed.error) });
  const existing = await db.staff.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Staff member not found.' });
  const input = parsed.data;
  const data: Record<string, any> = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.phone !== undefined) data.phone = cleanOrNull(input.phone, 30);
  if (input.email !== undefined) data.email = cleanOrNull(input.email, 160);
  if (input.designation !== undefined) data.designation = cleanOrNull(input.designation, 80);
  if (input.employeeCode !== undefined) data.employeeCode = cleanOrNull(input.employeeCode, 40);
  if (input.area !== undefined) data.area = cleanOrNull(input.area, 120);
  if (input.route !== undefined) data.route = cleanOrNull(input.route, 120);
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (input.permissions !== undefined && input.permissions !== null) {
    data.permissions = normalizeStaffPermissions(input.permissions);
  }
  const rawPassword = input.password === undefined || input.password === null ? '' : String(input.password);
  if (input.loginId !== undefined) {
    const nextLogin = normalizeLoginId(input.loginId);
    if (!nextLogin) {
      data.loginId = null;
      data.passwordHash = null;
    } else {
      data.loginId = nextLogin;
      if (rawPassword.trim()) {
        if (rawPassword.trim().length < 4) {
          return res.status(400).json({ error: 'Password must be at least 4 characters.' });
        }
        data.passwordHash = await hashStaffPassword(rawPassword);
      } else if (!existing.passwordHash) {
        return res.status(400).json({ error: 'Set a password (at least 4 characters) for this User ID.' });
      }
    }
  } else if (rawPassword.trim()) {
    if (!existing.loginId) {
      return res.status(400).json({ error: 'Enter a User ID before setting a password.' });
    }
    if (rawPassword.trim().length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }
    data.passwordHash = await hashStaffPassword(rawPassword);
  }
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ error: 'No changes were provided.' });
  }
  let updated: any;
  try {
    updated = await db.staff.update({ where: { id: existing.id }, data });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'This User ID is already used by another staff member. Choose a different User ID.' });
    }
    throw err;
  }
  await audit({
    userId: user.id,
    action: 'staff_updated',
    resourceType: 'staff',
    resourceId: updated.id,
    details: { name: updated.name, fields: Object.keys(data) },
  });
  res.json({ message: 'Staff member updated.', staff: serializeStaff(updated) });
});

// GET /api/staff/:id/dashboard — owner view of one staff member's assigned work.
router.get('/staff/:id/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Staff member not found.' });
  const staff = await db.staff.findFirst({ where: { id, ownerId: user.id } });
  if (!staff) return res.status(404).json({ error: 'Staff member not found.' });
  const [outlets, deals, stockCounts, stockUpdates] = await Promise.all([
    db.outlet.findMany({
      where: { ownerId: user.id, salesmanId: id },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, outletCode: true, area: true, route: true, city: true, phone: true, color: true },
    }),
    db.outletDeal.findMany({
      where: { ownerId: user.id, assignedToId: id, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 300,
      include: {
        outlet: { select: { id: true, name: true, outletCode: true, area: true, route: true, color: true } },
      },
    }),
    db.stockCount.findMany({
      where: { ownerId: user.id, createdByStaffId: id },
      orderBy: { countDate: 'desc' },
      take: 20,
      select: { id: true, countDate: true, title: true, status: true },
    }),
    db.stockCountItem.findMany({
      where: { updatedByStaffId: id, stockCount: { ownerId: user.id } },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: { stockCount: { select: { id: true, countDate: true, title: true } } },
    }),
  ]);
  const byType: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  for (const d of deals as any[]) {
    byType[d.type] = (byType[d.type] || 0) + 1;
    byStatus[d.status] = (byStatus[d.status] || 0) + 1;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    staff: serializeStaff(staff, outlets.length),
    outlets,
    deals: (deals as any[]).map((d) => ({
      id: d.id,
      type: d.type,
      title: d.title,
      description: d.description || '',
      status: d.status,
      priority: d.priority || null,
      amount: d.amount ?? null,
      paidAmount: d.paidAmount ?? null,
      dueDate: iso(d.dueDate),
      createdAt: iso(d.createdAt),
      updatedAt: iso(d.updatedAt),
      outlet: d.outlet || null,
    })),
    summary: { totalDeals: deals.length, totalOutlets: outlets.length, byType, byStatus },
    stockCounts,
    stockUpdates: (stockUpdates as any[]).map((it) => ({
      id: it.id,
      stockCountId: it.stockCountId,
      name: it.name,
      itemCode: it.itemCode || '',
      barcode: it.barcode || '',
      batchNo: it.batchNo || '',
      physicalStock: it.physicalStock ?? null,
      computerStock: it.computerStock ?? 0,
      difference: it.difference ?? null,
      approvalStatus: it.approvalStatus,
      updatedAt: iso(it.updatedAt),
      countDate: iso(it.stockCount?.countDate),
    })),
  });
});

router.delete('/staff/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Staff member not found.' });
  const existing = await db.staff.findFirst({
    where: { id, ownerId: user.id },
    include: { _count: { select: { outlets: true, deals: true } } },
  });
  if (!existing) return res.status(404).json({ error: 'Staff member not found.' });
  const outletCount = Number((existing as any)._count?.outlets ?? 0);
  const dealCount = Number((existing as any)._count?.deals ?? 0);
  if (outletCount > 0 || dealCount > 0) {
    return res.status(409).json({
      error: `This staff member is assigned to ${outletCount} outlet(s) and ${dealCount} deal(s). Reassign them or mark the staff member inactive instead.`,
    });
  }
  await db.staff.delete({ where: { id: existing.id } });
  await audit({
    userId: user.id,
    action: 'staff_deleted',
    resourceType: 'staff',
    resourceId: existing.id,
    details: { name: existing.name },
  });
  res.json({ ok: true, message: 'Staff member removed.' });
});

// ============================================================================
// Task Master
// ============================================================================

router.get('/task-masters', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const activeOnly = String(req.query.activeOnly ?? '') === 'true';
  const where: Record<string, any> = { ownerId: user.id };
  if (activeOnly) where.isActive = true;
  if (q) {
    where.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { category: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
    ];
  }
  const rows = await db.taskMaster.findMany({
    where,
    orderBy: [{ isActive: 'desc' }, { title: 'asc' }],
    include: { defaultStaff: { select: { id: true, name: true } } },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ taskMasters: (rows || []).map(serializeTaskMaster), total: (rows || []).length });
});

router.post('/task-masters', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const parsed = TaskMasterCreateSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: issueMessage(parsed.error) });
  const input = parsed.data;
  let defaultStaffId: string | null = null;
  if (input.defaultStaffId) {
    if (!UUID_RE.test(input.defaultStaffId)) return res.status(400).json({ error: 'The selected staff member was not found.' });
    const staff = await db.staff.findFirst({ where: { id: input.defaultStaffId, ownerId: user.id }, select: { id: true } });
    if (!staff) return res.status(400).json({ error: 'The selected staff member was not found in your Staff Master.' });
    defaultStaffId = staff.id;
  }
  const created = await db.taskMaster.create({
    data: {
      ownerId: user.id,
      title: input.title,
      category: cleanOrNull(input.category, 80),
      defaultPriority: input.defaultPriority || 'MEDIUM',
      description: cleanOrNull(input.description, 2000),
      defaultStaffId,
      isActive: input.isActive !== false,
    },
    include: { defaultStaff: { select: { id: true, name: true } } },
  });
  await audit({
    userId: user.id,
    action: 'task_master_created',
    resourceType: 'task_master',
    resourceId: created.id,
    details: { title: created.title },
  });
  res.status(201).json({ message: 'Task added to Task Master.', taskMaster: serializeTaskMaster(created) });
});

router.patch('/task-masters/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Task not found.' });
  const parsed = TaskMasterUpdateSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: issueMessage(parsed.error) });
  const existing = await db.taskMaster.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Task not found.' });
  const input = parsed.data;
  const data: Record<string, any> = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.category !== undefined) data.category = cleanOrNull(input.category, 80);
  if (input.defaultPriority !== undefined) data.defaultPriority = input.defaultPriority;
  if (input.description !== undefined) data.description = cleanOrNull(input.description, 2000);
  if (input.defaultStaffId !== undefined) {
    if (!input.defaultStaffId) data.defaultStaffId = null;
    else {
      if (!UUID_RE.test(input.defaultStaffId)) return res.status(400).json({ error: 'The selected staff member was not found.' });
      const staff = await db.staff.findFirst({ where: { id: input.defaultStaffId, ownerId: user.id }, select: { id: true } });
      if (!staff) return res.status(400).json({ error: 'The selected staff member was not found in your Staff Master.' });
      data.defaultStaffId = staff.id;
    }
  }
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (Object.keys(data).length === 0) return res.status(400).json({ error: 'No changes were provided.' });
  const updated = await db.taskMaster.update({
    where: { id: existing.id },
    data,
    include: { defaultStaff: { select: { id: true, name: true } } },
  });
  await audit({
    userId: user.id,
    action: 'task_master_updated',
    resourceType: 'task_master',
    resourceId: updated.id,
    details: { title: updated.title, fields: Object.keys(data) },
  });
  res.json({ message: 'Task updated.', taskMaster: serializeTaskMaster(updated) });
});

router.delete('/task-masters/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Task not found.' });
  const existing = await db.taskMaster.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Task not found.' });
  await db.taskMaster.delete({ where: { id: existing.id } });
  await audit({
    userId: user.id,
    action: 'task_master_deleted',
    resourceType: 'task_master',
    resourceId: existing.id,
    details: { title: existing.title },
  });
  res.json({ ok: true, message: 'Task removed from Task Master.' });
});

// ============================================================================
// Complaint Master
// ============================================================================

router.get('/complaint-masters', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const activeOnly = String(req.query.activeOnly ?? '') === 'true';
  const where: Record<string, any> = { ownerId: user.id };
  if (activeOnly) where.isActive = true;
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
    ];
  }
  const rows = await db.complaintMaster.findMany({
    where,
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ complaintMasters: (rows || []).map(serializeComplaintMaster), total: (rows || []).length });
});

router.post('/complaint-masters', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const parsed = ComplaintMasterCreateSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: issueMessage(parsed.error) });
  const input = parsed.data;
  const created = await db.complaintMaster.create({
    data: {
      ownerId: user.id,
      name: input.name,
      defaultPriority: input.defaultPriority || 'MEDIUM',
      description: cleanOrNull(input.description, 2000),
      isActive: input.isActive !== false,
    },
  });
  await audit({
    userId: user.id,
    action: 'complaint_master_created',
    resourceType: 'complaint_master',
    resourceId: created.id,
    details: { name: created.name },
  });
  res.status(201).json({ message: 'Complaint added to Complaint Master.', complaintMaster: serializeComplaintMaster(created) });
});

router.patch('/complaint-masters/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Complaint type not found.' });
  const parsed = ComplaintMasterUpdateSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: issueMessage(parsed.error) });
  const existing = await db.complaintMaster.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Complaint type not found.' });
  const input = parsed.data;
  const data: Record<string, any> = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.defaultPriority !== undefined) data.defaultPriority = input.defaultPriority;
  if (input.description !== undefined) data.description = cleanOrNull(input.description, 2000);
  if (input.isActive !== undefined) data.isActive = input.isActive;
  if (Object.keys(data).length === 0) return res.status(400).json({ error: 'No changes were provided.' });
  const updated = await db.complaintMaster.update({ where: { id: existing.id }, data });
  await audit({
    userId: user.id,
    action: 'complaint_master_updated',
    resourceType: 'complaint_master',
    resourceId: updated.id,
    details: { name: updated.name, fields: Object.keys(data) },
  });
  res.json({ message: 'Complaint type updated.', complaintMaster: serializeComplaintMaster(updated) });
});

router.delete('/complaint-masters/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const id = String(req.params.id || '');
  if (!UUID_RE.test(id)) return res.status(404).json({ error: 'Complaint type not found.' });
  const existing = await db.complaintMaster.findFirst({ where: { id, ownerId: user.id } });
  if (!existing) return res.status(404).json({ error: 'Complaint type not found.' });
  await db.complaintMaster.delete({ where: { id: existing.id } });
  await audit({
    userId: user.id,
    action: 'complaint_master_deleted',
    resourceType: 'complaint_master',
    resourceId: existing.id,
    details: { name: existing.name },
  });
  res.json({ ok: true, message: 'Complaint type removed from Complaint Master.' });
});

export default router;
