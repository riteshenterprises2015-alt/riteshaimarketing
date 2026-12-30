import { Request, Response, NextFunction } from 'express';
import jwt, { SignOptions, Secret } from 'jsonwebtoken';
import { env } from '../config';
import { logger } from '../lib/logger';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
    /** Present only on staff portal tokens issued by /api/auth/staff-login. */
    staffId?: string;
    ownerId?: string;
  };
}

const EXEMPT_PATHS = ['/health', '/', '/api/auth/login', '/api/auth/register'];

/**
 * Authentication middleware — verifies JWT access token.
 * Requires Authorization: Bearer <token>
 */
export function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  // Use the original URL (without query string) instead of req.path: when this
  // middleware is mounted on a sub-path (e.g. router.use('/orders', authenticate))
  // Express rewrites req.path to '/', which would falsely match the exempt '/'.
  const path = String(req.originalUrl || req.url || req.path || '').split('?')[0];

  // Allow exempt paths
  if (EXEMPT_PATHS.includes(path)) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid authorization header' });
  }

  const token = authHeader.substring(7);

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET as Secret) as {
      userId: string;
      email: string;
      role: string;
      staffId?: string;
      ownerId?: string;
    };
    const role = String(decoded.role || '').toUpperCase();
    if (role === 'STAFF') {
      // Staff tokens are intentionally limited to the staff portal endpoints.
      // They never grant access to the owner's general APIs.
      const allowed = path.startsWith('/api/staff-portal') || path === '/api/auth/staff-logout';
      if (!allowed) {
        return res.status(403).json({ error: 'Staff accounts can only use the staff dashboard.' });
      }
      if (!decoded.staffId || !decoded.ownerId) {
        return res.status(401).json({ error: 'Invalid or expired token' });
      }
      req.user = {
        id: decoded.staffId,
        email: decoded.email,
        role: 'STAFF',
        staffId: decoded.staffId,
        ownerId: decoded.ownerId,
      };
      return next();
    }
    req.user = {
      id: decoded.userId,
      email: decoded.email,
      role: decoded.role,
    };
    next();
  } catch (err) {
    logger.warn({ err }, 'JWT verification failed');
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * Role-based authorization middleware.
 * Usage: authorize('owner'), authorize('owner', 'admin')
 */
export function authorize(...allowedRoles: string[]) {
  const allowed = allowedRoles.map((r) => r.toUpperCase());
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    // DB roles are stored uppercase (OWNER, ADMIN, MARKETER, VIEWER).
    // Normalize both sides so authorize('owner') and authorize('OWNER') behave the same.
    if (!allowed.includes(String(req.user.role).toUpperCase())) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

/**
 * Verify a raw access token string and return the authenticated user, or null.
 */
export function verifyAccessToken(
  token: string | undefined | null
): { id: string; email: string; role: string } | null {
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET as Secret) as {
      userId: string;
      email: string;
      role: string;
    };
    return { id: decoded.userId, email: decoded.email, role: decoded.role };
  } catch {
    return null;
  }
}

/**
 * Owner-only middleware — for paid ads and sensitive operations.
 */
export const requireOwner = authorize('owner');

/**
 * Generate access JWT (short-lived).
 */
export function generateAccessToken(payload: {
  userId: string;
  email: string;
  role: string;
  staffId?: string;
  ownerId?: string;
}): string {
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_TTL as any,
    issuer: 'riteshe-ai-marketing',
  };
  return jwt.sign(payload, env.JWT_SECRET as Secret, options);
}

/**
 * Generate refresh JWT (long-lived).
 */
export function generateRefreshToken(payload: {
  userId: string;
  email: string;
  role: string;
}): string {
  const options: SignOptions = {
    expiresIn: env.JWT_REFRESH_TTL as any,
    issuer: 'riteshe-ai-marketing',
  };
  return jwt.sign(payload, env.REFRESH_TOKEN_SECRET as Secret, options);
}

/**
 * Verify refresh token.
 */
export function verifyRefreshToken(token: string) {
  return jwt.verify(token, env.REFRESH_TOKEN_SECRET as Secret) as {
    userId: string;
    email: string;
    role: string;
  };
}
