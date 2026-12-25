'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { auth } from '../../../lib/api';
import { canManageSpace } from '../../../lib/space-permissions';
import { useSpace } from '../../../contexts/SpaceContext';
import { SettingsNav } from '../../../components/SettingsNav';
import { PageContainer } from '../../../components/PageContainer';

const SPACE_ADMIN_PAGES = ['/settings/webhooks', '/settings/endpoint-monitors'];

type Access = 'organisation' | 'space' | 'none';

function Spinner() {
  return (
    <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
      <div
        style={{
          width: 28,
          height: 28,
          border: '2px solid var(--color-border)',
          borderTopColor: 'var(--color-accent)',
          borderRadius: '50%',
          animation: 'spin 0.7s linear infinite',
        }}
      />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { activeSpace, spacesLoaded } = useSpace();
  const [orgRole, setOrgRole] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole ?? null))
      .catch(() => setOrgRole(null));
  }, []);

  const isOrgAdmin = orgRole === 'org_admin' || orgRole === 'org_owner';
  const spacePage = SPACE_ADMIN_PAGES.some((p) => pathname.startsWith(p));
  const decided = orgRole !== undefined && (isOrgAdmin || !spacePage || spacesLoaded);
  const spaceAdmin = spacePage && activeSpace !== null && canManageSpace(orgRole ?? null, activeSpace.myRole);
  const access: Access = isOrgAdmin ? 'organisation' : spaceAdmin ? 'space' : 'none';

  useEffect(() => {
    if (decided && access === 'none') router.replace('/spaces');
  }, [decided, access, router]);

  if (!decided) return <Spinner />;
  if (access === 'none') return null;

  if (access === 'space' && activeSpace) {
    return (
      <div className="h-full overflow-y-auto" style={{ background: 'var(--color-bg)' }}>
        <PageContainer>
          <Link
            href={`/spaces/${activeSpace.id}/settings`}
            style={{ fontSize: 13, color: 'var(--color-text-secondary)', display: 'inline-block', marginBottom: 12 }}
          >
            ← {activeSpace.name} space settings
          </Link>
          {children}
        </PageContainer>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row h-full" style={{ background: 'var(--color-bg)' }}>
      <SettingsNav />
      <div className="flex-1 min-w-0 overflow-y-auto">
        <PageContainer>{children}</PageContainer>
      </div>
    </div>
  );
}
