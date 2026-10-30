import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { createHmac, timingSafeEqual } from 'crypto';

const APP_NAME = process.env['APP_NAME'] ?? 'ChannelOps';
export const metadata = { title: `${APP_NAME} Admin` };

type AuthResult = { ok: false } | { ok: true; role: 'admin' | 'superadmin' | 'growth'; isBootstrap: boolean };

function adminJwtSecret(): string {
  const secret = process.env['ADMIN_JWT_SECRET'];
  if (!secret) throw new Error('ADMIN_JWT_SECRET is not set');
  return secret;
}

function verifyToken(token: string): { role: 'admin' | 'superadmin' | 'growth'; bootstrap: boolean } | null {
  const dot = token.indexOf('.');
  if (dot === -1) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac('sha256', adminJwtSecret()).update(data).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch { return null; }
  let payload: { role?: string; exp?: number; bootstrap?: boolean };
  try { payload = JSON.parse(Buffer.from(data, 'base64url').toString()) as typeof payload; }
  catch { return null; }
  if (typeof payload.exp === 'number' && Date.now() > payload.exp) return null;
  const role = payload.role;
  if (role === 'superadmin' || role === 'admin' || role === 'growth') {
    return { role, bootstrap: payload.bootstrap === true };
  }
  return null;
}

async function checkAuth(): Promise<AuthResult> {
  const store = await cookies();
  const session = store.get('admin_session')?.value;
  if (!session) return { ok: false };

  const verified = verifyToken(session);
  if (verified) return { ok: true, role: verified.role, isBootstrap: verified.bootstrap };

  // Backward compat: raw password sessions created before the JWT update
  const adminPassword = process.env['ADMIN_PASSWORD'];
  const superPassword = process.env['SUPER_ADMIN_PASSWORD'];
  const growthPassword = process.env['GROWTH_ADMIN_PASSWORD'];
  if (superPassword && session === superPassword) return { ok: true, role: 'superadmin', isBootstrap: true };
  if (growthPassword && session === growthPassword) return { ok: true, role: 'growth', isBootstrap: true };
  if (adminPassword && session === adminPassword) return { ok: true, role: 'admin', isBootstrap: true };

  return { ok: false };
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'System Admin',
  superadmin: 'Super Admin',
  growth: 'Growth',
};

const ROLE_BADGE_COLORS: Record<string, string> = {
  admin: '#374151',
  superadmin: '#C84000',
  growth: '#10b981',
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const headerList = await headers();
  const pathname = headerList.get('x-pathname') ?? '';
  const isLoginPage = pathname === '/login' || pathname.startsWith('/login');

  let role: 'admin' | 'superadmin' | 'growth' = 'admin';
  let isBootstrap = false;

  if (!isLoginPage) {
    const auth = await checkAuth();
    if (!auth.ok) redirect('/login');
    role = auth.role;
    isBootstrap = auth.isBootstrap;
  }

  const roleLabel = ROLE_LABELS[role] ?? 'Admin';
  const isSuper = role === 'superadmin';
  const badgeColor = ROLE_BADGE_COLORS[role] ?? '#374151';

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body style={{ margin: 0, fontFamily: 'system-ui, -apple-system, sans-serif', background: '#F7F6F3' }}>
        {!isLoginPage && (
          <nav style={{
            background: '#0F0E0C',
            color: '#fff',
            padding: '0 1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '2rem',
            height: 52,
            position: 'sticky',
            top: 0,
            zIndex: 100,
          }}>
            <a href="/" style={{ fontWeight: 700, fontSize: 15, color: '#C84000', textDecoration: 'none' }}>
              {APP_NAME} Admin
            </a>
            <a href="/orgs" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Orgs</a>
            <a href="/plan-configs" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Plans</a>
            <a href="/feature-flags" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Flags</a>
            {isSuper && <a href="/approval-queue" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Approvals</a>}
            <a href="/users" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Users</a>
            {isSuper && <a href="/admin-users" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Admins</a>}
            <a href="/analytics" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Analytics</a>
            <a href="/audit-log" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Audit log</a>
            {isSuper && <a href="/system-settings" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Settings</a>}
            <span style={{ flex: 1 }} />
            {/* Role badge */}
            <span style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.05em',
              padding: '3px 10px',
              borderRadius: 20,
              background: badgeColor,
              color: '#fff',
            }}>
              {roleLabel}
            </span>
            <form action="/login" method="post">
              <input type="hidden" name="_action" value="logout" />
              <button
                type="submit"
                style={{ background: 'none', border: 'none', color: '#888', fontSize: 13, cursor: 'pointer' }}
              >
                Sign out
              </button>
            </form>
          </nav>
        )}
        {isBootstrap && !isLoginPage && (
          <div style={{
            background: '#78350F',
            color: '#FDE68A',
            padding: '0.65rem 1.5rem',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
          }}>
            <span style={{ fontWeight: 700 }}>Bootstrap mode.</span>
            You are signed in with a shared env-var credential.
            {isSuper
              ? <> Go to <a href="/admin-users" style={{ color: '#FDE68A', fontWeight: 600 }}>Admin team</a> to create your personal account, then remove <code style={{ background: 'rgba(0,0,0,0.2)', padding: '1px 5px', borderRadius: 3 }}>SUPER_ADMIN_PASSWORD</code> from your environment.</>
              : <> Ask a Super Admin to create a named account for you.</>
            }
          </div>
        )}
        <main style={{ padding: isLoginPage ? 0 : '2rem' }}>
          {children}
        </main>
      </body>
    </html>
  );
}
