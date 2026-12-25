// API origin override (optional). When unset, requests go to the same-origin
// `/api/*` path which next.config.js rewrites to the Express API server.
const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');

function resolveUrl(path: string): string {
  if (path.startsWith('http')) return path;
  const normalized = path.startsWith('/api/') || path === '/api' ? path : `/api${path}`;
  return API_ORIGIN ? `${API_ORIGIN}${normalized}` : normalized;
}

export async function apiRequest(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const url = resolveUrl(path);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  // Merge provided headers
  if (options.headers) {
    const h = options.headers as Record<string, string>;
    Object.keys(h).forEach((key) => {
      headers[key] = h[key];
    });
  }

  // Attach access token if available (client-side)
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('access_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  // Access token expired/invalid → send the user back to login (except on auth calls).
  if (
    response.status === 401 &&
    typeof window !== 'undefined' &&
    !path.startsWith('/api/auth/') &&
    !window.location.pathname.startsWith('/login')
  ) {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user');
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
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
        ? 'Service not found (404). If you opened the API link, please use the web app link instead.'
        : `Request failed with status ${response.status}`;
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
  const headers: Record<string, string> = {};
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('access_token');
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, { method: 'POST', body: formData, headers });

  if (
    response.status === 401 &&
    typeof window !== 'undefined' &&
    !window.location.pathname.startsWith('/login')
  ) {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user');
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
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
  delete: <T = any>(path: string, options?: RequestInit) =>
    apiJson<T>(path, { ...options, method: 'DELETE' }),
};
