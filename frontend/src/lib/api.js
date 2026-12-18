/**
 * Thin fetch wrapper: attaches the JWT, parses JSON, normalises errors and
 * signals 401s to AuthContext so an expired session logs out cleanly.
 */
// Where the API lives. Local dev: empty, Vite proxies /api to localhost:5000.
// Production: VITE_API_URL (set in Vercel) or, if that is missing, the deployed Render API.
// Without this fallback a production build would POST to Vercel itself, which answers 405.
const DEFAULT_PROD_API = 'https://studyrack-api.onrender.com';
const BASE = (import.meta.env.VITE_API_URL || (import.meta.env.PROD ? DEFAULT_PROD_API : '')).trim().replace(/\/+$/, '');
const TOKEN_KEY = 'studyrack_token';

export const apiUrl = (path) => `${BASE}${path}`;

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

let unauthorizedHandler = null;
export const onUnauthorized = (fn) => {
  unauthorizedHandler = fn;
};

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const authHeaders = () => {
  const t = tokenStore.get();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

export async function api(path, { method = 'GET', body, form, signal, raw = false } = {}) {
  const headers = { ...authHeaders() };
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(apiUrl(path), { method, headers, body: payload, signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }

  if (res.status === 401 && tokenStore.get() && !path.startsWith('/api/auth/login')) {
    unauthorizedHandler?.();
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    // A gateway error without our JSON body means the API itself is down (e.g. the dev proxy can't reach it).
    const unreachable = !data.error && [500, 502, 503, 504].includes(res.status);
    const message = unreachable
      ? 'Cannot reach the StudyRack server. Make sure the backend is running, then try again.'
      : data.error || `Request failed (${res.status})`;
    throw new ApiError(res.status, message, data.details);
  }
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
}

/** Upload with progress events (fetch has no upload progress). */
export function uploadWithProgress(path, form, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl(path));
    const t = tokenStore.get();
    if (t) xhr.setRequestHeader('Authorization', `Bearer ${t}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else {
        if (xhr.status === 401) unauthorizedHandler?.();
        reject(new ApiError(xhr.status, data.error || `Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, 'Upload failed: cannot reach the server.'));
    xhr.send(form);
  });
}
