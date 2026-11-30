'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch } from '@/lib/admin-fetch';

type User = {
  id: string;
  email: string;
  name: string;
  orgId: string;
  orgName?: string;
  orgRole: string | null;
  createdAt: string;
};

const PAGE_SIZE = 50;

const ROLE_LABELS: Record<string, string> = {
  org_owner: 'Owner',
  org_admin: 'Admin',
};

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [emailQuery, setEmailQuery] = useState('');
  const [nameQuery, setNameQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);

  const search = useCallback(async (email: string, name: string, pageIdx: number) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (email) params.set('email', email);
      if (name) params.set('name', name);
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(pageIdx * PAGE_SIZE));
      const d = await adminFetch<{ users: User[]; total?: number }>(`/admin/users?${params.toString()}`);
      setUsers(d.users);
      setTotal(d.total ?? d.users.length);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void search('', '', 0);
  }, [search]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(0);
    void search(emailQuery, nameQuery, 0);
  };

  const handleClear = () => {
    setEmailQuery('');
    setNameQuery('');
    setPage(0);
    void search('', '', 0);
  };

  const handlePage = (dir: 1 | -1) => {
    const next = page + dir;
    setPage(next);
    void search(emailQuery, nameQuery, next);
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const hasSearch = !!emailQuery || !!nameQuery;

  return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>

      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Users</h1>
        <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
          Search and inspect platform users across all organisations.
        </p>
      </div>

      {/* Search */}
      <form
        onSubmit={handleSearch}
        style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}
      >
        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}>
            Email
          </label>
          <input
            type="text"
            placeholder="Filter by email…"
            value={emailQuery}
            onChange={(e) => setEmailQuery(e.target.value)}
            style={{
              padding: '0.5rem 0.75rem',
              border: '1px solid #D1CEC9',
              borderRadius: 6,
              fontSize: 13,
              width: 240,
            }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}>
            Name
          </label>
          <input
            type="text"
            placeholder="Filter by name…"
            value={nameQuery}
            onChange={(e) => setNameQuery(e.target.value)}
            style={{
              padding: '0.5rem 0.75rem',
              border: '1px solid #D1CEC9',
              borderRadius: 6,
              fontSize: 13,
              width: 200,
            }}
          />
        </div>
        <button
          type="submit"
          style={{
            padding: '0.5rem 1.1rem',
            background: '#C84000',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          Search
        </button>
        {hasSearch && (
          <button
            type="button"
            onClick={handleClear}
            style={{
              padding: '0.5rem 0.85rem',
              background: '#fff',
              border: '1px solid #D1CEC9',
              borderRadius: 6,
              cursor: 'pointer',
              fontSize: 13,
              color: '#555',
            }}
          >
            Clear
          </button>
        )}
      </form>

      {error && <p style={{ color: '#C84000', fontSize: 13, marginBottom: '1rem' }}>{error}</p>}

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#888', fontSize: 13 }}>
          <div
            style={{
              width: 18,
              height: 18,
              border: '3px solid #E5E3DF',
              borderTopColor: '#C84000',
              borderRadius: '50%',
              animation: '_spin 0.8s linear infinite',
              flexShrink: 0,
            }}
          />
          Searching…
        </div>
      ) : (
        <>
          <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#F7F6F3', borderBottom: '1px solid #E5E3DF', textAlign: 'left' }}>
                  <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>User</th>
                  <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Organisation</th>
                  <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Role</th>
                  <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Joined</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u, i) => (
                  <tr
                    key={u.id}
                    style={{ borderBottom: '1px solid #E5E3DF', background: i % 2 === 1 ? '#FAFAF8' : '#fff' }}
                  >
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ fontWeight: 600, color: '#0F0E0C' }}>
                        {u.name || <span style={{ color: '#aaa', fontWeight: 400 }}>—</span>}
                      </div>
                      <div style={{ fontSize: 11, color: '#888', fontFamily: 'monospace', marginTop: 1 }}>
                        {u.email}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#555', fontSize: 12 }}>
                      {u.orgName ?? (
                        <span style={{ color: '#aaa', fontFamily: 'monospace', fontSize: 10 }}>
                          {u.orgId.slice(0, 8)}…
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      {u.orgRole ? (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 20,
                            background: u.orgRole === 'org_owner' ? '#C84000' : '#374151',
                            color: '#fff',
                            display: 'inline-block',
                          }}
                        >
                          {ROLE_LABELS[u.orgRole] ?? u.orgRole}
                        </span>
                      ) : (
                        <span style={{ color: '#aaa', fontSize: 12 }}>Member</span>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#888', fontSize: 12 }}>
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
                {!users.length && (
                  <tr>
                    <td colSpan={4} style={{ padding: '3rem', textAlign: 'center' }}>
                      <div style={{ fontSize: 28, marginBottom: 8 }}>👤</div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#555', marginBottom: 4 }}>
                        {hasSearch ? 'No users match your search' : 'No users yet'}
                      </div>
                      <div style={{ fontSize: 12, color: '#aaa' }}>
                        {hasSearch ? 'Try a different email or name.' : 'Users will appear here once orgs are created.'}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem' }}>
              <span style={{ fontSize: 12, color: '#6B7280' }}>
                Page {page + 1} of {totalPages} · {total} total users
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  onClick={() => handlePage(-1)}
                  disabled={page === 0}
                  style={{
                    padding: '0.4rem 0.9rem',
                    background: '#fff',
                    border: '1px solid #D1CEC9',
                    borderRadius: 6,
                    fontSize: 13,
                    cursor: page === 0 ? 'not-allowed' : 'pointer',
                    opacity: page === 0 ? 0.5 : 1,
                    color: '#555',
                  }}
                >
                  ← Prev
                </button>
                <button
                  onClick={() => handlePage(1)}
                  disabled={page >= totalPages - 1}
                  style={{
                    padding: '0.4rem 0.9rem',
                    background: '#C84000',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 6,
                    fontSize: 13,
                    cursor: page >= totalPages - 1 ? 'not-allowed' : 'pointer',
                    opacity: page >= totalPages - 1 ? 0.5 : 1,
                  }}
                >
                  Next →
                </button>
              </div>
            </div>
          )}
          {users.length > 0 && total <= PAGE_SIZE && (
            <p style={{ fontSize: 12, color: '#aaa', marginTop: '0.75rem' }}>
              Showing {users.length} user{users.length !== 1 ? 's' : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}
