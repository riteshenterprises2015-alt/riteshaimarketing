const TOKEN_KEY = 'access_token';
const USER_KEY = 'user';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'OWNER' | 'ADMIN' | 'MARKETER' | 'VIEWER' | string;
  phone?: string | null;
}

export function setToken(token: string) {
  if (typeof window !== 'undefined') {
    localStorage.setItem(TOKEN_KEY, token);
  }
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function removeToken() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
}

export function setUser(user: any) {
  if (typeof window !== 'undefined') {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
}

export function getUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.role === 'string') {
      parsed.role = parsed.role.toUpperCase();
    }
    return parsed;
  } catch {
    return null;
  }
}

const decodeBase64Url = (input: string): string => {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  try {
    return decodeURIComponent(
      Array.from(binary)
        .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join('')
    );
  } catch {
    return binary;
  }
};

/** Decode JWT payload (no verification — for client-side expiry checks only). */
export function decodeTokenPayload(token: string): { exp?: number; userId?: string; role?: string } | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    return JSON.parse(decodeBase64Url(part));
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string | null): boolean {
  if (!token) return true;
  const payload = decodeTokenPayload(token);
  if (!payload?.exp) return false;
  return payload.exp * 1000 <= Date.now();
}

export function isAuthenticated(): boolean {
  const token = getToken();
  return !!token && !isTokenExpired(token);
}

/** Case-insensitive role check: hasRole('owner') matches role 'OWNER'. */
export function hasRole(role: string): boolean {
  const user = getUser();
  return !!user && String(user.role).toUpperCase() === role.toUpperCase();
}

export function isOwner(): boolean {
  return hasRole('OWNER');
}

export function isAdminOrOwner(): boolean {
  const user = getUser();
  if (!user) return false;
  const r = String(user.role).toUpperCase();
  return r === 'OWNER' || r === 'ADMIN';
}

export function isMarketer(): boolean {
  return hasRole('MARKETER');
}
