import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const { dbMock } = vi.hoisted(() => {
  const dbMock: any = {
    order: {
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  };
  return { dbMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));

import { env } from '../src/config';
import ordersRoutes from '../src/modules/orders/routes';

const app = express();
app.use(express.json());
app.use('/api', ordersRoutes);

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ORDER_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ORDER_ID = '44444444-4444-4444-8444-444444444444';

function tokenFor(userId: string, role: 'OWNER' | 'ADMIN' | 'MARKETER' = 'OWNER', email = `${userId.slice(0, 4)}@shop.in`) {
  return jwt.sign({ userId, email, role }, env.JWT_SECRET as jwt.Secret, { expiresIn: '5m' });
}

function makeOrder(overrides: Record<string, any> = {}) {
  return {
    id: ORDER_ID,
    orderNo: 'ORD-20261229-AB12CD',
    ownerId: USER_A,
    profileId: '11111111-1111-4111-8111-111111111111',
    profileSlug: 'ritesh-traders',
    customerName: 'Aarav Sharma',
    customerPhone: '9876543210',
    customerEmail: 'aarav@example.com',
    customerAddress: '12 Vijay Nagar, Indore',
    note: 'Call before delivery',
    status: 'PENDING',
    orderDate: new Date('2026-12-29T09:15:00.000Z'),
    statusDate: null,
    remark: null,
    subtotal: 30498,
    totalItems: 2,
    totalQuantity: 4,
    statusHistory: [{ status: 'PENDING', at: '2026-12-29T09:15:00.000Z', remark: 'Order placed from catalog', by: 'customer' }],
    createdAt: new Date('2026-12-29T09:15:00.000Z'),
    updatedAt: new Date('2026-12-29T09:15:00.000Z'),
    items: [
      {
        id: 'item-1',
        productIndex: 0,
        name: 'MargERP 9+',
        company: 'Marg',
        category: 'Software',
        details: 'GST billing software',
        priceLabel: '₹8,999',
        mrpLabel: '₹9,999',
        unitPrice: 8999,
        quantity: 3,
        lineTotal: 26997,
        photoUrl: '',
      },
      {
        id: 'item-2',
        productIndex: 2,
        name: 'HP Printer',
        company: 'HP',
        category: 'Electronics',
        details: '',
        priceLabel: '₹12,500',
        mrpLabel: '',
        unitPrice: 12500,
        quantity: 1,
        lineTotal: 12500,
        photoUrl: '',
      },
    ],
    ...overrides,
  };
}

const binaryParser = (res: any, callback: any) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
};

beforeEach(() => {
  dbMock.order.findMany.mockReset();
  dbMock.order.count.mockReset();
  dbMock.order.groupBy.mockReset();
  dbMock.order.findFirst.mockReset();
  dbMock.order.update.mockReset();
  dbMock.auditLog.create.mockReset();
  dbMock.order.findMany.mockResolvedValue([makeOrder()]);
  dbMock.order.count.mockResolvedValue(1);
  dbMock.order.groupBy.mockResolvedValue([
    { status: 'PENDING', _count: { _all: 2 } },
    { status: 'SALE', _count: { _all: 1 } },
  ]);
  dbMock.order.findFirst.mockResolvedValue(makeOrder({ ownerId: USER_B }));
  dbMock.order.update.mockImplementation(async ({ data }: any) => makeOrder({ ...data }));
  dbMock.auditLog.create.mockResolvedValue({});
});

describe('Orders API authentication', () => {
  it('requires a signed-in user for every orders route', async () => {
    expect((await request(app).get('/api/orders')).status).toBe(401);
    expect((await request(app).get(`/api/orders/${ORDER_ID}`)).status).toBe(401);
    expect((await request(app).patch(`/api/orders/${ORDER_ID}/status`).send({ status: 'ACCEPTED' })).status).toBe(401);
    expect((await request(app).get('/api/orders/export')).status).toBe(401);
  });
});

describe('GET /api/orders', () => {
  it('lists only the signed-in user orders, even for OWNER/ADMIN roles', async () => {
    const res = await request(app).get('/api/orders').set('Authorization', `Bearer ${tokenFor(USER_B, 'MARKETER')}`);
    expect(res.status).toBe(200);
    expect(dbMock.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ownerId: USER_B },
        skip: 0,
        take: 20,
        include: { items: { orderBy: { productIndex: 'asc' } } },
      })
    );
    expect(dbMock.order.count).toHaveBeenCalledWith({ where: { ownerId: USER_B } });
    expect(dbMock.order.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ by: ['status'], where: { ownerId: USER_B } })
    );
    expect(res.body.orders).toHaveLength(1);
    expect(res.body.orders[0]).toMatchObject({
      orderNo: 'ORD-20261229-AB12CD',
      status: 'PENDING',
      statusLabel: 'Pending',
      customerName: 'Aarav Sharma',
      items: [
        expect.objectContaining({ name: 'MargERP 9+', company: 'Marg', quantity: 3, lineTotal: 26997 }),
        expect.objectContaining({ name: 'HP Printer', company: 'HP', quantity: 1, lineTotal: 12500 }),
      ],
    });
    expect(res.body.orders[0].allowedNextStatuses).toEqual(['ACCEPTED', 'REJECTED', 'CANCELLED', 'SALE']);
    expect(res.body.summary).toMatchObject({ total: 3, pending: 2, sale: 1, accepted: 0, rejected: 0, cancelled: 0 });
  });

  it('applies status, search and date filters inside the owner scope', async () => {
    const res = await request(app)
      .get('/api/orders?status=pending&q=Aarav&from=2026-12-01&to=2026-12-31&page=2&limit=10')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(200);
    const where = dbMock.order.findMany.mock.calls[0][0].where;
    expect(where.ownerId).toBe(USER_A);
    expect(where.status).toBe('PENDING');
    expect(where.OR).toEqual([
      { orderNo: { contains: 'Aarav', mode: 'insensitive' } },
      { customerName: { contains: 'Aarav', mode: 'insensitive' } },
      { customerPhone: { contains: 'Aarav', mode: 'insensitive' } },
    ]);
    expect(where.orderDate.gte).toBeInstanceOf(Date);
    expect(where.orderDate.lte).toBeInstanceOf(Date);
    expect(where.orderDate.gte.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(where.orderDate.lte.toISOString()).toBe('2026-12-31T18:29:59.999Z');
    expect(dbMock.order.findMany.mock.calls[0][0]).toMatchObject({ skip: 10, take: 10 });
  });

  it('rejects invalid status and date filters', async () => {
    const badStatus = await request(app).get('/api/orders?status=shipped').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(badStatus.status).toBe(400);
    const badFrom = await request(app).get('/api/orders?from=not-a-date').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(badFrom.status).toBe(400);
  });
});

describe('GET /api/orders/:id', () => {
  it('returns the order only when it belongs to the signed-in user', async () => {
    const ok = await request(app).get(`/api/orders/${ORDER_ID}`).set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(ok.status).toBe(200);
    expect(dbMock.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ORDER_ID, ownerId: USER_A } })
    );
    expect(ok.body.order.orderNo).toBe('ORD-20261229-AB12CD');

    dbMock.order.findFirst.mockResolvedValueOnce(null);
    const other = await request(app).get(`/api/orders/${ORDER_ID}`).set('Authorization', `Bearer ${tokenFor(USER_B, 'OWNER')}`);
    expect(other.status).toBe(404);
    expect(other.body.error).toBe('Order not found.');
  });

  it('returns 404 for malformed ids without querying the database', async () => {
    dbMock.order.findFirst.mockClear();
    const res = await request(app).get('/api/orders/not-a-uuid').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(404);
    expect(dbMock.order.findFirst).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/orders/:id/status', () => {
  it('accepts an order with an action date and remark, and logs the activity for the owner', async () => {
    const res = await request(app)
      .patch(`/api/orders/${ORDER_ID}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_B, 'MARKETER', 'komal@shop.in')}`)
      .send({ status: 'ACCEPTED', remark: 'Stock confirmed', statusDate: '2026-12-29T10:30:00.000Z' });

    expect(res.status).toBe(200);
    expect(dbMock.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ORDER_ID, ownerId: USER_B } })
    );
    const updateArg = dbMock.order.update.mock.calls[0][0];
    expect(updateArg.where).toEqual({ id: ORDER_ID });
    expect(updateArg.data.status).toBe('ACCEPTED');
    expect(updateArg.data.remark).toBe('Stock confirmed');
    expect(updateArg.data.statusDate.toISOString()).toBe('2026-12-29T10:30:00.000Z');
    expect(updateArg.data.statusHistory).toHaveLength(2);
    expect(updateArg.data.statusHistory[1]).toMatchObject({
      from: 'PENDING',
      status: 'ACCEPTED',
      remark: 'Stock confirmed',
      by: USER_B,
    });
    expect(res.body.message).toContain('Accepted');
    expect(res.body.order.status).toBe('ACCEPTED');
    expect(res.body.order.allowedNextStatuses).toEqual(['SALE', 'REJECTED', 'CANCELLED']);

    expect(dbMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: USER_B,
        action: 'order_status_updated',
        resourceId: ORDER_ID,
        details: expect.objectContaining({ orderNo: 'ORD-20261229-AB12CD', from: 'PENDING', to: 'ACCEPTED', remark: 'Stock confirmed' }),
      }),
    });
  });

  it('supports friendly action aliases for reject, cancel and convert to sale', async () => {
    for (const [input, expected] of [
      ['Reject', 'REJECTED'],
      ['cancel', 'CANCELLED'],
      ['convert_to_sale', 'SALE'],
      ['Convert to Sale', 'SALE'],
    ] as const) {
      dbMock.order.findFirst.mockResolvedValueOnce(makeOrder({ status: 'PENDING' }));
      dbMock.order.update.mockImplementationOnce(async ({ data }: any) => makeOrder({ ...data }));
      const res = await request(app)
        .patch(`/api/orders/${ORDER_ID}/status`)
        .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
        .send({ status: input, remark: `Marked ${input}` });
      expect(res.status).toBe(200);
      expect(dbMock.order.update.mock.calls.at(-1)[0].data.status).toBe(expected);
    }
  });

  it('rejects unknown, unchanged and terminal transitions', async () => {
    const unknown = await request(app)
      .patch(`/api/orders/${ORDER_ID}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'shipped' });
    expect(unknown.status).toBe(400);

    dbMock.order.findFirst.mockResolvedValueOnce(makeOrder({ status: 'ACCEPTED' }));
    const same = await request(app)
      .patch(`/api/orders/${ORDER_ID}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'accepted' });
    expect(same.status).toBe(400);
    expect(same.body.error).toMatch(/already marked as Accepted/);

    dbMock.order.findFirst.mockResolvedValueOnce(makeOrder({ status: 'SALE' }));
    const terminal = await request(app)
      .patch(`/api/orders/${ORDER_ID}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'CANCELLED', remark: 'Too late' });
    expect(terminal.status).toBe(409);
    expect(terminal.body.error).toMatch(/cannot be changed/);

    dbMock.order.findFirst.mockResolvedValueOnce(makeOrder({ status: 'REJECTED' }));
    const reAccept = await request(app)
      .patch(`/api/orders/${ORDER_ID}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'ACCEPTED' });
    expect(reAccept.status).toBe(409);
    expect(dbMock.order.update).not.toHaveBeenCalled();
  });

  it('validates remark length and action date', async () => {
    const longRemark = await request(app)
      .patch(`/api/orders/${ORDER_ID}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'ACCEPTED', remark: 'x'.repeat(501) });
    expect(longRemark.status).toBe(400);

    const badDate = await request(app)
      .patch(`/api/orders/${ORDER_ID}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .send({ status: 'ACCEPTED', statusDate: 'yesterday-ish' });
    expect(badDate.status).toBe(400);
    expect(dbMock.order.update).not.toHaveBeenCalled();
  });

  it("cannot update another user's order (404, no write, no audit log)", async () => {
    dbMock.order.findFirst.mockResolvedValueOnce(null);
    const res = await request(app)
      .patch(`/api/orders/${ORDER_ID}/status`)
      .set('Authorization', `Bearer ${tokenFor(USER_B, 'OWNER')}`)
      .send({ status: 'ACCEPTED' });
    expect(res.status).toBe(404);
    expect(dbMock.order.update).not.toHaveBeenCalled();
    expect(dbMock.auditLog.create).not.toHaveBeenCalled();
  });
});

describe('GET /api/orders/export', () => {
  it('exports own orders as a real .xlsx workbook with order, party, mobile and item columns', async () => {
    const res = await request(app)
      .get('/api/orders/export?status=PENDING&from=2026-12-01')
      .set('Authorization', `Bearer ${tokenFor(USER_B)}`)
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="orders-\d{8}-\d{4}\.xlsx"/);
    const buf = res.body as Buffer;
    expect(buf.subarray(0, 2).toString('utf8')).toBe('PK');
    const xml = buf.toString('utf8');
    expect(xml).toContain('xl/worksheets/sheet1.xml');
    expect(xml).toContain('Order No');
    expect(xml).toContain('Party Name');
    expect(xml).toContain('Mobile No');
    expect(xml).toContain('Item Details');
    expect(xml).toContain('ORD-20261229-AB12CD');
    expect(xml).toContain('Aarav Sharma');
    expect(xml).toContain('9876543210');
    expect(xml).toContain('MargERP 9+ (Marg) x 3 = 26997; HP Printer (HP) x 1 = 12500');

    const where = dbMock.order.findMany.mock.calls[0][0].where;
    expect(where.ownerId).toBe(USER_B);
    expect(where.status).toBe('PENDING');
    expect(where.orderDate.gte).toBeInstanceOf(Date);
    expect(dbMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: USER_B,
        action: 'orders_exported',
        details: expect.objectContaining({ format: 'xlsx', count: 1 }),
      }),
    });
  });

  it('exports CSV with a UTF-8 BOM and formula-safe cells', async () => {
    dbMock.order.findMany.mockResolvedValueOnce([makeOrder({ customerName: '=HYPERLINK("http://evil")' })]);
    const res = await request(app)
      .get('/api/orders/export?format=csv')
      .set('Authorization', `Bearer ${tokenFor(USER_A)}`)
      .buffer(true)
      .parse(binaryParser);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(/\.csv"$/);
    const text = (res.body as Buffer).toString('utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain('Order No,Order Date,Order Time (IST),Status');
    expect(text).toContain("'=HYPERLINK");
    expect(text).toContain('ORD-20261229-AB12CD');
  });

  it('rejects unsupported export formats', async () => {
    const res = await request(app).get('/api/orders/export?format=pdf').set('Authorization', `Bearer ${tokenFor(USER_A)}`);
    expect(res.status).toBe(400);
    expect(dbMock.order.findMany).not.toHaveBeenCalled();
  });
});
