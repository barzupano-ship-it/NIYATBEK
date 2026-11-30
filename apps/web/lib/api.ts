const TOKEN_KEY = 'smartpark_token';
const USER_KEY = 'smartpark_user';

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  active?: boolean;
  permissions?: string[];
};

export function getToken() {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setSession(token: string, user: AuthUser) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(path, { ...init, headers, cache: 'no-store' });
  const data = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (response.status === 401 && !path.startsWith('/api/auth/login')) {
    clearSession();
    if (typeof window !== 'undefined') window.location.href = '/login';
    throw new Error('Требуется авторизация');
  }
  if (!response.ok) {
    const message = Array.isArray(data.message) ? data.message.join('. ') : data.message;
    throw new Error(message || 'Ошибка запроса');
  }
  return data as T;
}
