// All browser API calls go through this app's own origin (`/api/*`).
// next.config.js rewrites `/api/:path*` to the Express API. Keeping requests
// same-origin makes the httpOnly refresh cookie first-party (works in Safari
// too) and avoids a CORS preflight on every request.
import { isTokenExpired } from '@/lib/auth';

function resolveUrl(path: string): string {
  if (path.startsWith('http')) return path;
  return path.startsWith('/api/') || path === '/api' ? path : `/api${path}`;
}

// Endpoints where a 401 means "wrong credentials", not "expired access token".
const NO_REFRESH_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/password-reset',
];

function isNoRefreshPath(path: string): boolean {
  try {
    const pathname = path.startsWith('http') ? new URL(path).pathname : resolveUrl(path);
    return NO_REFRESH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  } catch {
    return false;
  }
}

function readToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('access_token');
}

function storeAccessToken(token: string) {
  if (typeof window !== 'undefined') localStorage.setItem('access_token', token);
}

function clearStoredSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('access_token');
  localStorage.removeItem('user');
}

/** Session expired and cannot be refreshed → send the user back to login once. */
function redirectToLogin() {
  if (typeof window === 'undefined') return;
  clearStoredSession();
  if (window.location.pathname.startsWith('/login')) return;
  const next = `${window.location.pathname}${window.location.search}`;
  window.location.href = `/login?next=${encodeURIComponent(next)}`;
}

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Exchange the httpOnly refresh cookie for a fresh access token.
 * Concurrent 401s share one request so the rotating cookie is not raced.
 */
export async function refreshSession(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) return false;
        const data = await res.json().catch(() => ({} as any));
        if (typeof data?.accessToken !== 'string' || !data.accessToken) return false;
        storeAccessToken(data.accessToken);
        if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

/**
 * Make sure the browser has a usable access token. Called on protected page
 * load: a locally expired/missing token is restored from the refresh cookie
 * before redirecting the user to login.
 */
export async function restoreSession(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const token = localStorage.getItem('access_token');
  if (token && !isTokenExpired(token)) return true;
  const hadSession = !!token || !!localStorage.getItem('user');
  if (token) {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user');
  }
  // A browser that never logged in / already signed out has no refresh cookie —
  // skip the pointless 401 request and let the caller redirect straight away.
  if (!hadSession) return false;
  return refreshSession();
}

function buildHeaders(init: HeadersInit | undefined, token: string | null, hasBody: boolean, isForm: boolean) {
  const headers: Record<string, string> = {};
  if (init) {
    const h = init as Record<string, string>;
    Object.keys(h).forEach((key) => {
      headers[key] = h[key];
    });
  }
  // Only declare a JSON body when one is actually sent.
  if (hasBody && !isForm && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

export async function apiRequest(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const url = resolveUrl(path);
  const hasBody = options.body !== undefined && options.body !== null;
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const doFetch = (token: string | null) =>
    fetch(url, {
      ...options,
      credentials: 'include',
      headers: buildHeaders(options.headers, token, hasBody, isForm),
    });

  let response = await doFetch(readToken());

  if (response.status === 401 && !isNoRefreshPath(path) && typeof window !== 'undefined') {
    const refreshed = await refreshSession();
    if (refreshed) {
      response = await doFetch(readToken());
    }
    if (!refreshed || response.status === 401) {
      redirectToLogin();
    }
  }

  return response;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiJson<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  let response: Response;
  try {
    response = await apiRequest(path, options);
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(
      'Could not reach the server. Please check your internet connection and try again.',
      0
    );
  }
  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const details = Array.isArray(errorBody.details)
      ? `: ${errorBody.details.map((d: any) => `${(d.path || []).join('.')} ${d.message}`).join('; ')}`
      : '';
    const fallback =
      response.status === 404
        ? 'The requested item was not found. It may have been removed.'
        : `Request failed (HTTP ${response.status}). Please try again.`;
    throw new ApiError((errorBody.error || fallback) + details, response.status);
  }
  return response.json();
}

/** Resolve a stored media URL (absolute, relative /api path) for previews. */
export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  return resolveUrl(url);
}

/** Upload a multipart file (image/video) with the same auth handling as apiJson. */
export async function apiUpload<T = any>(path: string, formData: FormData): Promise<T> {
  const url = resolveUrl(path);

  const doUpload = (token: string | null) => {
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return fetch(url, { method: 'POST', body: formData, headers, credentials: 'include' });
  };

  let response = await doUpload(readToken());

  if (response.status === 401 && typeof window !== 'undefined') {
    const refreshed = await refreshSession();
    if (refreshed) {
      response = await doUpload(readToken());
    }
    if (!refreshed || response.status === 401) {
      redirectToLogin();
    }
  }

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({} as any));
    throw new ApiError(errorBody.error || `Upload failed with status ${response.status}`, response.status);
  }
  return response.json();
}

export const api = {
  get: <T = any>(path: string, options?: RequestInit) =>
    apiJson<T>(path, { ...options, method: 'GET' }),
  post: <T = any>(path: string, body?: any, options?: RequestInit) =>
    apiJson<T>(path, {
      ...options,
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  put: <T = any>(path: string, body?: any, options?: RequestInit) =>
    apiJson<T>(path, {
      ...options,
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  patch: <T = any>(path: string, body?: any, options?: RequestInit) =>
    apiJson<T>(path, {
      ...options,
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  delete: <T = any>(path: string, body?: any, options?: RequestInit) =>
    apiJson<T>(path, {
      ...options,
      method: 'DELETE',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
};
