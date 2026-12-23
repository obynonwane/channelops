'use client';

import { ShowMore } from '@/components/ShowMore';
import { usePagedFetch } from '@/lib/use-paged-fetch';

type Member = { id: string; email: string; name: string; orgRole: string | null; createdAt: string };

export function OrgMembersTab({ orgId, memberCount }: { orgId: string; memberCount: number }) {
  const members = usePagedFetch<Member>(`/admin/orgs/${orgId}/members`, 'members');
  return (
    <div>
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: '#555',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          marginBottom: '0.5rem',
        }}
      >
        Members ({memberCount})
      </div>
      {members.rows.length === 0 ? (
        <p style={{ fontSize: 12, color: '#aaa', margin: 0 }}>
          {members.loading ? 'Loading…' : members.error || 'No members'}
        </p>
      ) : (
        members.rows.map((m) => (
          <div
            key={m.id}
            style={{
              fontSize: 12,
              color: '#555',
              marginBottom: 6,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div>{m.email}</div>
              <div style={{ color: '#aaa', fontSize: 11 }}>Joined {new Date(m.createdAt).toLocaleDateString()}</div>
            </div>
            {m.orgRole && <span style={{ color: '#C84000', fontWeight: 600, fontSize: 11 }}>{m.orgRole}</span>}
          </div>
        ))
      )}
      {members.rows.length > 0 && members.error && (
        <p style={{ fontSize: 12, color: '#C84000', margin: '0.5rem 0 0' }}>{members.error}</p>
      )}
      <ShowMore
        shown={members.rows.length}
        total={members.total}
        hasMore={members.hasMore}
        loading={members.loadingMore}
        onMore={() => void members.loadMore()}
      />
    </div>
  );
}
