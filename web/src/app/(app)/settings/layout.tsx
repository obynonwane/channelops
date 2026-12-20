'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { auth } from '../../../lib/api';
import { SettingsNav } from '../../../components/SettingsNav';
import { PageContainer } from '../../../components/PageContainer';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    auth
      .me()
      .then((r) => {
        const isAdmin = r.orgRole === 'org_admin' || r.orgRole === 'org_owner';
        setAllowed(isAdmin);
        if (!isAdmin) router.replace('/spaces');
      })
      .catch(() => {
        setAllowed(false);
        router.replace('/spaces');
      });
  }, [router]);

  if (allowed === null)
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            width: 28,
            height: 28,
            border: '2px solid #e5e5e0',
            borderTopColor: '#C84000',
            borderRadius: '50%',
            animation: 'spin 0.7s linear infinite',
          }}
        />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  if (!allowed) return null;

  return (
    <div className="flex flex-col md:flex-row h-full" style={{ background: 'var(--color-bg)' }}>
      <SettingsNav />
      <div className="flex-1 min-w-0 overflow-y-auto p-4 md:px-10 md:py-8">
        <PageContainer>{children}</PageContainer>
      </div>
    </div>
  );
}
