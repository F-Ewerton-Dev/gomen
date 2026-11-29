export interface PublicUser {
  id: string;
  username: string;
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? 'Erro na requisição');
  return data as T;
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? 'Erro na requisição');
  return data as T;
}

export const api = {
  register: (username: string, password: string, inviteCode: string) =>
    post<{ user: PublicUser }>('/api/auth/register', { username, password, inviteCode }),
  login: (username: string, password: string) =>
    post<{ user: PublicUser }>('/api/auth/login', { username, password }),
  logout: () => post<{ ok: true }>('/api/auth/logout', {}),
  me: () => get<{ user: PublicUser }>('/api/auth/me'),
  status: () => get<{ users: number; maxUsers: number }>('/api/auth/status'),
};
