import {
  TOKEN_KEY,
  REFRESH_KEY,
  PROFILE_KEY,
  getStoredToken,
  getStoredRefreshToken,
  clearAuth,
  type AuthResponse,
} from '../game/ui/LoginModal';

const API_BASE = 'http://localhost:3000';

/**
 * Tek-ucuslu refresh: paralel 5 istek 401 alirsa tek bir refresh call'u bekler.
 */
let refreshInFlight: Promise<string | null> | null = null;

async function doRefresh(): Promise<string | null> {
  const rt = getStoredRefreshToken();
  if (!rt) return null;

  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt }),
    });
    if (!res.ok) return null;
    const json: AuthResponse = await res.json();
    localStorage.setItem(TOKEN_KEY, json.accessToken);
    if (json.refreshToken) localStorage.setItem(REFRESH_KEY, json.refreshToken);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(json.user));
    return json.accessToken;
  } catch {
    return null;
  }
}

/**
 * Fetch wrapper — `Authorization: Bearer <access>` ekler, 401 olursa
 * refresh token ile access'i yeniler ve tek seferlik retry eder.
 * Refresh de fail ederse `clearAuth()` + null doner (caller 401'i alir).
 */
export async function authFetch(input: RequestInfo, init: RequestInit = {}): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res = await fetch(input, { ...init, headers });

  if (res.status !== 401) return res;

  // 401 — Refresh dene
  if (!refreshInFlight) {
    refreshInFlight = doRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  const newToken = await refreshInFlight;

  if (!newToken) {
    // Refresh basarisiz → session bitti
    clearAuth();
    return res; // orijinal 401 ile devam
  }

  // Tek retry
  const retryHeaders = new Headers(init.headers || {});
  retryHeaders.set('Authorization', `Bearer ${newToken}`);
  res = await fetch(input, { ...init, headers: retryHeaders });
  return res;
}

/**
 * JSON POST/GET shorthand'i — `authFetch` uzerinden gider.
 */
export async function authGetJson<T = any>(path: string): Promise<T> {
  const res = await authFetch(`${API_BASE}${path}`);
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson.message || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function authPostJson<T = any>(path: string, body: any): Promise<T> {
  const res = await authFetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson.message || `HTTP ${res.status}`);
  }
  return res.json();
}
