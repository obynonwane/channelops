'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';

type AdminSession = {
  id: string;
  email: string;
  role: string;
  issuedAt: string;
  expiresAt: string;
  lastSeenAt: string | null;
  userAgent: string | null;
  revokedAt: string | null;
};

export default function SessionsPage() {
  const [superAdmin, setSuperAdmin] = useState(false);
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const d = await adminFetch<{ sessions: AdminSession[] }>('/admin/sessions');
      setSessions(d.sessions);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRevoke = async (session: AdminSession) => {
    if (!confirm(`Revoke session for ${session.email}? They will be signed out immediately.`)) return;
    setRevoking(session.id);
    try {
      await adminFetch<{ ok: boolean }>(`/admin/sessions/${session.id}/revoke`, { method: 'POST' });
      await load();
    } catch (e) {
      alert(String(e));
    } finally {
      setRevoking(null);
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
          <p style={{ margin: '0.5rem 0 0', color: '#666' }}>Only Super Admins can view and revoke admin sessions.</p>
        </div>
      </div>
    );
  }

  const active = sessions.filter((s) => !s.revokedAt && new Date(s.expiresAt) > new Date());
  const inactive = sessions.filter((s) => s.revokedAt || new Date(s.expiresAt) <= new Date());

  return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Admin sessions</h1>
        <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>
          Active and recent sessions for all admin panel accounts. Revoke any session to sign out that user immediately.
        </p>
      </div>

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
          Loading sessions…
        </div>
      ) : error ? (
        <p style={{ color: '#C84000', fontSize: 14 }}>{error}</p>
      ) : (
        <>
          {/* Active sessions */}
          <div style={{ marginBottom: '2rem' }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: '#0F0E0C', margin: '0 0 0.75rem' }}>
              Active ({active.length})
            </h2>
            {active.length === 0 ? (
              <p style={{ color: '#9CA3AF', fontSize: 13 }}>No active sessions.</p>
            ) : (
              <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#F9F8F6', borderBottom: '1px solid #E5E3DF', textAlign: 'left' }}>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>User</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Role</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Issued</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Last seen</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Expires</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Browser</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.map((s, i) => (
                      <tr key={s.id} style={{ borderBottom: i < active.length - 1 ? '1px solid #E5E3DF' : undefined }}>
                        <td style={{ padding: '0.7rem 1rem', color: '#0F0E0C', fontWeight: 600 }}>{s.email}</td>
                        <td style={{ padding: '0.7rem 1rem', color: '#555', textTransform: 'capitalize' }}>
                          {s.role.replace('_', ' ')}
                        </td>
                        <td style={{ padding: '0.7rem 1rem', color: '#888', fontSize: 12 }}>
                          {new Date(s.issuedAt).toLocaleString()}
                        </td>
                        <td style={{ padding: '0.7rem 1rem', color: '#888', fontSize: 12 }}>
                          {s.lastSeenAt ? new Date(s.lastSeenAt).toLocaleString() : '—'}
                        </td>
                        <td style={{ padding: '0.7rem 1rem', color: '#888', fontSize: 12 }}>
                          {new Date(s.expiresAt).toLocaleString()}
                        </td>
                        <td
                          style={{
                            padding: '0.7rem 1rem',
                            color: '#888',
                            fontSize: 12,
                            maxWidth: 200,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {s.userAgent ? s.userAgent.slice(0, 60) : '—'}
                        </td>
                        <td style={{ padding: '0.7rem 1rem' }}>
                          {superAdmin && (
                            <button
                              onClick={() => void handleRevoke(s)}
                              disabled={revoking === s.id}
                              style={{
                                padding: '0.3rem 0.75rem',
                                background: '#fff',
                                color: '#DC2626',
                                border: '1px solid #FECACA',
                                borderRadius: 5,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: revoking === s.id ? 'not-allowed' : 'pointer',
                                opacity: revoking === s.id ? 0.7 : 1,
                              }}
                            >
                              {revoking === s.id ? '…' : 'Revoke'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Inactive / revoked sessions */}
          {inactive.length > 0 && (
            <div>
              <h2 style={{ fontSize: 14, fontWeight: 700, color: '#0F0E0C', margin: '0 0 0.75rem' }}>
                Expired / revoked ({inactive.length})
              </h2>
              <div
                style={{
                  background: '#fff',
                  border: '1px solid #E5E3DF',
                  borderRadius: 8,
                  overflowX: 'auto',
                  opacity: 0.7,
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#F9F8F6', borderBottom: '1px solid #E5E3DF', textAlign: 'left' }}>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>User</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Role</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Issued</th>
                      <th style={{ padding: '0.6rem 1rem', fontWeight: 600, color: '#555' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inactive.map((s, i) => (
                      <tr
                        key={s.id}
                        style={{ borderBottom: i < inactive.length - 1 ? '1px solid #E5E3DF' : undefined }}
                      >
                        <td style={{ padding: '0.7rem 1rem', color: '#555' }}>{s.email}</td>
                        <td style={{ padding: '0.7rem 1rem', color: '#888', textTransform: 'capitalize' }}>
                          {s.role.replace('_', ' ')}
                        </td>
                        <td style={{ padding: '0.7rem 1rem', color: '#888', fontSize: 12 }}>
                          {new Date(s.issuedAt).toLocaleString()}
                        </td>
                        <td style={{ padding: '0.7rem 1rem', fontSize: 12 }}>
                          {s.revokedAt ? (
                            <span style={{ color: '#DC2626', fontWeight: 600 }}>
                              Revoked {new Date(s.revokedAt).toLocaleString()}
                            </span>
                          ) : (
                            <span style={{ color: '#9CA3AF', fontWeight: 600 }}>Expired</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
