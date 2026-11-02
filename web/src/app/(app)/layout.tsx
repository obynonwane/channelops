import type { ReactNode } from 'react';
import { AuthGuard } from '../../components/AuthGuard';
import { AppShell } from '../../components/AppShell';
import { GlobalSearch } from '../../components/GlobalSearch';
import { AskBar } from '../../components/AskBar';
import { SpaceProvider } from '../../contexts/SpaceContext';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <SpaceProvider>
        <AppShell>
          {children}
        </AppShell>
        <AskBar />
        <GlobalSearch />
      </SpaceProvider>
    </AuthGuard>
  );
}
