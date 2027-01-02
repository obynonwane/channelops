import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { createHmac, timingSafeEqual } from 'crypto';
import { DeliverabilityBanner } from '../components/DeliverabilityBanner';
import { ToastProvider } from '../components/Toast';
import { AdminStyles } from '../components/ui';
import { Sidebar } from '../components/sidebar';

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
  } catch {
    return null;
  }
  let payload: { role?: string; exp?: number; bootstrap?: boolean };
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString()) as typeof payload;
  } catch {
    return null;
  }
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
  return { ok: false };
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'System Admin',
  superadmin: 'Super Admin',
  growth: 'Growth',
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const headerList = await headers();
  const pathname = headerList.get('x-pathname') ?? '';
  const PUBLIC_PATHS = ['/login', '/setup', '/forgot-password', '/reset-password'];
  const isLoginPage = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));

  let role: 'admin' | 'superadmin' | 'growth' = 'admin';
  let isBootstrap = false;

  if (!isLoginPage) {
    const auth = await checkAuth();
    if (!auth.ok) redirect('/login');
    role = auth.role;
    isBootstrap = auth.isBootstrap;
  }

  const isSuper = role === 'superadmin';
  const roleLabel = ROLE_LABELS[role] ?? 'Admin';

  if (isLoginPage) {
    return (
      <html lang="en">
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <AdminStyles />
        </head>
        <body style={{ margin: 0, fontFamily: 'system-ui, -apple-system, sans-serif', background: 'var(--ui-bg)' }}>
          {children}
        </body>
      </html>
    );
  }

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <AdminStyles />
        <style>{`
          * { box-sizing: border-box; }
          body { margin: 0; }
        `}</style>
      </head>
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          background: 'var(--ui-bg)',
          display: 'flex',
          minHeight: '100vh',
        }}
      >
        <Sidebar appName={APP_NAME} pathname={pathname} isSuper={isSuper} roleLabel={roleLabel} />

        {/* ── Main area ── */}
        <div
          style={{
            flex: 1,
            marginLeft: 'var(--ui-side-w)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: '100vh',
          }}
        >
          {/* Bootstrap banner */}
          {isBootstrap && (
            <div
              style={{
                background: '#7c2d12',
                color: '#fed7aa',
                padding: '10px 28px',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: 15 }}>⚠️</span>
              <span style={{ fontWeight: 700 }}>Bootstrap mode.</span>
              <span>Go to</span>
              <a href="/admin-users" style={{ color: '#fdba74', fontWeight: 600 }}>
                Admin team
              </a>
              <span>to create a named superadmin account, then remove</span>
              <code
                style={{
                  background: 'rgba(0,0,0,0.3)',
                  padding: '1px 7px',
                  borderRadius: 4,
                  fontFamily: 'monospace',
                  fontSize: 12,
                }}
              >
                SUPER_ADMIN_PASSWORD
              </code>
              <span>from your environment.</span>
            </div>
          )}

          <DeliverabilityBanner />

          {/* Page content */}
          <main style={{ flex: 1, width: '100%', maxWidth: 1192, margin: '0 auto', padding: '36px 36px 64px' }}>
            <ToastProvider>{children}</ToastProvider>
          </main>
        </div>
      </body>
    </html>
  );
}
