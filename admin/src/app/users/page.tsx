'use client';

import { useState, useEffect } from 'react';
import { adminFetch } from '@/lib/admin-fetch';

type User = {
  id: string;
  email: string;
  name: string;
  orgId: string;
  orgRole: string | null;
  createdAt: string;
};

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const search = async (email?: string) => {
    setLoading(true);
    setError('');
    try {
      const path = email ? `/admin/users?email=${encodeURIComponent(email)}` : '/admin/users';
      const d = await adminFetch<{ users: User[] }>(path);
      setUsers(d.users);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void search(); }, []);

  return (
    <div>
      <h2 style={{ margin: '0 0 1rem', fontSize: 18, fontWeight: 700, color: '#0F0E0C' }}>Users</h2>

      <form
        onSubmit={e => { e.preventDefault(); void search(query || undefined); }}
        style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem' }}
      >
        <input
          type="email"
          placeholder="Search by email address…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          style={{ padding: '0.55rem 0.75rem', border: '1px solid #D1CEC9', borderRadius: 6, fontSize: 13, width: 300 }}
        />
        <button
          type="submit"
          style={{ padding: '0.55rem 1.1rem', background: '#C84000', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
        >
          Search
        </button>
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(''); void search(); }}
            style={{ padding: '0.55rem 0.85rem', background: '#eee', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13, color: '#555' }}
          >
            Clear
          </button>
        )}
      </form>

      {error && <p style={{ color: '#C84000', fontSize: 13, marginBottom: '1rem' }}>{error}</p>}

      {loading ? (
        <p style={{ color: '#666', fontSize: 14 }}>Searching…</p>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#F9F8F6', borderBottom: '1px solid #E5E3DF', textAlign: 'left' }}>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Email</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Name</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Role</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Joined</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} style={{ borderBottom: '1px solid #E5E3DF' }}>
                  <td style={{ padding: '0.65rem 1rem', fontFamily: 'monospace', fontSize: 12 }}>{u.email}</td>
                  <td style={{ padding: '0.65rem 1rem' }}>{u.name || <span style={{ color: '#aaa' }}>—</span>}</td>
                  <td style={{ padding: '0.65rem 1rem' }}>
                    {u.orgRole
                      ? <span style={{ color: '#C84000', fontWeight: 600 }}>{u.orgRole}</span>
                      : <span style={{ color: '#aaa' }}>—</span>}
                  </td>
                  <td style={{ padding: '0.65rem 1rem', color: '#666' }}>
                    {new Date(u.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))}
              {!users.length && (
                <tr>
                  <td colSpan={4} style={{ padding: '2rem', textAlign: 'center', color: '#888', fontSize: 13 }}>
                    {query ? 'No users found matching that email' : 'No users yet'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
