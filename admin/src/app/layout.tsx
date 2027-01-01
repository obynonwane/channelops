import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { createHmac, timingSafeEqual } from 'crypto';
import { DeliverabilityBanner } from '../components/DeliverabilityBanner';
import { ToastProvider } from '../components/Toast';
import { AdminStyles } from '../components/ui';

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

const ROLE_COLORS: Record<string, { bg: string; text: string }> = {
  admin: { bg: '#1e293b', text: '#94a3b8' },
  superadmin: { bg: '#431407', text: '#fb923c' },
  growth: { bg: '#052e16', text: '#4ade80' },
};

type NavItem = { href: string; label: string; icon: string };
type NavGroup = { title: string; items: NavItem[] };

function buildNav(isSuper: boolean, isGrowth: boolean): NavGroup[] {
  return [
    {
      title: 'Data',
      items: [
        { href: '/orgs', label: 'Organisations', icon: '🏢' },
        { href: '/users', label: 'Users', icon: '👤' },
      ],
    },
    {
      title: 'Platform',
      items: [
        { href: '/feature-flags', label: 'Feature flags', icon: '🚩' },
        { href: '/bot-requests', label: 'Bot and app requests', icon: '🤖' },
        ...(isSuper ? [{ href: '/approval-queue', label: 'Approvals', icon: '✅' }] : []),
      ],
    },
    ...(isSuper
      ? [
          {
            title: 'Access',
            items: [
              { href: '/admin-users', label: 'Admin team', icon: '🛡️' },
              { href: '/sessions', label: 'Sessions', icon: '🔑' },
            ],
          },
        ]
      : []),
    {
      title: 'Reports',
      items: [
        { href: '/analytics', label: 'Analytics', icon: '📊' },
        { href: '/deliverability', label: 'Email deliverability', icon: '📬' },
        { href: '/whatsapp-link', label: 'WhatsApp linked phones', icon: '📱' },
        { href: '/audit-log', label: 'Audit log', icon: '📜' },
      ],
    },
    ...(isSuper
      ? [
          {
            title: 'System',
            items: [
              { href: '/credit-settings', label: 'Price and credits', icon: '💳' },
              { href: '/payment-providers', label: 'Payment providers', icon: '🏦' },
              { href: '/email-providers', label: 'Email providers', icon: '✉️' },
              { href: '/inbound-rejections', label: 'Rejected replies', icon: '🚫' },
              { href: '/deliverability-settings', label: 'Email sending limits', icon: '📈' },
              { href: '/whatsapp-link/settings', label: 'WhatsApp phone limits', icon: '🐢' },
              { href: '/system-settings', label: 'Settings', icon: '⚙️' },
            ],
          },
        ]
      : []),
  ];
}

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
  const isGrowth = role === 'growth';
  const roleLabel = ROLE_LABELS[role] ?? 'Admin';
  const roleStyle = ROLE_COLORS[role] ?? ROLE_COLORS['admin']!;
  const navGroups = buildNav(isSuper, isGrowth);

  if (isLoginPage) {
    return (
      <html lang="en">
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <AdminStyles />
        </head>
        <body style={{ margin: 0, fontFamily: 'system-ui, -apple-system, sans-serif', background: '#F7F6F3' }}>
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
          .nav-link {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 8px 14px;
            border-radius: 7px;
            font-size: 13.5px;
            font-weight: 500;
            color: #9ca3af;
            text-decoration: none;
            transition: background 0.15s, color 0.15s;
            cursor: pointer;
          }
          .nav-link:hover {
            background: rgba(255,255,255,0.07);
            color: #f9fafb;
          }
          .nav-link.active {
            background: rgba(200,64,0,0.18);
            color: #fb923c;
          }
          .nav-icon {
            font-size: 15px;
            width: 20px;
            text-align: center;
            flex-shrink: 0;
          }
        `}</style>
      </head>
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          background: '#F7F6F3',
          display: 'flex',
          minHeight: '100vh',
        }}
      >
        {/* ── Sidebar ── */}
        <aside
          style={{
            width: 232,
            minWidth: 232,
            background: '#111110',
            display: 'flex',
            flexDirection: 'column',
            position: 'fixed',
            top: 0,
            left: 0,
            bottom: 0,
            zIndex: 50,
            overflowY: 'auto',
          }}
        >
          {/* Logo */}
          <div style={{ padding: '20px 18px 16px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
            <a href="/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: '#C84000',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 15,
                  fontWeight: 800,
                  color: '#fff',
                  flexShrink: 0,
                }}
              >
                C
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#f9fafb', lineHeight: 1.2 }}>{APP_NAME}</div>
                <div style={{ fontSize: 10, color: '#6b7280', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  Admin
                </div>
              </div>
            </a>
          </div>

          {/* Nav groups */}
          <nav style={{ flex: 1, padding: '12px 10px' }}>
            {navGroups.map((group) => (
              <div key={group.title} style={{ marginBottom: 24 }}>
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: '#4b5563',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    padding: '0 10px',
                    marginBottom: 4,
                  }}
                >
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
                  return (
                    <a key={item.href} href={item.href} className={`nav-link${isActive ? ' active' : ''}`}>
                      <span className="nav-icon">{item.icon}</span>
                      {item.label}
                    </a>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Bottom: role + sign out */}
          <div style={{ padding: '12px 10px', borderTop: '1px solid rgba(255,255,255,0.07)' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 10px',
                borderRadius: 8,
                background: roleStyle.bg,
                marginBottom: 6,
              }}
            >
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: '#C84000',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#fff',
                  flexShrink: 0,
                }}
              >
                {roleLabel[0]}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: roleStyle.text, lineHeight: 1.3 }}>{roleLabel}</div>
                <div style={{ fontSize: 10.5, color: '#4b5563' }}>Signed in</div>
              </div>
            </div>
            <form action="/api/login" method="post">
              <input type="hidden" name="_action" value="logout" />
              <button
                type="submit"
                className="nav-link"
                style={{
                  width: '100%',
                  border: 'none',
                  background: 'none',
                  fontFamily: 'inherit',
                  textAlign: 'left',
                }}
              >
                <span className="nav-icon">↩</span>
                Sign out
              </button>
            </form>
          </div>
        </aside>

        {/* ── Main area ── */}
        <div style={{ flex: 1, marginLeft: 232, display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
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
          <main style={{ flex: 1, padding: '32px 36px', maxWidth: 1280 }}>
            <ToastProvider>{children}</ToastProvider>
          </main>
        </div>
      </body>
    </html>
  );
}
