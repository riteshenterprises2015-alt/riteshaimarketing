import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { dbMock } = vi.hoisted(() => {
  const dbMock: any = {
    businessProfile: { findMany: vi.fn(), findFirst: vi.fn() },
    user: { findFirst: vi.fn() },
    order: { create: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  return { dbMock };
});

vi.mock('../src/lib/db', () => ({ db: dbMock }));

import catalogPublicRoutes from '../src/modules/catalog/public-routes';

const app = express();
app.use(express.json());
app.use('/api', catalogPublicRoutes);

const OWNER_ID = '22222222-2222-4222-8222-222222222222';
const PROFILE_ID = '11111111-1111-4111-8111-111111111111';

function makeRow(overrides: Record<string, any> = {}) {
  return {
    id: PROFILE_ID,
    userId: OWNER_ID,
    businessName: 'Ritesh Traders',
    businessType: 'Retail',
    location: 'Indore',
    address: 'MG Road, Indore',
    mobile: '9876543210',
    about: 'Software and electronics shop.',
    items: [
      {
        name: 'MargERP 9+',
        company: 'Marg',
        category: 'Software',
        details: 'GST billing software',
        price: '₹8,999',
        mrp: '₹9,999',
        photoUrl: 'https://cdn.example/m.jpg',
        photos: ['https://cdn.example/m.jpg'],
      },
      { name: 'Dell Laptop', company: 'Dell', category: 'Electronics', price: '45000' },
      { name: 'HP Printer', company: 'HP', category: 'Electronics', price: '₹12,500/-' },
      { name: 'Tally Prime', company: 'Tally', category: 'Software', price: '18000' },
    ],
    publicProfile: {
      slug: 'ritesh-traders',
      theme: 'royal-indigo',
      catalog: { theme: 'classic-bazaar', acceptOrders: true, showPaymentLink: true },
      payment: { upiId: 'ritesh@upi', upiName: 'Ritesh Traders' },
    },
    updatedAt: new Date('2026-12-29T08:00:00.000Z'),
    ...overrides,
  };
}

beforeEach(() => {
  dbMock.businessProfile.findMany.mockReset();
  dbMock.businessProfile.findFirst.mockReset();
  dbMock.user.findFirst.mockReset();
  dbMock.order.create.mockReset();
  dbMock.auditLog.create.mockReset();
  dbMock.businessProfile.findMany.mockResolvedValue([makeRow()]);
  dbMock.user.findFirst.mockResolvedValue({ id: OWNER_ID });
  dbMock.order.create.mockImplementation(async ({ data }: any) => ({
    id: '33333333-3333-4333-8333-333333333333',
    ...data,
  }));
  dbMock.auditLog.create.mockResolvedValue({});
});

describe('GET /api/public/catalog/:slug', () => {
  it('returns the storefront catalog with products, facets and parsed rates', async () => {
    const res = await request(app).get('/api/public/catalog/ritesh-traders');
    expect(res.status).toBe(200);
    expect(res.body.slug).toBe('ritesh-traders');
    expect(res.body.business.name).toBe('Ritesh Traders');
    expect(res.body.products).toHaveLength(4);
    expect(res.body.products[0]).toMatchObject({
      id: '0',
      index: 0,
      name: 'MargERP 9+',
      company: 'Marg',
      category: 'Software',
      price: '₹8,999',
      rate: 8999,
      mrpValue: 9999,
    });
    expect(res.body.products[2].rate).toBe(12500);
    expect(res.body.meta.total).toBe(4);
    expect(res.body.meta.matched).toBe(4);
    expect(res.body.meta.categories).toEqual([
      { value: 'Electronics', count: 2 },
      { value: 'Software', count: 2 },
    ]);
    expect(res.body.meta.companies.map((c: any) => c.value)).toEqual(
      expect.arrayContaining(['Marg', 'Dell', 'HP', 'Tally'])
    );
    expect(res.body.meta.rateRange).toEqual({ min: 8999, max: 45000 });
    expect(res.body.payment).toMatchObject({ upiId: 'ritesh@upi' });
    expect(res.headers['cache-control']).toContain('public');
  });

  it('filters by search text, category, company and rate range and sorts results', async () => {
    const byName = await request(app).get('/api/public/catalog/ritesh-traders?q=dell');
    expect(byName.status).toBe(200);
    expect(byName.body.products.map((p: any) => p.name)).toEqual(['Dell Laptop']);
    expect(byName.body.meta.matched).toBe(1);
    expect(byName.body.meta.total).toBe(4);

    const byCategory = await request(app).get('/api/public/catalog/ritesh-traders?category=software');
    expect(byCategory.body.products.map((p: any) => p.name).sort()).toEqual(['MargERP 9+', 'Tally Prime']);

    const byCompany = await request(app).get('/api/public/catalog/ritesh-traders?company=hp');
    expect(byCompany.body.products.map((p: any) => p.name)).toEqual(['HP Printer']);

    const byRate = await request(app).get(
      '/api/public/catalog/ritesh-traders?minRate=10000&maxRate=20000&sort=rate-desc'
    );
    expect(byRate.body.products.map((p: any) => p.name)).toEqual(['Tally Prime', 'HP Printer']);

    const bySearchCompany = await request(app).get('/api/public/catalog/ritesh-traders?q=marg');
    expect(bySearchCompany.body.products.map((p: any) => p.name)).toEqual(['MargERP 9+']);
  });

  it('hides the payment section when showPaymentLink is disabled', async () => {
    dbMock.businessProfile.findMany.mockResolvedValue([
      makeRow({
        publicProfile: {
          slug: 'ritesh-traders',
          catalog: { theme: 'classic-bazaar', acceptOrders: true, showPaymentLink: false },
          payment: { upiId: 'ritesh@upi' },
        },
      }),
    ]);
    const res = await request(app).get('/api/public/catalog/ritesh-traders');
    expect(res.status).toBe(200);
    expect(res.body.payment).toBeNull();
  });

  it('returns 404 for an unknown catalog slug', async () => {
    const res = await request(app).get('/api/public/catalog/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Catalog not found.');
  });
});

describe('GET /api/public/catalog/:slug/products/:productId', () => {
  it('returns one product with related items from the same category or company', async () => {
    const res = await request(app).get('/api/public/catalog/ritesh-traders/products/0');
    expect(res.status).toBe(200);
    expect(res.body.product).toMatchObject({ id: '0', name: 'MargERP 9+', company: 'Marg', rate: 8999 });
    expect(res.body.meta.productIndex).toBe(0);
    expect(res.body.related.map((p: any) => p.name)).toEqual(['Tally Prime']);
    expect(res.body.catalog.acceptOrders).toBe(true);
    expect(res.body.business.name).toBe('Ritesh Traders');
  });

  it('prefers same-category related products and limits to four', async () => {
    const res = await request(app).get('/api/public/catalog/ritesh-traders/products/1');
    expect(res.status).toBe(200);
    expect(res.body.product.name).toBe('Dell Laptop');
    expect(res.body.related.map((p: any) => p.name)).toEqual(['HP Printer']);
  });

  it('returns 404 for an unknown product', async () => {
    const res = await request(app).get('/api/public/catalog/ritesh-traders/products/99');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Product not found in this catalog.');
    const bad = await request(app).get('/api/public/catalog/ritesh-traders/products/abc');
    expect(bad.status).toBe(404);
  });
});

describe('POST /api/public/catalog/:slug/orders', () => {
  it('places an order for the catalog owner with server-side price snapshots', async () => {
    const res = await request(app)
      .post('/api/public/catalog/ritesh-traders/orders')
      .send({
        customerName: 'Aarav Sharma',
        customerPhone: '+91 98765 43210',
        customerAddress: '12 Vijay Nagar, Indore',
        note: 'Call before delivery',
        items: [
          { productId: '0', quantity: 2 },
          { productId: '2', quantity: 1 },
          { productId: '0', quantity: 1 },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.orderNo).toMatch(/^ORD-\d{8}-[0-9A-F]{6}$/);
    expect(res.body.order).toMatchObject({
      orderNo: res.body.orderNo,
      status: 'PENDING',
      customerName: 'Aarav Sharma',
      totalItems: 2,
      totalQuantity: 4,
      subtotal: 3 * 8999 + 12500,
    });

    expect(dbMock.order.create).toHaveBeenCalledTimes(1);
    const data = dbMock.order.create.mock.calls[0][0].data;
    expect(data.ownerId).toBe(OWNER_ID);
    expect(data.profileId).toBe(PROFILE_ID);
    expect(data.profileSlug).toBe('ritesh-traders');
    expect(data.customerPhone).toBe('+91 98765 43210');
    expect(data.status).toBe('PENDING');
    // Duplicate cart lines are merged server-side; prices come from the catalog.
    expect(data.items.create).toEqual([
      expect.objectContaining({
        productIndex: 0,
        name: 'MargERP 9+',
        company: 'Marg',
        category: 'Software',
        unitPrice: 8999,
        quantity: 3,
        lineTotal: 26997,
        photoUrl: 'https://cdn.example/m.jpg',
      }),
      expect.objectContaining({
        productIndex: 2,
        name: 'HP Printer',
        company: 'HP',
        unitPrice: 12500,
        quantity: 1,
        lineTotal: 12500,
      }),
    ]);
    expect(data.statusHistory[0]).toMatchObject({ status: 'PENDING', by: 'customer' });

    // Activity entry lands on the catalog owner, never on the visitor.
    expect(dbMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: OWNER_ID,
        action: 'order_placed',
        resourceType: 'order',
        details: expect.objectContaining({ orderNo: res.body.orderNo, customerName: 'Aarav Sharma' }),
      }),
    });
  });

  it('rejects invalid customer details and empty carts', async () => {
    const badPhone = await request(app)
      .post('/api/public/catalog/ritesh-traders/orders')
      .send({ customerName: 'Aarav', customerPhone: '123', items: [{ productId: '0', quantity: 1 }] });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error).toMatch(/mobile/i);

    const noName = await request(app)
      .post('/api/public/catalog/ritesh-traders/orders')
      .send({ customerName: '', customerPhone: '9876543210', items: [{ productId: '0', quantity: 1 }] });
    expect(noName.status).toBe(400);

    const empty = await request(app)
      .post('/api/public/catalog/ritesh-traders/orders')
      .send({ customerName: 'Aarav', customerPhone: '9876543210', items: [] });
    expect(empty.status).toBe(400);

    const badQty = await request(app)
      .post('/api/public/catalog/ritesh-traders/orders')
      .send({ customerName: 'Aarav', customerPhone: '9876543210', items: [{ productId: '0', quantity: 0 }] });
    expect(badQty.status).toBe(400);
    expect(dbMock.order.create).not.toHaveBeenCalled();
  });

  it('rejects a cart item that is no longer in the catalog', async () => {
    const res = await request(app)
      .post('/api/public/catalog/ritesh-traders/orders')
      .send({ customerName: 'Aarav', customerPhone: '9876543210', items: [{ productId: '42', quantity: 1 }] });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/no longer available/i);
    expect(dbMock.order.create).not.toHaveBeenCalled();
  });

  it('refuses orders when the catalog owner disabled ordering', async () => {
    dbMock.businessProfile.findMany.mockResolvedValue([
      makeRow({
        publicProfile: {
          slug: 'ritesh-traders',
          catalog: { theme: 'classic-bazaar', acceptOrders: false },
        },
      }),
    ]);
    const res = await request(app)
      .post('/api/public/catalog/ritesh-traders/orders')
      .send({ customerName: 'Aarav', customerPhone: '9876543210', items: [{ productId: '0', quantity: 1 }] });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/not accepting orders/i);
    expect(dbMock.order.create).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown catalog and 503 when there is no owner to receive the order', async () => {
    const missing = await request(app)
      .post('/api/public/catalog/unknown-shop/orders')
      .send({ customerName: 'Aarav', customerPhone: '9876543210', items: [{ productId: '0', quantity: 1 }] });
    expect(missing.status).toBe(404);

    // Legacy unowned row + no OWNER account = nobody can receive the order.
    dbMock.businessProfile.findMany.mockResolvedValue([makeRow({ userId: null })]);
    dbMock.user.findFirst.mockResolvedValue(null);
    const noOwner = await request(app)
      .post('/api/public/catalog/ritesh-traders/orders')
      .send({ customerName: 'Aarav', customerPhone: '9876543210', items: [{ productId: '0', quantity: 1 }] });
    expect(noOwner.status).toBe(503);
    expect(dbMock.order.create).not.toHaveBeenCalled();
  });
});
