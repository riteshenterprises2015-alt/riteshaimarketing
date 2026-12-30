import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { db } from '../../lib/db';
import { env } from '../../config';
import { logger } from '../../lib/logger';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  verifyAccessToken,
} from '../../middleware/auth';
import { validateBody } from '../../middleware/validation';
import {
  ChangePasswordSchema,
  ForgotPasswordSchema,
  LoginSchema,
  RecoverPasswordSchema,
  RegisterSchema,
  ResetPasswordSchema,
} from '../../shared';
import { getEmailDeliveryStatus, sendEmail } from '../../services/email';
import {
  buildPasswordResetEmail,
  generatePasswordResetToken,
  hashPasswordResetToken,
  isRecoveryCodeConfigured,
  passwordResetExpiresAt,
  verifyRecoveryCode,
} from '../../services/password-reset';

const router = Router();

type DbRole = 'OWNER' | 'ADMIN' | 'MARKETER' | 'VIEWER';

const RESET_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

// Login brute-force protection: failed attempts only (successful logins do not count).
const loginLimiter = rateLimit({
  windowMs: RESET_ATTEMPT_WINDOW_MS,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

// Password reset endpoints are public — keep them strictly rate limited.
const forgotPasswordLimiter = rateLimit({
  windowMs: RESET_ATTEMPT_WINDOW_MS,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please try again in 15 minutes.' },
});

const resetPasswordLimiter = rateLimit({
  windowMs: RESET_ATTEMPT_WINDOW_MS,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Please try again in 15 minutes.' },
});

function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, Number(process.env.BCRYPT_SALT_ROUNDS) || 12);
}

function normalizeEmail(value: unknown): string {
  return String(value || '').trim().toLowerCase();
}

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.SESSION_COOKIE_SECURE === 'true',
    sameSite: (process.env.SESSION_COOKIE_SAME_SITE || 'lax') as
      | 'lax'
      | 'strict'
      | 'none'
      | boolean,
    path: '/api/auth/refresh',
  };
}

function setRefreshCookie(res: any, refreshToken: string) {
  res.cookie('refresh_token', refreshToken, {
    ...refreshCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: any) {
  res.clearCookie('refresh_token', refreshCookieOptions());
}

/**
 * Record successful sign-ins for the owner/admin login-records page.
 * Never blocks sign-in: a logging failure is reported to server logs only.
 */
async function recordLogin(
  user: { id: string; email: string; fullName?: string | null; role?: string | null },
  req: any,
  method: 'password' | 'register'
) {
  try {
    const ipAddress = String(req.ip || req.socket?.remoteAddress || '').trim().slice(0, 100) || null;
    const userAgent =
      typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 300) : null;
    await db.auditLog.create({
      data: {
        userId: user.id,
        action: 'user_login',
        resourceType: 'user',
        resourceId: user.id,
        details: {
          email: user.email,
          fullName: user.fullName || null,
          role: user.role || null,
          method,
        },
        ipAddress,
        userAgent,
      },
    });
  } catch (err: any) {
    logger.warn({ err: err?.message, userId: user.id }, 'Could not record login event');
  }
}

/**
 * POST /api/auth/login
 */
router.post('/login', loginLimiter, validateBody(LoginSchema), async (req, res) => {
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

  await recordLogin(user, req, 'password');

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
 * POST /api/auth/staff-login
 * Separate sign-in for Staff Master portal users (User ID + password stored on
 * the Staff row). Returns a restricted STAFF token that can only call
 * /api/staff-portal/* and never exposes the owner's general APIs.
 */
router.post('/staff-login', loginLimiter, async (req, res) => {
  const loginId = String((req.body || {}).userId ?? (req.body || {}).loginId ?? '').trim().toLowerCase();
  const password = String((req.body || {}).password ?? '');
  if (!loginId || !password) {
    return res.status(400).json({ error: 'User ID and password are required.' });
  }
  const staff = await db.staff.findUnique({ where: { loginId } });
  if (!staff || !staff.isActive || !staff.passwordHash) {
    return res.status(401).json({ error: 'Invalid user ID or password.' });
  }
  const valid = await bcrypt.compare(password, staff.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid user ID or password.' });
  }
  const accessToken = generateAccessToken({
    userId: staff.id,
    email: staff.loginId || loginId,
    role: 'STAFF',
    staffId: staff.id,
    ownerId: staff.ownerId,
  });
  try {
    await db.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } });
    await db.auditLog.create({
      data: {
        userId: staff.ownerId,
        action: 'staff_login',
        resourceType: 'staff',
        resourceId: staff.id,
        details: { staffId: staff.id, name: staff.name, loginId: staff.loginId },
        ipAddress: String(req.ip || req.socket?.remoteAddress || '').trim().slice(0, 100) || null,
      },
    });
  } catch {
    /* login must not fail because of logging */
  }
  res.json({
    accessToken,
    staff: {
      id: staff.id,
      name: staff.name,
      loginId: staff.loginId,
      ownerId: staff.ownerId,
      role: 'STAFF',
    },
  });
});

/**
 * POST /api/auth/staff-logout
 * Staff tokens are stateless; this endpoint acknowledges sign-out.
 */
router.post('/staff-logout', async (_req, res) => {
  res.json({ ok: true });
});

/**
 * POST /api/auth/register
 * The first registered user becomes OWNER.
 * Every later self-registered account is always a MARKETER (the old
 * Marketer/Viewer role choice is no longer offered or honoured).
 * An authenticated OWNER may still create ADMIN/OWNER accounts via this endpoint.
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
    // Public self-registration always creates a MARKETER account.
    userRole = 'MARKETER';
  }

  const passwordHash = await hashPassword(body.password);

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

  await recordLogin(user, req, 'register');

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
    // Re-check the account so deactivated/deleted users cannot keep refreshing
    // and so role changes take effect on the next token.
    const user = await db.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, fullName: true, role: true, phone: true, isActive: true, deletedAt: true },
    });
    if (!user || !user.isActive || user.deletedAt) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    // Rotate refresh token
    const newRefreshToken = generateRefreshToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    setRefreshCookie(res, newRefreshToken);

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
  clearRefreshCookie(res);
  res.json({ message: 'Logged out' });
});

/**
 * GET /api/auth/password-reset/status
 * Public, non-sensitive: lets the forgot-password page show honest options
 * (email link vs owner recovery code) instead of failing silently.
 */
router.get('/password-reset/status', (_req, res) => {
  const delivery = getEmailDeliveryStatus();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    emailConfigured: delivery.configured,
    emailProvider: delivery.provider,
    recoveryCodeEnabled: isRecoveryCodeConfigured(env.PASSWORD_RESET_RECOVERY_CODE),
    resetTtlMinutes: env.PASSWORD_RESET_TTL_MINUTES,
  });
});

/**
 * POST /api/auth/forgot-password
 * Sends a one-time reset link when email delivery is configured. Always returns
 * the same generic message so the endpoint cannot be used to discover accounts.
 */
router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  validateBody(ForgotPasswordSchema),
  async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const delivery = getEmailDeliveryStatus();

    if (!delivery.configured) {
      return res.json({
        delivery: 'unavailable',
        emailConfigured: false,
        message:
          'Email delivery is not configured on the server yet, so a reset link cannot be emailed. Use the recovery code option instead.',
      });
    }

    const generic = {
      delivery: 'email',
      emailConfigured: true,
      message: 'If an account exists for that email, a password reset link has been sent.',
    };

    try {
      const user = await db.user.findUnique({ where: { email } });
      if (!user || !user.isActive || user.deletedAt) {
        return res.json(generic);
      }

      const token = generatePasswordResetToken();
      const ttlMinutes = env.PASSWORD_RESET_TTL_MINUTES;
      const expiresAt = passwordResetExpiresAt(ttlMinutes);
      await db.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: hashPasswordResetToken(token),
          passwordResetExpiresAt: expiresAt,
        },
      });

      const frontend = env.FRONTEND_URL.replace(/\/$/, '');
      const resetUrl = `${frontend}/reset-password?token=${encodeURIComponent(token)}`;
      const mail = buildPasswordResetEmail({ fullName: user.fullName, resetUrl, ttlMinutes });
      try {
        await sendEmail({ to: user.email, ...mail });
      } catch (sendErr: any) {
        logger.error({ err: sendErr?.message }, 'Password reset email delivery failed');
        // The link never left the server — do not leave a usable token behind.
        await db.user
          .update({
            where: { id: user.id },
            data: { passwordResetTokenHash: null, passwordResetExpiresAt: null },
          })
          .catch(() => undefined);
        return res.status(502).json({
          error:
            'Could not send the reset email right now. Please try again later, or use the recovery code option.',
          emailConfigured: true,
        });
      }

      return res.json(generic);
    } catch (err: any) {
      logger.error({ err: err?.message }, 'Forgot password request failed');
      return res.status(500).json({
        error: 'Could not process the password reset request. Please try again later.',
      });
    }
  }
);

/**
 * POST /api/auth/reset-password
 * Consumes a one-time reset token from the emailed link.
 */
router.post(
  '/reset-password',
  resetPasswordLimiter,
  validateBody(ResetPasswordSchema),
  async (req, res) => {
    const { token, password } = req.body as z.infer<typeof ResetPasswordSchema>;
    const tokenHash = hashPasswordResetToken(token);
    const now = new Date();

    try {
      const user = await db.user.findUnique({ where: { passwordResetTokenHash: tokenHash } });
      if (
        !user ||
        !user.isActive ||
        user.deletedAt ||
        !user.passwordResetExpiresAt ||
        user.passwordResetExpiresAt.getTime() <= now.getTime()
      ) {
        return res.status(400).json({
          error: 'This reset link is invalid or has expired. Please request a new one.',
        });
      }

      const passwordHash = await hashPassword(password);
      // Conditional update makes the token single-use even under concurrent requests.
      const updated = await db.user.updateMany({
        where: {
          id: user.id,
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: { gt: now },
          isActive: true,
          deletedAt: null,
        },
        data: {
          passwordHash,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
      });
      if (updated.count === 0) {
        return res.status(400).json({
          error: 'This reset link is invalid or has expired. Please request a new one.',
        });
      }

      return res.json({
        message: 'Password updated successfully. You can sign in with your new password.',
      });
    } catch (err: any) {
      logger.error({ err: err?.message }, 'Password reset failed');
      return res.status(500).json({ error: 'Could not reset the password. Please try again.' });
    }
  }
);

/**
 * POST /api/auth/reset-password/recovery
 * Owner-only lockout recovery using the server-side recovery code
 * (PASSWORD_RESET_RECOVERY_CODE). Works when email delivery is not configured.
 */
router.post(
  '/reset-password/recovery',
  resetPasswordLimiter,
  validateBody(RecoverPasswordSchema),
  async (req, res) => {
    const { email: rawEmail, recovery_code, new_password } = req.body as z.infer<
      typeof RecoverPasswordSchema
    >;
    const expectedCode = env.PASSWORD_RESET_RECOVERY_CODE || '';
    if (!isRecoveryCodeConfigured(expectedCode)) {
      return res.status(503).json({
        error: 'Recovery code reset is not enabled on this server yet.',
      });
    }

    if (!verifyRecoveryCode(recovery_code, expectedCode)) {
      return res.status(401).json({ error: 'Invalid email or recovery code.' });
    }

    try {
      const email = normalizeEmail(rawEmail);
      const user = await db.user.findUnique({ where: { email } });
      if (
        !user ||
        !user.isActive ||
        user.deletedAt ||
        String(user.role).toUpperCase() !== 'OWNER'
      ) {
        return res.status(401).json({ error: 'Invalid email or recovery code.' });
      }

      const passwordHash = await hashPassword(new_password);
      await db.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
      });

      return res.json({
        message: 'Password updated successfully. You can sign in with your new password.',
      });
    } catch (err: any) {
      logger.error({ err: err?.message }, 'Recovery password reset failed');
      return res.status(500).json({ error: 'Could not reset the password. Please try again.' });
    }
  }
);

/**
 * POST /api/auth/change-password
 * Signed-in users can change their password from Settings.
 */
router.post(
  '/change-password',
  validateBody(ChangePasswordSchema),
  async (req, res) => {
    const authHeader = req.headers.authorization;
    const decoded = verifyAccessToken(
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null
    );
    if (!decoded) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { current_password, new_password } = req.body as z.infer<typeof ChangePasswordSchema>;
    try {
      const user = await db.user.findUnique({ where: { id: decoded.id } });
      if (!user || !user.isActive || user.deletedAt) {
        return res.status(401).json({ error: 'Account not found or inactive' });
      }

      const valid = await bcrypt.compare(current_password, user.passwordHash);
      if (!valid) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
      if (await bcrypt.compare(new_password, user.passwordHash)) {
        return res.status(400).json({
          error: 'New password must be different from your current password.',
        });
      }

      const passwordHash = await hashPassword(new_password);
      await db.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
      });
      return res.json({ message: 'Password changed successfully.' });
    } catch (err: any) {
      logger.error({ err: err?.message }, 'Change password failed');
      return res.status(500).json({ error: 'Could not change the password. Please try again.' });
    }
  }
);

export default router;
