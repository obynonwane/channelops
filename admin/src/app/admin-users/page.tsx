'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';

type AdminUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  lastLoginAt: string | null;
  createdAt: string;
  deactivatedAt: string | null;
  invitePending: boolean;
};

const ROLE_CONFIG: Record<string, { label: string; bg: string }> = {
  super_admin: { label: 'Super Admin', bg: '#C84000' },
  support: { label: 'Support', bg: '#3b82f6' },
  growth: { label: 'Growth', bg: '#10b981' },
};

function RoleBadge({ role }: { role: string }) {
  const cfg = ROLE_CONFIG[role] ?? { label: role, bg: '#9ca3af' };
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: '0.05em',
        padding: '2px 8px',
        borderRadius: 20,
        background: cfg.bg,
        color: '#fff',
        display: 'inline-block',
      }}
    >
      {cfg.label}
    </span>
  );
}

export default function AdminUsersPage() {
  const [superAdmin, setSuperAdmin] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add form state
  const [addEmail, setAddEmail] = useState('');
  const [addName, setAddName] = useState('');
  const [addRole, setAddRole] = useState('support');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [addSuccess, setAddSuccess] = useState('');

  // Per-row editing
  const [editingRole, setEditingRole] = useState<Record<string, string>>({});
  const [savingRole, setSavingRole] = useState<string | null>(null);
  const [deactivating, setDeactivating] = useState<string | null>(null);
  const [resending, setResending] = useState<string | null>(null);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const d = await adminFetch<{ users: AdminUser[] }>('/admin/admin-users');
      setUsers(d.users);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addEmail.trim() || !addName.trim()) {
      setAddError('Name and email are required.');
      return;
    }
    setAdding(true);
    setAddError('');
    setAddSuccess('');
    try {
      await adminFetch<{ adminUser: AdminUser }>('/admin/admin-users', {
        method: 'POST',
        body: JSON.stringify({ email: addEmail.trim(), name: addName.trim(), role: addRole }),
      });
      setAddEmail('');
      setAddName('');
      setAddRole('support');
      setAddSuccess(`Invite sent to ${addEmail.trim()}. They will receive an email to set up their account.`);
      await load();
    } catch (e) {
      setAddError(String(e));
    } finally {
      setAdding(false);
    }
  };

  const handleSaveRole = async (user: AdminUser) => {
    const newRole = editingRole[user.id];
    if (!newRole || newRole === user.role) return;
    setSavingRole(user.id);
    try {
      await adminFetch<{ user: AdminUser }>(`/admin/admin-users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role: newRole } : u)));
      setEditingRole((prev) => {
        const next = { ...prev };
        delete next[user.id];
        return next;
      });
    } catch (e) {
      alert(String(e));
    } finally {
      setSavingRole(null);
    }
  };

  const handleResendInvite = async (user: AdminUser) => {
    setResending(user.id);
    try {
      await adminFetch<{ ok: boolean }>(`/admin/admin-users/${user.id}/resend-invite`, { method: 'POST' });
      alert(`Invite resent to ${user.email}.`);
    } catch (e) {
      alert(String(e));
    } finally {
      setResending(null);
    }
  };

  const handleDeactivate = async (user: AdminUser) => {
    if (!confirm(`Deactivate ${user.name} (${user.email})? They will lose admin access immediately.`)) return;
    setDeactivating(user.id);
    try {
      await adminFetch<{ user: AdminUser }>(`/admin/admin-users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ deactivate: true }),
      });
      await load();
    } catch (e) {
      alert(String(e));
    } finally {
      setDeactivating(null);
    }
  };

  if (!superAdmin && !loading) {
    return (
      <div style={{ maxWidth: 520, marginTop: '2rem' }}>
        <div
          style={{
            background: '#FFF8F5',
            border: '1px solid #FECACA',
            borderRadius: 8,
            padding: '1.25rem 1.5rem',
            fontSize: 14,
            color: '#92400E',
          }}
        >
          <strong>Super Admin access required.</strong>
          <p style={{ margin: '0.5rem 0 0', color: '#666' }}>Only Super Admins can view and manage the admin team.</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Admin team</h1>
        <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
          Manage admin panel accounts. Each person gets their own named login.
        </p>
      </div>

      {/* Add form */}
      <div
        style={{
          background: '#fff',
          border: '1px solid #E5E3DF',
          borderRadius: 8,
          padding: '1.25rem 1.5rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 700, color: '#0F0E0C', marginBottom: '0.25rem' }}>
          Invite team member
        </div>
        <div style={{ fontSize: 12, color: '#888', marginBottom: '1rem' }}>
          An email will be sent with a link to set up their account and choose their own password.
        </div>
        <form
          onSubmit={(e) => void handleAdd(e)}
          style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}
        >
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}>
              Full name
            </label>
            <input
              type="text"
              required
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              placeholder="Jane Smith"
              style={{
                width: '100%',
                padding: '0.45rem 0.6rem',
                border: '1px solid #D1CEC9',
                borderRadius: 6,
                fontSize: 13,
                boxSizing: 'border-box',
              }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}>
              Email
            </label>
            <input
              type="email"
              required
              value={addEmail}
              onChange={(e) => setAddEmail(e.target.value)}
              placeholder="admin@example.com"
              style={{
                width: '100%',
                padding: '0.45rem 0.6rem',
                border: '1px solid #D1CEC9',
                borderRadius: 6,
                fontSize: 13,
                boxSizing: 'border-box',
              }}
            />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#555', marginBottom: 4 }}>
              Role
            </label>
            <select
              value={addRole}
              onChange={(e) => setAddRole(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.6rem',
                border: '1px solid #D1CEC9',
                borderRadius: 6,
                fontSize: 13,
              }}
            >
              <option value="support">Support — can view and act on orgs</option>
              <option value="growth">Growth — growth views only</option>
              <option value="super_admin">Super Admin — full access, can manage team</option>
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button
              type="submit"
              disabled={adding}
              style={{
                padding: '0.5rem 1.5rem',
                background: '#C84000',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                fontWeight: 700,
                fontSize: 13,
                cursor: adding ? 'not-allowed' : 'pointer',
                opacity: adding ? 0.7 : 1,
              }}
            >
              {adding ? 'Sending invite…' : 'Send invite'}
            </button>
            {addSuccess && <span style={{ fontSize: 13, color: '#059669' }}>✓ {addSuccess}</span>}
            {addError && <span style={{ fontSize: 13, color: '#DC2626' }}>✗ {addError}</span>}
          </div>
        </form>
      </div>

      {/* Users table */}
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
          Loading team…
        </div>
      ) : error ? (
        <p style={{ color: '#C84000', fontSize: 14 }}>{error}</p>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#F9F8F6', borderBottom: '1px solid #E5E3DF', textAlign: 'left' }}>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Name / Email</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Role</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Last login</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Joined</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Status</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const isDeactivated = !!user.deactivatedAt;
                const rowBg = isDeactivated ? '#FAFAFA' : undefined;
                const pendingRole = editingRole[user.id];
                const isDirty = pendingRole !== undefined && pendingRole !== user.role;
                return (
                  <tr
                    key={user.id}
                    style={{ borderBottom: '1px solid #E5E3DF', background: rowBg, opacity: isDeactivated ? 0.65 : 1 }}
                  >
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ fontWeight: 600, color: '#0F0E0C' }}>{user.name}</div>
                      <div style={{ fontSize: 11, color: '#888' }}>{user.email}</div>
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        {superAdmin && !isDeactivated ? (
                          <select
                            value={pendingRole ?? user.role}
                            onChange={(e) => setEditingRole((prev) => ({ ...prev, [user.id]: e.target.value }))}
                            style={{
                              padding: '0.3rem 0.5rem',
                              border: '1px solid #D1CEC9',
                              borderRadius: 5,
                              fontSize: 12,
                            }}
                          >
                            <option value="support">Support</option>
                            <option value="growth">Growth</option>
                            <option value="super_admin">Super Admin</option>
                          </select>
                        ) : (
                          <RoleBadge role={user.role} />
                        )}
                        {isDirty && (
                          <button
                            onClick={() => void handleSaveRole(user)}
                            disabled={savingRole === user.id}
                            style={{
                              padding: '0.25rem 0.6rem',
                              background: '#C84000',
                              color: '#fff',
                              border: 'none',
                              borderRadius: 5,
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            {savingRole === user.id ? '…' : 'Save'}
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#666', fontSize: 12 }}>
                      {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#666', fontSize: 12 }}>
                      {new Date(user.createdAt).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', fontSize: 12 }}>
                      {isDeactivated ? (
                        <span style={{ color: '#9ca3af', fontWeight: 600 }}>Deactivated</span>
                      ) : user.invitePending ? (
                        <span style={{ color: '#D97706', fontWeight: 600 }}>Invite sent</span>
                      ) : (
                        <span style={{ color: '#059669', fontWeight: 600 }}>Active</span>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {superAdmin && !isDeactivated && user.invitePending && (
                          <button
                            onClick={() => void handleResendInvite(user)}
                            disabled={resending === user.id}
                            style={{
                              padding: '0.3rem 0.75rem',
                              background: '#fff',
                              color: '#D97706',
                              border: '1px solid #FDE68A',
                              borderRadius: 5,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: resending === user.id ? 'not-allowed' : 'pointer',
                              opacity: resending === user.id ? 0.7 : 1,
                            }}
                          >
                            {resending === user.id ? '…' : 'Resend invite'}
                          </button>
                        )}
                        {superAdmin && !isDeactivated && (
                          <button
                            onClick={() => void handleDeactivate(user)}
                            disabled={deactivating === user.id}
                            style={{
                              padding: '0.3rem 0.75rem',
                              background: '#fff',
                              color: '#DC2626',
                              border: '1px solid #FECACA',
                              borderRadius: 5,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {deactivating === user.id ? '…' : 'Deactivate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: '#aaa', fontSize: 13 }}>
                    No admin users yet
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
