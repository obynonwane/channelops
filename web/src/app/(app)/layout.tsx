import type { ReactNode } from 'react';
import { AuthGuard } from '../../components/AuthGuard';
import { SidebarNav } from '../../components/SidebarNav';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <div className="flex h-screen overflow-hidden" style={{ background: 'var(--color-bg)' }}>
        <SidebarNav />
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </AuthGuard>
  );
}
