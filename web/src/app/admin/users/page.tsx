'use client';

import { useState, useEffect } from 'react';

type User = {
  id: string;
  email: string;
  name: string;
  orgId: string;
  orgRole: string | null;
  createdAt: string;
};

const ADMIN_API = process.env['NEXT_PUBLIC_API_URL'] ?? '';
const ADMIN_KEY = process.env['NEXT_PUBLIC_ADMIN_API_KEY'] ?? '';

async function adminFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${ADMIN_API}${path}`, {
    headers: { Authorization: `Bearer ${ADMIN_KEY}` },
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

export default function AdminUsersPage() {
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
      <h2 style={{ margin: '0 0 1rem', fontSize: 18, fontWeight: 700 }}>Users</h2>
      <form onSubmit={e => { e.preventDefault(); void search(query || undefined); }} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem' }}>
        <input
          type="email"
          placeholder="Search by email…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          style={{ padding: '0.5rem 0.75rem', border: '1px solid #ccc', borderRadius: 6, fontSize: 13, width: 280 }}
        />
        <button type="submit" style={{ padding: '0.5rem 1rem', background: '#C84000', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
          Search
        </button>
        {query && <button type="button" onClick={() => { setQuery(''); void search(); }} style={{ padding: '0.5rem 0.75rem', background: '#eee', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>Clear</button>}
      </form>
      {error && <p style={{ color: '#C84000' }}>{error}</p>}
      {loading ? <p>Loading…</p> : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #E5E3DF', textAlign: 'left' }}>
              <th style={{ padding: '0.5rem 0.75rem' }}>Email</th>
              <th style={{ padding: '0.5rem 0.75rem' }}>Name</th>
              <th style={{ padding: '0.5rem 0.75rem' }}>Org role</th>
              <th style={{ padding: '0.5rem 0.75rem' }}>Joined</th>
            </tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} style={{ borderBottom: '1px solid #E5E3DF' }}>
                <td style={{ padding: '0.5rem 0.75rem' }}>{u.email}</td>
                <td style={{ padding: '0.5rem 0.75rem' }}>{u.name}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#C84000' }}>{u.orgRole ?? '—'}</td>
                <td style={{ padding: '0.5rem 0.75rem', color: '#666' }}>{new Date(u.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
            {!users.length && <tr><td colSpan={4} style={{ padding: '1rem', color: '#888', textAlign: 'center' }}>No users found</td></tr>}
          </tbody>
        </table>
      )}
    </div>
  );
}
