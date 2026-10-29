import type { ReactNode } from 'react';
import { AuthGuard } from '../../components/AuthGuard';
import { AppShell } from '../../components/AppShell';
import { GlobalSearch } from '../../components/GlobalSearch';
import { AskBar } from '../../components/AskBar';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <AppShell>
        {children}
      </AppShell>
      <AskBar />
      <GlobalSearch />
    </AuthGuard>
  );
}
