'use client';

import { EmptyState, Pill, Section } from '@/components/ui';
import { ShowMore } from '@/components/ShowMore';
import { usePagedFetch } from '@/lib/use-paged-fetch';

type Member = { id: string; email: string; name: string; orgRole: string | null; createdAt: string };

export function OrgMembersTab({ orgId, memberCount }: { orgId: string; memberCount: number }) {
  const members = usePagedFetch<Member>(`/admin/orgs/${orgId}/members`, 'members');
  return (
    <Section title={`Members (${memberCount})`}>
      {members.rows.length === 0 && members.error ? (
        <p className="ui-note ui-err">{members.error}</p>
      ) : members.rows.length === 0 ? (
        <EmptyState title={members.loading ? 'Loading…' : 'No members'} />
      ) : (
        <div className="ui-stack">
          {members.rows.map((m) => (
            <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 13.5 }}>{m.email}</div>
                <div className="ui-sub">Joined {new Date(m.createdAt).toLocaleDateString()}</div>
              </div>
              {m.orgRole && <Pill tone="idle">{m.orgRole}</Pill>}
            </div>
          ))}
        </div>
      )}
      {members.rows.length > 0 && members.error && <p className="ui-note ui-err">{members.error}</p>}
      <ShowMore
        shown={members.rows.length}
        total={members.total}
        hasMore={members.hasMore}
        loading={members.loadingMore}
        onMore={() => void members.loadMore()}
      />
    </Section>
  );
}
