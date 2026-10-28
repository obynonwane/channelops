import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

export const metadata = { title: 'Admin — ChannelOps' };

async function isAuthenticated() {
  const store = await cookies();
  const session = store.get('admin_session')?.value;
  const adminPassword = process.env['ADMIN_PASSWORD'];
  return !!adminPassword && session === adminPassword;
}

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Allow /admin/login without auth
  const headerList = await headers();
  const pathname = headerList.get('x-pathname') ?? '';
  const isLoginPage = pathname.startsWith('/admin/login');

  if (!isLoginPage) {
    const authed = await isAuthenticated();
    if (!authed) redirect('/admin/login');
  }

  return (
    <div style={{ minHeight: '100vh', background: '#F7F6F3', fontFamily: 'system-ui, sans-serif' }}>
      {!isLoginPage && (
        <nav style={{ background: '#0F0E0C', color: '#fff', padding: '0 1.5rem', display: 'flex', alignItems: 'center', gap: '2rem', height: 52 }}>
          <span style={{ fontWeight: 700, fontSize: 15, color: '#C84000' }}>ChannelOps Admin</span>
          <a href="/admin/orgs" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Orgs</a>
          <a href="/admin/plan-configs" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Plan configs</a>
          <a href="/admin/users" style={{ color: '#ccc', fontSize: 14, textDecoration: 'none' }}>Users</a>
        </nav>
      )}
      <main style={{ padding: isLoginPage ? 0 : '2rem' }}>
        {children}
      </main>
    </div>
  );
}
