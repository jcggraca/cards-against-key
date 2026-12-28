import type { Action, Credentials } from './types';

const NAME_KEY = 'cak-name';
const credKey = (code: string) => `cak-room:${code}`;

export class ApiError extends Error {}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  create: (name: string, isPublic: boolean) =>
    post<Credentials>('/api/rooms', { name, isPublic }),
  quick: (name: string) => post<Credentials>('/api/rooms/quick', { name }),
  join: (code: string, name: string) =>
    post<Credentials>(`/api/rooms/${encodeURIComponent(code)}/join`, { name }),
  act: (creds: Credentials, action: Action) =>
    post<{ ok: true }>(`/api/rooms/${encodeURIComponent(creds.code)}/action`, {
      token: creds.token,
      action,
    }),
};

export function saveCredentials(creds: Credentials) {
  sessionStorage.setItem(credKey(creds.code), JSON.stringify(creds));
}

export function loadCredentials(code: string): Credentials | null {
  try {
    const raw = sessionStorage.getItem(credKey(code));
    return raw ? (JSON.parse(raw) as Credentials) : null;
  } catch {
    return null;
  }
}

export function forgetCredentials(code: string) {
  sessionStorage.removeItem(credKey(code));
}

export function savedName() {
  return localStorage.getItem(NAME_KEY) ?? '';
}

export function rememberName(name: string) {
  localStorage.setItem(NAME_KEY, name.trim());
}

export function normalizeCode(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
}
