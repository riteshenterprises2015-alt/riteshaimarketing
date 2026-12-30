// Staff portal API helper — uses its own token store so a staff login never
// mixes with the owner session in the same browser.
const STAFF_TOKEN_KEY = 'staff_access_token';
const STAFF_USER_KEY = 'staff_user';

export interface StaffSessionUser {
  id: string;
  name: string;
  loginId: string;
  ownerId: string;
  role: 'STAFF';
}

export class StaffApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'StaffApiError';
    this.status = status;
  }
}

export function getStaffToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STAFF_TOKEN_KEY);
}

export function getStaffUser(): StaffSessionUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STAFF_USER_KEY);
    return raw ? (JSON.parse(raw) as StaffSessionUser) : null;
  } catch {
    return null;
  }
}

export function setStaffSession(token: string, user: any) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STAFF_TOKEN_KEY, token);
  localStorage.setItem(STAFF_USER_KEY, JSON.stringify(user));
}

export function clearStaffSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STAFF_TOKEN_KEY);
  localStorage.removeItem(STAFF_USER_KEY);
  sessionStorage.removeItem('staff_user');
}

export function isStaffAuthenticated(): boolean {
  return !!getStaffToken();
}

function redirectToStaffLogin() {
  if (typeof window === 'undefined') return;
  clearStaffSession();
  if (window.location.pathname.startsWith('/staff/login')) return;
  window.location.href = '/staff/login';
}

async function staffRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStaffToken();
  const headers: Record<string, string> = {};
  if (options.body !== undefined && options.body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(path, { ...options, headers });
  } catch {
    throw new StaffApiError('Could not reach the server. Please check your internet connection and try again.', 0);
  }
  if (res.status === 401 && !path.includes('/api/auth/staff-login')) {
    redirectToStaffLogin();
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({} as any));
    throw new StaffApiError(body?.error || `Request failed (HTTP ${res.status}). Please try again.`, res.status);
  }
  return res.json();
}

export const staffApi = {
  get: <T = any>(path: string) => staffRequest<T>(path, { method: 'GET' }),
  post: <T = any>(path: string, body?: any) =>
    staffRequest<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T = any>(path: string, body?: any) =>
    staffRequest<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T = any>(path: string) => staffRequest<T>(path, { method: 'DELETE' }),
};

export async function staffLogin(userId: string, password: string) {
  let res: Response;
  try {
    res = await fetch('/api/auth/staff-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, password }),
    });
  } catch {
    throw new StaffApiError('Could not reach the server. Please check your internet connection and try again.', 0);
  }
  const body = await res.json().catch(() => ({} as any));
  if (!res.ok) {
    throw new StaffApiError(body?.error || 'Login failed. Please check your User ID and password.', res.status);
  }
  setStaffSession(body.accessToken, body.staff);
  return body;
}

export async function staffLogout() {
  try {
    await fetch('/api/auth/staff-logout', { method: 'POST' });
  } catch {
    /* stateless logout */
  }
  clearStaffSession();
}
