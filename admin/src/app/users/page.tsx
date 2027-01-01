'use client';

import { useState } from 'react';
import { ShowMore } from '@/components/ShowMore';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { Btn, Card, EmptyState, FormField, Note, PageHead, Pill, Table, TextBox } from '@/components/ui';

type User = {
  id: string;
  email: string;
  name: string;
  orgId: string;
  orgName?: string;
  orgRole: string | null;
  createdAt: string;
};

const ROLE_LABELS: Record<string, string> = {
  org_owner: 'Owner',
  org_admin: 'Admin',
};

function RolePill({ role }: { role: string | null }) {
  if (!role) return <span className="ui-sub">Member</span>;
  return <Pill tone={role === 'org_owner' ? 'warn' : 'idle'}>{ROLE_LABELS[role] ?? role}</Pill>;
}

function UserRow({ user: u }: { user: User }) {
  return (
    <tr className="ui-tr">
      <td>
        <div style={{ fontWeight: 600 }}>{u.name || '—'}</div>
        <div className="ui-mono">{u.email}</div>
      </td>
      <td>
        {u.orgName ?? (
          <span className="ui-mono" title={u.orgId}>
            {u.orgId}
          </span>
        )}
      </td>
      <td>
        <RolePill role={u.orgRole} />
      </td>
      <td className="ui-num">{new Date(u.createdAt).toLocaleDateString()}</td>
    </tr>
  );
}

function SearchBar(p: {
  email: string;
  name: string;
  setEmail: (v: string) => void;
  setName: (v: string) => void;
  hasSearch: boolean;
  onSearch: () => void;
  onClear: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        p.onSearch();
      }}
      style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', padding: '16px 24px' }}
    >
      <FormField label="Email" width={260}>
        <TextBox placeholder="Filter by email…" value={p.email} onChange={(e) => p.setEmail(e.target.value)} />
      </FormField>
      <FormField label="Name" width={220}>
        <TextBox placeholder="Filter by name…" value={p.name} onChange={(e) => p.setName(e.target.value)} />
      </FormField>
      <Btn type="submit">Search</Btn>
      {p.hasSearch && (
        <Btn variant="secondary" onClick={p.onClear}>
          Clear
        </Btn>
      )}
    </form>
  );
}

function useUserSearch() {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [applied, setApplied] = useState({ email: '', name: '' });
  const params = new URLSearchParams();
  if (applied.email) params.set('email', applied.email);
  if (applied.name) params.set('name', applied.name);
  const query = params.toString();
  const list = usePagedFetch<User>(`/admin/users${query ? `?${query}` : ''}`, 'users');
  return {
    list,
    email,
    name,
    setEmail,
    setName,
    hasSearch: !!applied.email || !!applied.name,
    search: () => setApplied({ email: email.trim(), name: name.trim() }),
    clear: () => {
      setEmail('');
      setName('');
      setApplied({ email: '', name: '' });
    },
  };
}

function Results({ users, loading, hasSearch }: { users: User[]; loading: boolean; hasSearch: boolean }) {
  if (loading) return <EmptyState title="Searching…" />;
  if (users.length === 0) {
    return (
      <EmptyState title={hasSearch ? 'No users match your search' : 'No users yet'}>
        {hasSearch ? 'Try a different email or name.' : 'Users appear here once organisations are created.'}
      </EmptyState>
    );
  }
  return (
    <Table headers={['User', 'Organisation', 'Role', 'Joined']}>
      {users.map((u) => (
        <UserRow key={u.id} user={u} />
      ))}
    </Table>
  );
}

export default function UsersPage() {
  const s = useUserSearch();
  const { list } = s;
  return (
    <div className="ui-page">
      <PageHead title="Users">Search and inspect platform users across all organisations.</PageHead>
      {list.error && <Note message={{ ok: false, text: list.error }} />}
      <Card>
        <SearchBar
          email={s.email}
          name={s.name}
          setEmail={s.setEmail}
          setName={s.setName}
          hasSearch={s.hasSearch}
          onSearch={s.search}
          onClear={s.clear}
        />
        <Results users={list.rows} loading={list.loading} hasSearch={s.hasSearch} />
      </Card>
      <ShowMore
        shown={list.rows.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        onMore={() => void list.loadMore()}
      />
    </div>
  );
}
