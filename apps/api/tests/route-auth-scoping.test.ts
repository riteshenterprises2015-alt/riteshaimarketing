import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

// Minimal db mock: these tests only exercise middleware ordering, no query
// should be reached for unauthenticated requests or an unconfigured cron.
const { dbMock } = vi.hoisted(() => ({
  dbMock: {
    auditLog: { create: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    order: { findMany: vi.fn(), count: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock('../src/lib/db', () => ({ db: dbMock }));

import ordersRoutes from '../src/modules/orders/routes';
import activityRoutes from '../src/modules/activity/routes';
import adminRoutes from '../src/modules/admin/routes';
import cronRoutes from '../src/modules/cron/routes';

// Same mount order as app.ts: orders + activity routers are mounted at /api
// BEFORE /api/cron. If they used an unscoped router.use(authenticate), they
// would intercept the cron request and reject the CRON_SECRET bearer token.
const app = express();
app.use(express.json());
app.use('/api', ordersRoutes);
app.use('/api', activityRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/cron', cronRoutes);

describe('route auth scoping (orders/activity must not shadow /api/cron)', () => {
  it('lets the cron endpoint handle its own CRON_SECRET bearer token instead of failing JWT auth', async () => {
    const res = await request(app)
      .post('/api/cron/scheduled-posts')
      .set('Authorization', 'Bearer not-a-jwt-cron-secret');

    // Reached the cron handler: either 503 (CRON_SECRET not configured in
    // tests) or 401 with the cron handler's own message — never the JWT error.
    expect([401, 503]).toContain(res.status);
    expect(res.body.error).not.toBe('Invalid or expired token');
    expect(res.body.error).not.toBe('Missing or invalid authorization header');
    if (res.status === 401) expect(res.body.error).toBe('Unauthorized cron request');
  });

  it('also lets x-cron-secret reach the cron handler', async () => {
    const res = await request(app)
      .post('/api/cron/scheduled-posts')
      .set('x-cron-secret', 'not-a-jwt-cron-secret');
    expect([401, 503]).toContain(res.status);
    expect(res.body.error).not.toBe('Missing or invalid authorization header');
  });

  it('still requires authentication on orders, activity and admin routes', async () => {
    const orders = await request(app).get('/api/orders');
    expect(orders.status).toBe(401);
    const activity = await request(app).get('/api/activity');
    expect(activity.status).toBe(401);
    const logins = await request(app).get('/api/activity/logins');
    expect(logins.status).toBe(401);
    const admin = await request(app).get('/api/admin/overview');
    expect(admin.status).toBe(401);
    expect(dbMock.order.findMany).not.toHaveBeenCalled();
  });
});
