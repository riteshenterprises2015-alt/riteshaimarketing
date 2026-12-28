import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { dbMock, bcryptMock } = vi.hoisted(() => ({
  dbMock: {
    user: { findUnique: vi.fn(), create: vi.fn(), count: vi.fn() },
    auditLog: { create: vi.fn() },
  },
  bcryptMock: { compare: vi.fn(), hash: vi.fn() },
}));

vi.mock('../src/lib/db', () => ({ db: dbMock }));
vi.mock('bcryptjs', () => ({ default: bcryptMock }));

import authRoutes from '../src/modules/auth/routes';

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);

const USER = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'owner@riteshenterprises.in',
  passwordHash: 'hashed',
  fullName: 'Ritesh',
  role: 'OWNER',
  phone: '+919604919747',
  isActive: true,
  deletedAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  bcryptMock.compare.mockResolvedValue(true);
  bcryptMock.hash.mockResolvedValue('hashed-new');
  dbMock.user.findUnique.mockResolvedValue(USER);
  dbMock.user.create.mockResolvedValue({
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    email: 'new@example.com',
    fullName: 'New User',
    role: 'MARKETER',
    phone: null,
    createdAt: new Date('2026-12-28T09:00:00.000Z'),
  });
  dbMock.user.count.mockResolvedValue(3);
  dbMock.auditLog.create.mockResolvedValue({ id: 'evt-1' });
});

describe('successful sign-in login recording', () => {
  it('records a user_login audit event with user UUID and safe details', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('User-Agent', 'Vitest Browser')
      .send({ email: 'owner@riteshenterprises.in', password: 'correct-password' });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(dbMock.auditLog.create).toHaveBeenCalledTimes(1);
    const data = dbMock.auditLog.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      userId: USER.id,
      action: 'user_login',
      resourceType: 'user',
      resourceId: USER.id,
      userAgent: 'Vitest Browser',
      details: {
        email: USER.email,
        fullName: USER.fullName,
        role: USER.role,
        method: 'password',
      },
    });
    expect(JSON.stringify(data)).not.toContain('correct-password');
    expect(JSON.stringify(data)).not.toContain('hashed');
  });

  it('does not record a login event for wrong credentials', async () => {
    bcryptMock.compare.mockResolvedValue(false);
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@riteshenterprises.in', password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(dbMock.auditLog.create).not.toHaveBeenCalled();
  });

  it('still signs the user in when the login record write fails', async () => {
    dbMock.auditLog.create.mockRejectedValue(new Error('audit table unavailable'));
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner@riteshenterprises.in', password: 'correct-password' });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
  });

  it('records auto-login after registration with method register', async () => {
    dbMock.user.findUnique.mockResolvedValueOnce(null);
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'new@example.com',
        password: 'StrongPass@123',
        full_name: 'New User',
        role: 'marketer',
      });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(dbMock.auditLog.create).toHaveBeenCalledTimes(1);
    const data = dbMock.auditLog.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      action: 'user_login',
      resourceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      details: { method: 'register', email: 'new@example.com' },
    });
  });
});
