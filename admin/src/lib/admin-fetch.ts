export type AdminRole = 'admin' | 'superadmin' | 'growth';

export function getAdminRole(): AdminRole {
  if (typeof document === 'undefined') return 'admin';
  const match = document.cookie.match(/(?:^|;\s*)admin_role=([^;]+)/);
  const val = match?.[1];
  if (val === 'superadmin') return 'superadmin';
  if (val === 'growth') return 'growth';
  return 'admin';
}

export function isSuperAdmin(): boolean {
  return getAdminRole() === 'superadmin';
}

function getJwtToken(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)admin_token=([^;]+)/);
  return match?.[1] ?? null;
}

function getApiKey(role: AdminRole): string {
  if (role === 'superadmin') {
    return process.env['NEXT_PUBLIC_SUPER_ADMIN_API_KEY'] ?? '';
  }
  return process.env['NEXT_PUBLIC_ADMIN_API_KEY'] ?? '';
}

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? '';

function getAdminEmail(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)admin_email=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const role = getAdminRole();
  const jwt = getJwtToken();
  const authHeader = jwt ? `Bearer ${jwt}` : `Bearer ${getApiKey(role)}`;
  const email = getAdminEmail();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
      ...(email && { 'X-Admin-Email': email }),
      ...init?.headers,
    },
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}
