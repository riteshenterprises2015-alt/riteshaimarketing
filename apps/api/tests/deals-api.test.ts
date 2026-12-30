import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock, getBusinessProfileMock, catalogProductsMock } = vi.hoisted(() => {
  const dbMock: any = {
    outlet: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    staff: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    taskMaster: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    complaintMaster: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    outletDeal: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    order: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  };
  return {
    dbMock,
    getBusinessProfileMock: vi.fn(),
    catalogProductsMock: vi.fn(),
  };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('../src/services/business-profile', () => ({ getBusinessProfile: getBusinessProfileMock }));
vi.mock('../src/services/catalog', () => ({ catalogProductsFromProfile: catalogProductsMock }));

import { env } from '../src/config';
import mastersRoutes from '../src/modules/deals/masters-routes';
import outletsRoutes from '../src/modules/deals/outlets-routes';
import dealsRoutes from '../src/modules/deals/deals-routes';
import ordersRoutes from '../src/modules/orders/routes';
import cronRoutes from '../src/modules/cron/routes';
import { parseSheetBuffer } from '../src/lib/sheet-reader';

// Same mount order as app.ts (new routers mounted before /api/cron).
const app = express();
app.use(express.json());
app.use('/api', ordersRoutes);
app.use('/api', mastersRoutes);
app.use('/api', outletsRoutes);
app.use('/api', dealsRoutes);
app.use('/api/cron', cronRoutes);

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OUTLET_A = '11111111-1111-4111-8111-111111111111';
const OUTLET_B = '22222222-2222-4222-8222-222222222222';
const STAFF_A = '33333333-3333-4333-8333-333333333333';
const STAFF_B = '44444444-4444-4444-8444-444444444444';
const DEAL_A = '55555555-5555-4555-8555-555555555555';
const ORDER_A = '66666666-6666-4666-8666-666666666666';
const MASTER_ID = '77777777-7777-4777-8777-777777777777';

function tokenFor(userId: string, role: 'OWNER' | 'ADMIN' | 'MARKETER' | 'VIEWER' = 'OWNER', email = `${userId.slice(0, 4)}@shop.in`) {
  return jwt.sign({ userId, email, role }, env.JWT_SECRET as jwt.Secret, { expiresIn: '5m' });
}

function makeStaff(overrides: Record<string, any> = {}) {
  return {
    id: STAFF_A,
    ownerId: USER_A,
    name: 'Amit Kumar',
    phone: '9876500001',
    email: null,
    designation: 'Salesman',
    employeeCode: 'EMP-01',
    area: 'Vijay Nagar',
    route: 'Route 1',
    isActive: true,
    createdAt: new Date('2026-12-29T08:00:00.000Z'),
    updatedAt: new Date('2026-12-29T08:00:00.000Z'),
    ...overrides,
  };
}

function makeOutlet(overrides: Record<string, any> = {}) {
  return {
    id: OUTLET_A,
    ownerId: USER_A,
    outletCode: 'OUT-ABC123',
    name: 'Shree Balaji Traders',
    contactPerson: 'Rakesh Sharma',
    phone: '9876543210',
    email: 'balaji@example.com',
    address: '12 MG Road',
    area: 'Vijay Nagar',
    route: 'Route 1',
    city: 'Indore',
    state: 'Madhya Pradesh',
    pincode: '452010',
    category: 'Retailer',
    gstin: null,
    latitude: 22.7533,
    longitude: 75.8937,
    creditLimit: 50000,
    notes: null,
    isActive: true,
    source: 'MANUAL',
    salesmanId: STAFF_A,
    salesman: { id: STAFF_A, name: 'Amit Kumar' },
    createdAt: new Date('2026-12-29T08:00:00.000Z'),
    updatedAt: new Date('2026-12-29T08:00:00.000Z'),
    ...overrides,
  };
}

function makeDeal(overrides: Record<string, any> = {}) {
  const outlet = makeOutlet();
  return {
    id: DEAL_A,
    ownerId: USER_A,
    outletId: OUTLET_A,
    type: 'COMPLAINT',
    title: 'Damaged packaging',
    description: '',
    status: 'OPEN',
    priority: 'MEDIUM',
    amount: null,
    paidAmount: null,
    quantity: null,
    productName: null,
    batchNo: null,
    dueDate: null,
    expiryDate: null,
    orderId: null,
    assignedToId: STAFF_A,
    createdBy: USER_A,
    metadata: null,
    createdAt: new Date('2026-12-29T08:00:00.000Z'),
    updatedAt: new Date('2026-12-29T08:00:00.000Z'),
    outlet: {
      id: outlet.id,
      name: outlet.name,
      outletCode: outlet.outletCode,
      area: outlet.area,
      route: outlet.route,
      phone: outlet.phone,
      city: outlet.city,
    },
    assignedTo: { id: STAFF_A, name: 'Amit Kumar' },
    order: null,
    ...overrides,
  };
}

function resetMocks() {
  for (const model of ['outlet', 'staff', 'taskMaster', 'complaintMaster', 'outletDeal', 'order']) {
    for (const fn of Object.values(dbMock[model])) {
      (fn as any).mockReset();
    }
  }
  dbMock.auditLog.create.mockReset();
  getBusinessProfileMock.mockReset();
  catalogProductsMock.mockReset();
  dbMock.auditLog.create.mockResolvedValue({});
  getBusinessProfileMock.mockResolvedValue({ profile: {} });
  catalogProductsMock.mockReturnValue([]);
  dbMock.outletDeal.findMany.mockResolvedValue([]);
  dbMock.outletDeal.groupBy.mockResolvedValue([]);
}

beforeEach(() => {
  resetMocks();
});

// ============================================================================
// Auth + cron scoping
// ============================================================================

describe('deals routers authentication and mount order', () => {
  it('requires sign-in for every master / outlet / deal endpoint', async () => {
    const paths: Array<[string, string]> = [
      ['get', '/api/outlets'],
      ['get', '/api/outlets/options'],
      ['get', '/api/outlets/import/template'],
      ['post', '/api/outlets'],
      ['post', '/api/outlets/import/preview'],
      ['post', '/api/outlets/import'],
      ['get', `/api/outlets/${OUTLET_A}`],
      ['get', '/api/staff'],
      ['post', '/api/staff'],
      ['get', '/api/task-masters'],
      ['post', '/api/task-masters'],
      ['get', '/api/complaint-masters'],
      ['post', '/api/complaint-masters'],
      ['get', '/api/deals'],
      ['get', '/api/deals/summary'],
      ['post', '/api/deals'],
      ['patch', `/api/deals/${DEAL_A}`],
      ['delete', `/api/deals/${DEAL_A}`],
    ];
    for (const [method, path] of paths) {
      const res = await (request(app) as any)[method](path);
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(401);
    }
    expect(dbMock.outlet.findMany).not.toHaveBeenCalled();
    expect(dbMock.outletDeal.findMany).not.toHaveBeenCalled();
    expect(dbMock.staff.findMany).not.toHaveBeenCalled();
  });

  it('does not shadow the cron endpoint (scoped auth only)', async () => {
    const res = await request(app)
      .post('/api/cron/scheduled-posts')
      .set('Authorization', 'Bearer not-a-jwt-cron-secret');
    expect([401, 503]).toContain(res.status);
    expect(res.body.error).not.toBe('Invalid or expired token');
    if (res.status === 401) expect(res.body.error).toBe('Unauthorized cron request');
  });
});

// ============================================================================
// Staff Master
// ============================================================================

describe('Staff Master API', () => {
  it('lists only the signed-in user staff', async () => {
    dbMock.staff.findMany.mockResolvedValue([{ ...makeStaff(), _count: { outlets: 3 } }]);
    const res = await request(app).get('/api/staff?q=Amit&activeOnly=true').set('Authorization', `Bearer ${tokenFor(USER_A, 'OWNER')}`);
    expect(res.status).toBe(200);
    const arg = dbMock.staff.findMany.mock.calls[0][0];
    expect(arg.where.ownerId).toBe(USER_A);
    expect(arg.where.isActive).toBe(true);
    expect(arg.where.OR[0]).toEqual({ name: { contains: 'Amit', mode: 'insensitive' } });
    expect(res.body.staff[0]).toMatchObject({ id: STAFF_A, name: 'Amit Kumar', outletCount: 3, isActive: true });
  });

  it('creates staff under the signed-in user and ignores ownerId injected in the body', async () => {
    dbMock.staff.create.mockImplementation(async ({ data }: any) => makeStaff(data));
    const res = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ name: 'Amit Kumar', phone: '9876500001', ownerId: USER_B });
    expect(res.status).toBe(201);
    expect(dbMock.staff.create.mock.calls[0][0].data.ownerId).toBe(USER_A);
    expect(res.body.staff).toMatchObject({ name: 'Amit Kumar', phone: '9876500001' });
    expect(dbMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: USER_A, action: 'staff_created', resourceType: 'staff' }),
    });
  });

  it('validates staff input', async () => {
    const res = await request(app).post('/api/staff').set('Authorization', `Bearer ${tokenFor(USER_A)}`).send({ name: '' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Staff name is required.');
    const badEmail = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ name: 'Amit', email: 'not-an-email' });
    expect(badEmail.status).toBe(400);
    expect(dbMock.staff.create).not.toHaveBeenCalled();
  });

  it('never updates or deletes another user staff', async () => {
    dbMock.staff.findFirst.mockResolvedValue(null);
    const patch = await request(app)
      .patch(`/api/staff/${STAFF_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_B, 'OWNER')}`)
      .send({ name: 'Hacked' });
    expect(patch.status).toBe(404);
    expect(dbMock.staff.findFirst).toHaveBeenCalledWith({ where: { id: STAFF_A, ownerId: USER_B } });
    const del = await request(app).delete(`/api/staff/${STAFF_A}`).set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(del.status).toBe(404);
    expect(dbMock.staff.update).not.toHaveBeenCalled();
    expect(dbMock.staff.delete).not.toHaveBeenCalled();
  });

  it('blocks deleting staff that is still assigned to outlets or deals', async () => {
    dbMock.staff.findFirst.mockResolvedValue({ ...makeStaff(), _count: { outlets: 2, deals: 1 } });
    const res = await request(app).delete(`/api/staff/${STAFF_A}`).set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('2 outlet(s) and 1 deal(s)');
    expect(dbMock.staff.delete).not.toHaveBeenCalled();
  });

  it('updates own staff and deletes unassigned staff', async () => {
    dbMock.staff.findFirst.mockResolvedValueOnce(makeStaff());
    dbMock.staff.update.mockImplementation(async ({ data }: any) => makeStaff(data));
    const patch = await request(app)
      .patch(`/api/staff/${STAFF_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ name: 'Amit Kumar Jr', isActive: false });
    expect(patch.status).toBe(200);
    expect(dbMock.staff.update.mock.calls[0][0].data).toMatchObject({ name: 'Amit Kumar Jr', isActive: false });
    expect(patch.body.staff.isActive).toBe(false);

    dbMock.staff.findFirst.mockResolvedValueOnce(makeStaff());
    dbMock.staff.findFirst.mockResolvedValueOnce({ ...makeStaff(), _count: { outlets: 0, deals: 0 } });
    dbMock.staff.delete.mockResolvedValue(makeStaff());
    const res = await request(app).delete(`/api/staff/${STAFF_A}`).set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});

// ============================================================================
// Task Master + Complaint Master
// ============================================================================

describe('Task Master and Complaint Master API', () => {
  it('creates, lists, updates and deletes Task Master items inside the owner scope', async () => {
    dbMock.taskMaster.findMany.mockResolvedValue([
      { id: MASTER_ID, ownerId: USER_A, title: 'Check stock', category: 'Sales', defaultPriority: 'HIGH', description: null, isActive: true, createdAt: new Date(), updatedAt: new Date() },
    ]);
    const list = await request(app).get('/api/task-masters?q=stock').set('Authorization', `Bearer ${tokenFor(USER_A, 'MARKETER')}`);
    expect(list.status).toBe(200);
    expect(dbMock.taskMaster.findMany.mock.calls[0][0].where.ownerId).toBe(USER_A);
    expect(list.body.taskMasters[0]).toMatchObject({ title: 'Check stock', defaultPriority: 'HIGH' });

    dbMock.taskMaster.create.mockImplementation(async ({ data }: any) => ({ id: MASTER_ID, ...data, createdAt: new Date(), updatedAt: new Date() }));
    const created = await request(app)
      .post('/api/task-masters')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ title: 'Check stock', category: 'Sales', defaultPriority: 'high', ownerId: USER_B });
    expect(created.status).toBe(201);
    expect(dbMock.taskMaster.create.mock.calls[0][0].data).toMatchObject({ ownerId: USER_A, defaultPriority: 'HIGH' });
    expect(created.body.taskMaster.title).toBe('Check stock');

    dbMock.taskMaster.findFirst.mockResolvedValue(null);
    const otherPatch = await request(app)
      .patch(`/api/task-masters/${MASTER_ID}`)
      .set('Authorization', `Bearer ${tokenFor(USER_B)}`)
      .send({ title: 'Mine now' });
    expect(otherPatch.status).toBe(404);

    dbMock.taskMaster.findFirst.mockResolvedValue({ id: MASTER_ID, ownerId: USER_A, title: 'Check stock' });
    dbMock.taskMaster.delete.mockResolvedValue({});
    const del = await request(app).delete(`/api/task-masters/${MASTER_ID}`).set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(del.status).toBe(200);
  });

  it('validates Task Master and Complaint Master payloads', async () => {
    const badTask = await request(app).post('/api/task-masters').set('Authorization', `Bearer ${tokenFor(USER_A)}`).send({ title: ' ' });
    expect(badTask.status).toBe(400);
    const badPriority = await request(app)
      .post('/api/complaint-masters')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ name: 'Damaged box', defaultPriority: 'SUPER' });
    expect(badPriority.status).toBe(400);
    expect(dbMock.complaintMaster.create).not.toHaveBeenCalled();
  });

  it('creates Complaint Master items with ownerId isolation', async () => {
    dbMock.complaintMaster.create.mockImplementation(async ({ data }: any) => ({ id: MASTER_ID, ...data, createdAt: new Date(), updatedAt: new Date() }));
    const res = await request(app)
      .post('/api/complaint-masters')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ name: 'Damaged box', defaultPriority: 'HIGH', description: 'Packaging damaged in transit' });
    expect(res.status).toBe(201);
    expect(dbMock.complaintMaster.create.mock.calls[0][0].data).toMatchObject({
      ownerId: USER_A,
      name: 'Damaged box',
      defaultPriority: 'HIGH',
    });
  });
});

// ============================================================================
// Outlet Master
// ============================================================================

describe('Outlet Master API', () => {
  it('lists own outlets with area / route / salesman / search filters applied inside owner scope', async () => {
    dbMock.outlet.count.mockResolvedValue(1);
    dbMock.outlet.findMany.mockResolvedValue([makeOutlet()]);
    dbMock.outletDeal.groupBy.mockResolvedValue([
      { outletId: OUTLET_A, type: 'OUTSTANDING', status: 'OPEN', _count: { _all: 2 }, _sum: { amount: 1500, paidAmount: 500 } },
      { outletId: OUTLET_A, type: 'COMPLAINT', status: 'OPEN', _count: { _all: 1 }, _sum: { amount: null, paidAmount: null } },
    ]);
    // Highlight points for the listed outlets (single findMany call).
    dbMock.outletDeal.findMany.mockResolvedValueOnce([
      { id: 'h1', outletId: OUTLET_A, title: 'Prefers morning delivery', createdAt: new Date() },
    ]);
    dbMock.staff.findMany.mockResolvedValue([{ id: STAFF_A, name: 'Amit Kumar', isActive: true }]);

    const res = await request(app)
      .get(`/api/outlets?area=Vijay%20Nagar&route=Route%201&salesmanId=${STAFF_A}&q=Balaji`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(200);
    const arg = dbMock.outlet.findMany.mock.calls[0][0];
    expect(arg.where.ownerId).toBe(USER_A);
    expect(arg.where.area).toEqual({ equals: 'Vijay Nagar', mode: 'insensitive' });
    expect(arg.where.route).toEqual({ equals: 'Route 1', mode: 'insensitive' });
    expect(arg.where.salesmanId).toBe(STAFF_A);
    expect(arg.where.OR[0]).toEqual({ name: { contains: 'Balaji', mode: 'insensitive' } });
    expect(res.body.outlets[0]).toMatchObject({
      id: OUTLET_A,
      name: 'Shree Balaji Traders',
      salesman: { id: STAFF_A, name: 'Amit Kumar' },
      summary: {
        orders: 0,
        openComplaints: 1,
        openTasks: 0,
        openExpiry: 0,
        outstandingAmount: 1000,
        highlightPoints: 1,
        highlights: [expect.objectContaining({ text: 'Prefers morning delivery' })],
      },
    });
    expect(res.body.meta).toMatchObject({
      totalOutlets: 1,
      areas: ['Vijay Nagar'],
      routes: ['Route 1'],
      staff: [{ id: STAFF_A, name: 'Amit Kumar' }],
    });
  });

  it('filters by current geo location with haversine radius and shortest distance first', async () => {
    const near = makeOutlet({ id: OUTLET_A, name: 'Near Shop', latitude: 22.7196, longitude: 75.8577 });
    const far = makeOutlet({ id: OUTLET_B, name: 'Far Shop', latitude: 23.2599, longitude: 77.4126 });
    const noLocation = makeOutlet({ id: STAFF_B, name: 'No GPS', latitude: null, longitude: null });
    dbMock.outlet.findMany.mockResolvedValue([far, noLocation, near]);

    const res = await request(app)
      .get('/api/outlets?lat=22.7196&lng=75.8577&radiusKm=10&page=1&limit=10')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.outlets).toHaveLength(1);
    expect(res.body.outlets[0]).toMatchObject({ id: OUTLET_A, name: 'Near Shop', distanceKm: 0 });
    expect(res.body.geo).toEqual({ lat: 22.7196, lng: 75.8577, radiusKm: 10 });

    // Wider radius includes the far shop (Indore -> Bhopal ~170 km), still sorted by distance.
    const wide = await request(app)
      .get('/api/outlets?lat=22.7196&lng=75.8577&radiusKm=250')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(wide.status).toBe(200);
    expect(wide.body.total).toBe(2);
    expect(wide.body.outlets.map((o: any) => o.id)).toEqual([OUTLET_A, OUTLET_B]);
    expect(wide.body.outlets[1].distanceKm).toBeGreaterThan(150);
  });

  it('rejects invalid geo params and salesman filters', async () => {
    const badLat = await request(app).get('/api/outlets?lat=abc&lng=75').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(badLat.status).toBe(400);
    expect(badLat.body.error).toContain('current latitude and longitude');
    const badSalesman = await request(app).get('/api/outlets?salesmanId=not-a-uuid').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(badSalesman.status).toBe(400);
    expect(dbMock.outlet.findMany).not.toHaveBeenCalled();
  });

  it('creates a manual outlet for the signed-in user, auto-generates a code and rejects foreign salesmen', async () => {
    dbMock.staff.findFirst.mockResolvedValue({ id: STAFF_A });
    dbMock.outlet.findFirst.mockResolvedValue(null); // code uniqueness check
    dbMock.outlet.create.mockImplementation(async ({ data }: any) => makeOutlet(data));

    const res = await request(app)
      .post('/api/outlets')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({
        name: 'New Kirana Store',
        phone: '9999999999',
        area: 'Palasia',
        route: 'Route 2',
        salesmanId: STAFF_A,
        latitude: '22.72',
        longitude: '75.88',
        creditLimit: '25,000',
        ownerId: USER_B,
        source: 'HACKED',
      });
    expect(res.status).toBe(201);
    const data = dbMock.outlet.create.mock.calls[0][0].data;
    expect(data.ownerId).toBe(USER_A);
    expect(data.source).toBe('MANUAL');
    expect(data.outletCode).toMatch(/^OUT-[0-9A-F]{6}$/);
    expect(data.latitude).toBe(22.72);
    expect(data.creditLimit).toBe(25000);
    expect(res.body.outlet.name).toBe('New Kirana Store');

    // Salesman must belong to the same user.
    dbMock.staff.findFirst.mockResolvedValue(null);
    const foreign = await request(app)
      .post('/api/outlets')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ name: 'Other Shop', salesmanId: STAFF_B });
    expect(foreign.status).toBe(400);
    expect(foreign.body.error).toContain('Staff Master');
  });

  it('validates outlet coordinates and credit limit', async () => {
    const badLat = await request(app)
      .post('/api/outlets')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ name: 'Shop', latitude: 123 });
    expect(badLat.status).toBe(400);
    const badCredit = await request(app)
      .post('/api/outlets')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ name: 'Shop', creditLimit: '-5' });
    expect(badCredit.status).toBe(400);
    expect(dbMock.outlet.create).not.toHaveBeenCalled();
  });

  it('never reads, updates or deletes another user outlet', async () => {
    dbMock.outlet.findFirst.mockResolvedValue(null);
    const get = await request(app).get(`/api/outlets/${OUTLET_A}`).set('Authorization', `Bearer ${tokenFor(USER_B, 'OWNER')}`);
    expect(get.status).toBe(404);
    expect(dbMock.outlet.findFirst).toHaveBeenCalledWith({
      where: { id: OUTLET_A, ownerId: USER_B },
      include: { salesman: { select: { id: true, name: true } } },
    });
    const patch = await request(app)
      .patch(`/api/outlets/${OUTLET_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_B)}`)
      .send({ name: 'Taken over' });
    expect(patch.status).toBe(404);
    const del = await request(app).delete(`/api/outlets/${OUTLET_A}`).set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(del.status).toBe(404);
    expect(dbMock.outlet.update).not.toHaveBeenCalled();
    expect(dbMock.outlet.delete).not.toHaveBeenCalled();
  });

  it('serves a downloadable sample .xlsx template with all outlet fields', async () => {
    const res = await request(app)
      .get('/api/outlets/import/template')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .buffer(true)
      .parse((r: any, cb: any) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toContain('outlet-master-sample.xlsx');
    const parsed = parseSheetBuffer(res.body as Buffer, 'outlet-master-sample.xlsx');
    expect(parsed.format).toBe('xlsx');
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0]).toHaveLength(18);
    expect(parsed.rows[0]).toContain('Outlet Name');
    expect(parsed.rows[0]).toContain('Salesman');
    expect(parsed.rows[0]).toContain('Latitude');
    expect(parsed.rows[0]).toContain('Longitude');
    expect(parsed.rows[1][0]).toBe('Shree Balaji Traders');
    expect(parsed.rows[1][8]).toBe('Amit Kumar');
  });

  it('previews an uploaded CSV: columns, rows and suggested field mapping', async () => {
    const csv = [
      'Shop Name,Customer Code,Mobile No,Market,Route,Salesman,Latitude,Longitude',
      'Shree Balaji Traders,OUT-1,9876543210,Vijay Nagar,Route 1,Amit Kumar,22.7533,75.8937',
      'Annapurna Store,OUT-2,9812345678,Palasia,Route 2,Amit Kumar,22.7244,75.8836',
    ].join('\n');
    const res = await request(app)
      .post('/api/outlets/import/preview')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .attach('file', Buffer.from(csv, 'utf8'), 'outlets.csv');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ fileName: 'outlets.csv', format: 'csv', totalRows: 2 });
    expect(res.body.columns).toEqual(['Shop Name', 'Customer Code', 'Mobile No', 'Market', 'Route', 'Salesman', 'Latitude', 'Longitude']);
    expect(res.body.previewRows[0]).toMatchObject({ rowNumber: 2, values: { 'Shop Name': 'Shree Balaji Traders', 'Mobile No': '9876543210' } });
    expect(res.body.mapping).toMatchObject({
      name: 'Shop Name',
      outletCode: 'Customer Code',
      phone: 'Mobile No',
      area: 'Market',
      route: 'Route',
      salesman: 'Salesman',
      latitude: 'Latitude',
      longitude: 'Longitude',
    });
    expect(res.body.fields.find((f: any) => f.key === 'name')).toMatchObject({ label: 'Outlet Name', required: true });
  });

  it('rejects legacy .xls uploads with a clear message', async () => {
    const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(32)]);
    const res = await request(app)
      .post('/api/outlets/import/preview')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .attach('file', ole, 'outlets.xls');
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('.xlsx or .csv');
  });

  it('imports rows using the chosen field mapping, resolves salesman, flags bad rows and scopes to owner', async () => {
    const csv = [
      'Shop Name,Customer Code,Mobile No,Market,Salesman,Latitude,Unused Column',
      'Shree Balaji Traders,OUT-1,9876543210,Vijay Nagar,Amit Kumar,22.7533,foo',
      ',,9811111111,Palasia,Amit Kumar,,missing name',
      'Annapurna Store,OUT-1,9812345678,Palasia,Ghost Salesman,22.72,duplicate code',
      'Ganesh Store,,9800000000,Palasia,EMP-02,22.71,no code given',
      'Old Shop,OUT-9,9800000001,Palasia,,,existing code',
    ].join('\n');

    dbMock.staff.findMany.mockResolvedValue([
      { id: STAFF_A, name: 'Amit Kumar', employeeCode: 'EMP-01' },
      { id: STAFF_B, name: 'Sunita Patel', employeeCode: 'EMP-02' },
    ]);
    dbMock.outlet.findMany.mockResolvedValue([{ outletCode: 'OUT-9' }]);
    dbMock.outlet.createMany.mockImplementation(async ({ data }: any) => ({ count: data.length }));

    const mapping = {
      name: 'Shop Name',
      outletCode: 'Customer Code',
      phone: 'Mobile No',
      area: 'Market',
      salesman: 'Salesman',
      latitude: 'Latitude',
    };
    const res = await request(app)
      .post('/api/outlets/import')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .field('mapping', JSON.stringify(mapping))
      .attach('file', Buffer.from(csv, 'utf8'), 'outlets.csv');

    expect(res.status).toBe(200);
    expect(res.body.totalRows).toBe(5);
    expect(res.body.created).toBe(2);
    expect(res.body.skipped).toBe(3);
    expect(res.body.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 3, reason: 'Outlet name is empty.' }),
        expect.objectContaining({ row: 4, reason: expect.stringContaining('duplicated in the file') }),
        expect.objectContaining({ row: 6, reason: 'Outlet code "OUT-9" already exists.' }),
      ])
    );
    expect(res.body.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 4, reason: expect.stringContaining('not found in Staff Master') }),
      ])
    );
    const inserted = dbMock.outlet.createMany.mock.calls[0][0].data;
    expect(inserted).toHaveLength(2);
    const balaji = inserted.find((r: any) => r.name === 'Shree Balaji Traders');
    expect(balaji).toMatchObject({
      ownerId: USER_A,
      outletCode: 'OUT-1',
      phone: '9876543210',
      area: 'Vijay Nagar',
      salesmanId: STAFF_A,
      latitude: 22.7533,
      source: 'IMPORT',
      isActive: true,
    });
    const ganesh = inserted.find((r: any) => r.name === 'Ganesh Store');
    expect(ganesh.salesmanId).toBe(STAFF_B);
    expect(ganesh.outletCode).toMatch(/^OUT-[0-9A-F]{6}$/);
    expect(dbMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: USER_A, action: 'outlets_imported' }),
    });
  });

  it('requires a mapped outlet name and known column on import', async () => {
    const csv = 'Shop Name,Mobile\nA,999\n';
    const missing = await request(app)
      .post('/api/outlets/import')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .field('mapping', JSON.stringify({ phone: 'Mobile' }))
      .attach('file', Buffer.from(csv, 'utf8'), 'outlets.csv');
    expect(missing.status).toBe(400);
    expect(missing.body.error).toContain('Outlet Name');

    const badCol = await request(app)
      .post('/api/outlets/import')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .field('mapping', JSON.stringify({ name: 'Nope' }))
      .attach('file', Buffer.from(csv, 'utf8'), 'outlets.csv');
    expect(badCol.status).toBe(400);
    expect(badCol.body.error).toContain('was not found');

    const noFile = await request(app)
      .post('/api/outlets/import')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .field('mapping', JSON.stringify({ name: 'Shop Name' }));
    expect(noFile.status).toBe(400);
    expect(dbMock.outlet.createMany).not.toHaveBeenCalled();
  });
});

// ============================================================================
// Deals
// ============================================================================

describe('Deals API', () => {
  it('returns per-user summary counts and outstanding total', async () => {
    dbMock.outletDeal.groupBy.mockResolvedValue([
      { type: 'ORDER', status: 'PENDING', _count: { _all: 2 }, _sum: { amount: 5000, paidAmount: null } },
      { type: 'OUTSTANDING', status: 'OPEN', _count: { _all: 1 }, _sum: { amount: 1000, paidAmount: 0 } },
      { type: 'OUTSTANDING', status: 'PARTIAL', _count: { _all: 1 }, _sum: { amount: 1000, paidAmount: 400 } },
      { type: 'OUTSTANDING', status: 'PAID', _count: { _all: 1 }, _sum: { amount: 700, paidAmount: 700 } },
      { type: 'COMPLAINT', status: 'OPEN', _count: { _all: 3 }, _sum: { amount: null, paidAmount: null } },
    ]);
    const res = await request(app).get('/api/deals/summary').set('Authorization', `Bearer ${tokenFor(USER_A, 'MARKETER')}`);
    expect(res.status).toBe(200);
    expect(dbMock.outletDeal.groupBy.mock.calls[0][0].where).toEqual({ ownerId: USER_A, deletedAt: null });
    expect(res.body.summary).toMatchObject({
      total: 8,
      byType: { ORDER: 2, OUTSTANDING: 3, COMPLAINT: 3, TASK: 0, LEAD: 0, EXPIRY: 0, HIGHLIGHT: 0 },
      byStatus: { PENDING: 2, OPEN: 4, PARTIAL: 1, PAID: 1 },
    });
    expect(res.body.summary.outstandingAmount).toBe(1600);
  });

  it('lists deals filtered by type and status inside the owner scope', async () => {
    dbMock.outletDeal.count.mockResolvedValue(1);
    dbMock.outletDeal.findMany.mockResolvedValue([makeDeal()]);
    dbMock.outletDeal.groupBy.mockResolvedValue([
      { type: 'COMPLAINT', status: 'OPEN', _count: { _all: 1 }, _sum: { amount: null, paidAmount: null } },
    ]);
    const res = await request(app)
      .get(`/api/deals?type=complaint&status=open&outletId=${OUTLET_A}&q=Damaged&page=1&limit=10`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(200);
    const arg = dbMock.outletDeal.findMany.mock.calls[0][0];
    expect(arg.where.ownerId).toBe(USER_A);
    expect(arg.where.type).toBe('COMPLAINT');
    expect(arg.where.status).toBe('OPEN');
    expect(arg.where.outletId).toBe(OUTLET_A);
    expect(arg.where.OR[0]).toEqual({ title: { contains: 'Damaged', mode: 'insensitive' } });
    expect(res.body.deals[0]).toMatchObject({
      id: DEAL_A,
      type: 'COMPLAINT',
      typeLabel: 'Complaint',
      status: 'OPEN',
      statusLabel: 'Open',
      outlet: { id: OUTLET_A, name: 'Shree Balaji Traders' },
      assignedTo: { id: STAFF_A, name: 'Amit Kumar' },
    });
    expect(res.body.summary.byStatus).toMatchObject({ OPEN: 1 });
  });

  it('rejects invalid deal list filters', async () => {
    const badType = await request(app).get('/api/deals?type=refund').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(badType.status).toBe(400);
    const badStatus = await request(app).get('/api/deals?type=TASK&status=paid').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(badStatus.status).toBe(400);
    const badOutlet = await request(app).get('/api/deals?outletId=xyz').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(badOutlet.status).toBe(400);
    expect(dbMock.outletDeal.findMany).not.toHaveBeenCalled();
  });

  it('creates a complaint deal only for an outlet owned by the signed-in user', async () => {
    dbMock.outlet.findFirst.mockResolvedValue(null);
    const foreign = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_B, 'OWNER')}`)
      .send({ type: 'COMPLAINT', outletId: OUTLET_A, title: 'Leaking pack' });
    expect(foreign.status).toBe(404);
    expect(dbMock.outlet.findFirst).toHaveBeenCalledWith({ where: { id: OUTLET_A, ownerId: USER_B } });
    expect(dbMock.outletDeal.create).not.toHaveBeenCalled();

    dbMock.outlet.findFirst.mockResolvedValue(makeOutlet());
    dbMock.outletDeal.create.mockImplementation(async ({ data }: any) => makeDeal({ ...data, outlet: { id: OUTLET_A, name: 'Shree Balaji Traders' } }));
    const res = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A, 'OWNER')}`)
      .send({ type: 'complaint', outletId: OUTLET_A, title: 'Leaking pack', priority: 'high', ownerId: USER_B });
    expect(res.status).toBe(201);
    const data = dbMock.outletDeal.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      ownerId: USER_A,
      outletId: OUTLET_A,
      type: 'COMPLAINT',
      title: 'Leaking pack',
      status: 'OPEN',
      priority: 'HIGH',
      assignedToId: STAFF_A,
    });
    expect(res.body.deal.type).toBe('COMPLAINT');
  });

  it('computes OUTSTANDING status from amount and paid amount and validates it', async () => {
    dbMock.outlet.findFirst.mockResolvedValue(makeOutlet());
    dbMock.outletDeal.create.mockImplementation(async ({ data }: any) => makeDeal({ ...data, type: 'OUTSTANDING', status: 'PARTIAL', amount: 1000, paidAmount: 400 }));

    const missingAmount = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'OUTSTANDING', outletId: OUTLET_A, title: 'Invoice due' });
    expect(missingAmount.status).toBe(400);

    const tooMuchPaid = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'OUTSTANDING', outletId: OUTLET_A, amount: 1000, paidAmount: 1200 });
    expect(tooMuchPaid.status).toBe(400);

    const ok = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'OUTSTANDING', outletId: OUTLET_A, amount: 1000, paidAmount: 400, dueDate: '2026-12-31' });
    expect(ok.status).toBe(201);
    const data = dbMock.outletDeal.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ status: 'PARTIAL', amount: 1000, paidAmount: 400, title: 'Outstanding' });
    expect(data.dueDate.toISOString()).toBe('2026-12-31T12:00:00.000Z');

    dbMock.outletDeal.create.mockClear();
    dbMock.outletDeal.create.mockImplementation(async ({ data }: any) => makeDeal({ ...data, type: 'OUTSTANDING', status: 'PAID', amount: 1000, paidAmount: 1000 }));
    const paid = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'OUTSTANDING', outletId: OUTLET_A, amount: '1,000', status: 'PAID' });
    expect(paid.status).toBe(201);
    expect(dbMock.outletDeal.create.mock.calls[0][0].data).toMatchObject({ status: 'PAID', paidAmount: 1000 });
  });

  it('requires quantity and supports batch/product fields for EXPIRY and highlight points', async () => {
    dbMock.outlet.findFirst.mockResolvedValue(makeOutlet());
    const noQty = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'EXPIRY', outletId: OUTLET_A, productName: 'MargERP 9+', batchNo: 'B-12' });
    expect(noQty.status).toBe(400);
    expect(noQty.body.error).toContain('Quantity is required');

    dbMock.outletDeal.create.mockImplementation(async ({ data }: any) => makeDeal({ ...data }));
    const expiry = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'EXPIRE', outletId: OUTLET_A, productName: 'MargERP 9+', batchNo: 'B-12', quantity: 4, expiryDate: '2026-11-30' });
    expect(expiry.status).toBe(201);
    expect(dbMock.outletDeal.create.mock.calls[0][0].data).toMatchObject({
      type: 'EXPIRY',
      title: 'MargERP 9+',
      productName: 'MargERP 9+',
      batchNo: 'B-12',
      quantity: 4,
      status: 'OPEN',
    });

    const highlightMissing = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'HIGHLIGHT', outletId: OUTLET_A });
    expect(highlightMissing.status).toBe(400);
    expect(highlightMissing.body.error).toBe('Write the highlight point.');

    const highlight = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'HIGHLIGHT', outletId: OUTLET_A, title: 'Prefers morning delivery' });
    expect(highlight.status).toBe(201);
    expect(dbMock.outletDeal.create.mock.calls.at(-1)![0].data).toMatchObject({ type: 'HIGHLIGHT', status: 'ACTIVE', priority: 'MEDIUM' });
  });

  it('creates a real order with product snapshots plus a linked ORDER deal for the outlet', async () => {
    dbMock.outlet.findFirst.mockResolvedValue(makeOutlet());
    getBusinessProfileMock.mockResolvedValue({ profile: { items: [] } });
    catalogProductsMock.mockReturnValue([
      {
        id: 'p0',
        index: 0,
        name: 'MargERP 9+',
        company: 'Marg',
        category: 'Software',
        details: 'GST billing software',
        price: '₹8,999',
        mrp: '₹9,999',
        rate: 8999,
        mrpValue: 9999,
        photos: [],
        photoUrl: '',
        productUrl: '',
      },
    ]);
    const createdOrder = {
      id: ORDER_A,
      orderNo: 'ORD-20261229-ABC123',
      ownerId: USER_A,
      status: 'PENDING',
      subtotal: 17998,
      orderDate: new Date('2026-12-29T09:00:00.000Z'),
      items: [{ id: 'i1', productIndex: 0, name: 'MargERP 9+', company: 'Marg', quantity: 2, unitPrice: 8999, lineTotal: 17998 }],
    };
    dbMock.order.create.mockResolvedValue(createdOrder);
    dbMock.outletDeal.create.mockImplementation(async ({ data }: any) =>
      makeDeal({
        ...data,
        type: 'ORDER',
        order: { id: ORDER_A, orderNo: createdOrder.orderNo, status: 'PENDING', subtotal: 17998, orderDate: createdOrder.orderDate, items: createdOrder.items },
      })
    );

    const res = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A, 'OWNER', 'owner@shop.in')}`)
      .send({
        type: 'ORDER',
        outletId: OUTLET_A,
        items: [
          { productIndex: 0, quantity: 2 },
          { name: 'Custom Stand', quantity: 1, unitPrice: 500 },
        ],
        dueDate: '2027-01-05',
        priority: 'HIGH',
      });

    expect(res.status).toBe(201);
    const orderArg = dbMock.order.create.mock.calls[0][0].data;
    expect(orderArg).toMatchObject({
      ownerId: USER_A,
      customerName: 'Shree Balaji Traders',
      customerPhone: '9876543210',
      customerEmail: 'balaji@example.com',
      status: 'PENDING',
      subtotal: 18498,
      totalItems: 2,
      totalQuantity: 3,
    });
    expect(orderArg.orderNo).toMatch(/^ORD-\d{8}-[A-Z0-9]{6}$/);
    expect(orderArg.items.create[0]).toMatchObject({
      productIndex: 0,
      name: 'MargERP 9+',
      company: 'Marg',
      unitPrice: 8999,
      quantity: 2,
      lineTotal: 17998,
      priceLabel: '₹8,999',
    });
    expect(orderArg.items.create[1]).toMatchObject({ name: 'Custom Stand', quantity: 1, unitPrice: 500, lineTotal: 500 });

    const dealData = dbMock.outletDeal.create.mock.calls[0][0].data;
    expect(dealData).toMatchObject({
      ownerId: USER_A,
      outletId: OUTLET_A,
      type: 'ORDER',
      title: 'Order ORD-20261229-ABC123',
      status: 'PENDING',
      amount: 18498,
      orderId: ORDER_A,
      priority: 'HIGH',
      createdBy: USER_A,
    });
    expect(dealData.dueDate.toISOString()).toBe('2027-01-05T12:00:00.000Z');
    expect(res.body.message).toContain('ORD-20261229-ABC123');
    expect(res.body.deal.order.orderNo).toBe('ORD-20261229-ABC123');
    expect(dbMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: USER_A, action: 'order_placed', resourceId: ORDER_A }),
    });
  });

  it('rejects an outlet order without items or with invalid quantity', async () => {
    dbMock.outlet.findFirst.mockResolvedValue(makeOutlet());
    const empty = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'ORDER', outletId: OUTLET_A, items: [] });
    expect(empty.status).toBe(400);
    expect(empty.body.error).toBe('Add at least one product or item to the order.');

    catalogProductsMock.mockReturnValue([]);
    const badQty = await request(app)
      .post('/api/deals')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ type: 'ORDER', outletId: OUTLET_A, items: [{ name: 'Thing', quantity: 0 }] });
    expect(badQty.status).toBe(400);
    expect(dbMock.order.create).not.toHaveBeenCalled();
    expect(dbMock.outletDeal.create).not.toHaveBeenCalled();
  });

  it('updates own deal status and recomputes OUTSTANDING on payment changes', async () => {
    dbMock.outletDeal.findFirst.mockResolvedValueOnce(null);
    const foreign = await request(app)
      .patch(`/api/deals/${DEAL_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_B, 'OWNER')}`)
      .send({ status: 'RESOLVED' });
    expect(foreign.status).toBe(404);

    dbMock.outletDeal.findFirst.mockResolvedValueOnce(
      makeDeal({ type: 'OUTSTANDING', title: 'Invoice due', status: 'PARTIAL', amount: 1000, paidAmount: 400 })
    );
    dbMock.outletDeal.update.mockImplementation(async ({ data }: any) => makeDeal({ type: 'OUTSTANDING', status: data.status, amount: data.amount ?? 1000, paidAmount: data.paidAmount }));
    const paid = await request(app)
      .patch(`/api/deals/${DEAL_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ paidAmount: 1000 });
    expect(paid.status).toBe(200);
    expect(dbMock.outletDeal.update.mock.calls[0][0].data).toMatchObject({ paidAmount: 1000, status: 'PAID' });
    expect(dbMock.outletDeal.update.mock.calls[0][0].where).toEqual({ id: DEAL_A });

    dbMock.outletDeal.findFirst.mockResolvedValueOnce(
      makeDeal({ type: 'COMPLAINT', status: 'OPEN' })
    );
    dbMock.outletDeal.update.mockImplementation(async ({ data }: any) => makeDeal({ ...data }));
    const resolved = await request(app)
      .patch(`/api/deals/${DEAL_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'resolved', remark: 'Replaced pack' });
    expect(resolved.status).toBe(200);
    expect(dbMock.outletDeal.update.mock.calls.at(-1)![0].data).toMatchObject({ status: 'RESOLVED' });

    dbMock.outletDeal.findFirst.mockResolvedValueOnce(makeDeal({ type: 'COMPLAINT', status: 'OPEN' }));
    const invalidStatus = await request(app)
      .patch(`/api/deals/${DEAL_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'paid' });
    expect(invalidStatus.status).toBe(400);
    expect(invalidStatus.body.error).toContain('Status must be one of');
  });

  it('updates a linked ORDER deal status through the order state machine', async () => {
    dbMock.outletDeal.findFirst.mockResolvedValue(
      makeDeal({ type: 'ORDER', title: 'Order ORD-1', status: 'PENDING', orderId: ORDER_A })
    );
    dbMock.order.findFirst.mockResolvedValue({
      id: ORDER_A,
      ownerId: USER_A,
      orderNo: 'ORD-1',
      status: 'PENDING',
      statusHistory: [{ status: 'PENDING', at: '2026-12-29T09:00:00.000Z' }],
      items: [],
    });
    dbMock.order.update.mockResolvedValue({});
    dbMock.outletDeal.update.mockImplementation(async ({ data }: any) =>
      makeDeal({ type: 'ORDER', status: data.status, orderId: ORDER_A, order: { id: ORDER_A, orderNo: 'ORD-1', status: data.status, subtotal: 0, orderDate: null, items: [] } })
    );

    const res = await request(app)
      .patch(`/api/deals/${DEAL_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'ACCEPTED', remark: 'Stock confirmed' });
    expect(res.status).toBe(200);
    expect(dbMock.order.update.mock.calls[0][0].data.status).toBe('ACCEPTED');
    expect(dbMock.outletDeal.update.mock.calls[0][0].data.status).toBe('ACCEPTED');
    expect(res.body.message).toContain('Accepted');

    // ACCEPTED -> PENDING is not a valid transition.
    dbMock.outletDeal.findFirst.mockResolvedValue(
      makeDeal({ type: 'ORDER', title: 'Order ORD-1', status: 'ACCEPTED', orderId: ORDER_A })
    );
    dbMock.order.findFirst.mockResolvedValue({
      id: ORDER_A,
      ownerId: USER_A,
      orderNo: 'ORD-1',
      status: 'ACCEPTED',
      statusHistory: [],
      items: [],
    });
    const invalid = await request(app)
      .patch(`/api/deals/${DEAL_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'PENDING' });
    expect(invalid.status).toBe(409);
    expect(invalid.body.error).toContain('cannot be changed to Pending');

    // Items/amount on an ORDER deal are read-only.
    const blocked = await request(app)
      .patch(`/api/deals/${DEAL_A}`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ amount: 999 });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toContain('linked order');
  });

  it('deletes own deal only, and keeps the linked order', async () => {
    dbMock.outletDeal.findFirst.mockResolvedValueOnce(null);
    const foreign = await request(app).delete(`/api/deals/${DEAL_A}`).set('Authorization', `Bearer ${tokenFor(USER_B)}`);
    expect(foreign.status).toBe(404);

    dbMock.outletDeal.findFirst.mockResolvedValueOnce({
      ...makeDeal({ type: 'ORDER' }),
      outlet: { name: 'Shree Balaji Traders' },
    });
    dbMock.outletDeal.delete.mockResolvedValue({});
    const res = await request(app).delete(`/api/deals/${DEAL_A}`).set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toContain('stays in Orders');
    expect(dbMock.outletDeal.delete).toHaveBeenCalledWith({ where: { id: DEAL_A } });
    expect(dbMock.order.update).not.toHaveBeenCalled();
  });
});

// ============================================================================
// Orders -> Deal status sync (order status changed from the Orders page)
// ============================================================================

describe('Orders status update keeps the linked outlet deal in sync', () => {
  it('mirrors the new status onto the linked outlet deal for the owner only', async () => {
    dbMock.order.findFirst.mockResolvedValue({
      id: ORDER_A,
      ownerId: USER_A,
      orderNo: 'ORD-20261229-ABC123',
      status: 'PENDING',
      statusHistory: [],
      items: [],
      owner: { id: USER_A },
      orderDate: new Date('2026-12-29T09:00:00.000Z'),
      customerName: 'Shree Balaji Traders',
    });
    dbMock.order.update.mockResolvedValue({
      id: ORDER_A,
      ownerId: USER_A,
      orderNo: 'ORD-20261229-ABC123',
      status: 'ACCEPTED',
      statusHistory: [],
      items: [],
      orderDate: new Date('2026-12-29T09:00:00.000Z'),
    });
    dbMock.outletDeal.updateMany.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .patch(`/api/orders/${ORDER_A}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'ACCEPTED' });
    expect(res.status).toBe(200);
    expect(dbMock.outletDeal.updateMany).toHaveBeenCalledWith({
      where: { orderId: ORDER_A, ownerId: USER_A },
      data: { status: 'ACCEPTED' },
    });
  });

  it('still succeeds if the outlet deal sync fails', async () => {
    dbMock.order.findFirst.mockResolvedValue({
      id: ORDER_A,
      ownerId: USER_A,
      orderNo: 'ORD-20261229-ABC123',
      status: 'PENDING',
      statusHistory: [],
      items: [],
      orderDate: new Date('2026-12-29T09:00:00.000Z'),
    });
    dbMock.order.update.mockResolvedValue({
      id: ORDER_A,
      ownerId: USER_A,
      orderNo: 'ORD-20261229-ABC123',
      status: 'REJECTED',
      statusHistory: [],
      items: [],
      orderDate: new Date('2026-12-29T09:00:00.000Z'),
    });
    dbMock.outletDeal.updateMany.mockRejectedValue(new Error('table missing'));
    const res = await request(app)
      .patch(`/api/orders/${ORDER_A}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'REJECTED' });
    expect(res.status).toBe(200);
  });
});
