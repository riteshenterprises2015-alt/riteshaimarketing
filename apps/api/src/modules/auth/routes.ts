import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { db } from '../../lib/db';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  verifyAccessToken,
} from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import { LoginSchema, RegisterSchema } from '../../shared';

const router = Router();

type DbRole = 'OWNER' | 'ADMIN' | 'MARKETER' | 'VIEWER';

function setRefreshCookie(res: any, refreshToken: string) {
  res.cookie('refresh_token', refreshToken, {
    httpOnly: true,
    secure: process.env.SESSION_COOKIE_SECURE === 'true',
    sameSite: (process.env.SESSION_COOKIE_SAME_SITE || 'lax') as
      | 'lax'
      | 'strict'
      | 'none'
      | boolean,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth/refresh',
  });
}

/**
 * POST /api/auth/login
 */
router.post('/login', validateBody(LoginSchema), async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const { password } = req.body as z.infer<typeof LoginSchema>;

  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.isActive || user.deletedAt) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const accessToken = generateAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });
  const refreshToken = generateRefreshToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });

  setRefreshCookie(res, refreshToken);

  res.json({
    accessToken,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      phone: user.phone,
    },
  });
});

/**
 * POST /api/auth/register
 * The first registered user becomes OWNER.
 * After that, public self-registration can only create MARKETER or VIEWER accounts.
 * An authenticated OWNER may create ADMIN/OWNER accounts via this endpoint.
 */
router.post('/register', validateBody(RegisterSchema), async (req, res) => {
  const body = req.body as z.infer<typeof RegisterSchema>;
  const email = body.email.trim().toLowerCase();
  const fullName = body.full_name.trim();
  const phone = body.phone?.trim() || null;

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    return res.status(409).json({ error: 'Email already registered. Please sign in instead.' });
  }

  const userCount = await db.user.count();
  const requestedRole = String(body.role || 'marketer').trim().toUpperCase() as DbRole;
  const allowedRoles: DbRole[] = ['OWNER', 'ADMIN', 'MARKETER', 'VIEWER'];
  const safeRequestedRole: DbRole = allowedRoles.includes(requestedRole) ? requestedRole : 'MARKETER';

  let userRole: DbRole;
  if (userCount === 0) {
    // First user in the system always becomes the owner.
    userRole = 'OWNER';
  } else if (safeRequestedRole === 'OWNER' || safeRequestedRole === 'ADMIN') {
    // Only an already-authenticated OWNER can grant OWNER/ADMIN.
    const authHeader = req.headers.authorization;
    const requester = verifyAccessToken(
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null
    );
    const requesterIsOwner =
      !!requester && String(requester.role).toUpperCase() === 'OWNER';
    userRole = requesterIsOwner ? safeRequestedRole : 'MARKETER';
  } else {
    userRole = safeRequestedRole;
  }

  const passwordHash = await bcrypt.hash(
    body.password,
    Number(process.env.BCRYPT_SALT_ROUNDS) || 12
  );

  const user = await db.user.create({
    data: {
      email,
      passwordHash,
      fullName,
      role: userRole,
      phone,
      whatsappOptIn: false,
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      phone: true,
      createdAt: true,
    },
  });

  // Issue tokens immediately so the register page can log the user straight in.
  const accessToken = generateAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });
  const refreshToken = generateRefreshToken({
    userId: user.id,
    email: user.email,
    role: user.role,
  });
  setRefreshCookie(res, refreshToken);

  res.status(201).json({
    accessToken,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      phone: user.phone,
    },
    message: 'Account created successfully',
  });
});

/**
 * POST /api/auth/refresh
 * Rotate refresh token using HttpOnly cookie.
 */
router.post('/refresh', async (req, res) => {
  const refreshToken = req.cookies?.refresh_token;
  if (!refreshToken) {
    return res.status(401).json({ error: 'No refresh token' });
  }

  try {
    const payload = verifyRefreshToken(refreshToken);
    const accessToken = generateAccessToken({
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
    });

    // Rotate refresh token
    const newRefreshToken = generateRefreshToken({
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
    });

    setRefreshCookie(res, newRefreshToken);

    res.json({ accessToken });
  } catch {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }
});

/**
 * GET /api/auth/me — current user from the access token
 */
router.get('/me', async (req, res) => {
  const authHeader = req.headers.authorization;
  const decoded = verifyAccessToken(
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null
  );
  if (!decoded) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const user = await db.user.findUnique({
    where: { id: decoded.id },
    select: { id: true, email: true, fullName: true, role: true, phone: true, isActive: true },
  });
  if (!user || !user.isActive) {
    return res.status(401).json({ error: 'User not found or inactive' });
  }
  res.json({ user });
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', (_req, res) => {
  res.clearCookie('refresh_token', { path: '/api/auth/refresh' });
  res.json({ message: 'Logged out' });
});

export default router;
