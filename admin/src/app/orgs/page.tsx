'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { EmptyState, Note, PageHead } from '@/components/ui';
import { DetailPanel } from './detail-panel';
import { OrgList } from './org-list';
import type { Org, OrgDetail } from './types';

function useSuperAdmin() {
  const [superAdmin, setSuperAdmin] = useState(false);
  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
  }, []);
  return superAdmin;
}

export default function OrgsPage() {
  const [selected, setSelected] = useState<OrgDetail | null>(null);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const orgList = usePagedFetch<Org>(`/admin/orgs${applied ? `?search=${encodeURIComponent(applied)}` : ''}`, 'orgs');
  const { rows: orgs, setRows: setOrgs, loading, error } = orgList;
  const superAdmin = useSuperAdmin();
  const [openError, setOpenError] = useState('');

  useEffect(() => {
    const wait = setTimeout(() => setApplied(search.trim()), 300);
    return () => clearTimeout(wait);
  }, [search]);

  const open = useCallback(async (id: string) => {
    setOpenError('');
    try {
      const d = await adminFetch<{ org: Org; memberCount: number }>(`/admin/orgs/${id}`);
      setSelected({ ...d.org, memberCount: d.memberCount });
    } catch (e) {
      setOpenError(String(e));
    }
  }, []);

  const patch =
    (id: string) =>
    (part: Partial<OrgDetail>, list: Partial<Org> = part) => {
      setSelected((prev) => (prev && prev.id === id ? { ...prev, ...part } : prev));
      setOrgs((prev) => prev.map((o) => (o.id === id ? { ...o, ...list } : o)));
    };

  if (loading && !orgList.loadedOnce) {
    return (
      <div className="ui-page">
        <PageHead title="Organisations" />
        <EmptyState title="Loading organisations…" />
      </div>
    );
  }

  return (
    <div className="ui-page" style={{ maxWidth: 1400 }}>
      <PageHead title={`Organisations (${orgList.total ?? orgs.length})`}>
        Every customer organisation. Open one to manage its plan, trial, flags and access.
      </PageHead>
      <Note message={error || openError ? { ok: false, text: error || openError } : null} />
      <div className={`ui-split${selected ? '' : ' ui-split-one'}`}>
        <OrgList
          orgs={orgs}
          list={orgList}
          search={search}
          onSearch={setSearch}
          applied={applied}
          selectedId={selected?.id ?? null}
          onOpen={(id) => void open(id)}
        />
        {selected && (
          <DetailPanel
            key={selected.id}
            org={selected}
            superAdmin={superAdmin}
            patch={patch(selected.id)}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
    </div>
  );
}
