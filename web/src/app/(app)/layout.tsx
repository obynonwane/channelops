import type { ReactNode } from 'react';
import { AuthGuard } from '../../components/AuthGuard';
import { SidebarNav } from '../../components/SidebarNav';
import { GlobalSearch } from '../../components/GlobalSearch';
import { AskBar } from '../../components/AskBar';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <div className="flex h-screen overflow-hidden" style={{ background: 'var(--color-bg)' }}>
        <SidebarNav />
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
        <AskBar />
        <GlobalSearch />
      </div>
    </AuthGuard>
  );
}
