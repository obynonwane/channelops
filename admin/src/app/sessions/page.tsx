'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Banner, Btn, Card, EmptyState, Note, PageHead, Pill, Table } from '@/components/ui';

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

const roleText = (role: string) => role.replace('_', ' ');
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

function ActiveRow(p: { session: AdminSession; superAdmin: boolean; revoking: boolean; onRevoke: () => void }) {
  const { session: s } = p;
  return (
    <tr className="ui-tr">
      <td style={{ fontWeight: 600 }}>{s.email}</td>
      <td style={{ textTransform: 'capitalize' }}>{roleText(s.role)}</td>
      <td className="ui-num">{when(s.issuedAt)}</td>
      <td className="ui-num">{when(s.lastSeenAt)}</td>
      <td className="ui-num">{when(s.expiresAt)}</td>
      <td
        className="ui-sub"
        style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        {s.userAgent ? s.userAgent.slice(0, 60) : '—'}
      </td>
      <td>
        {p.superAdmin && (
          <Btn small variant="danger" disabled={p.revoking} onClick={p.onRevoke}>
            {p.revoking ? '…' : 'Revoke'}
          </Btn>
        )}
      </td>
    </tr>
  );
}

function EndedRow({ session: s }: { session: AdminSession }) {
  return (
    <tr className="ui-tr">
      <td>{s.email}</td>
      <td style={{ textTransform: 'capitalize' }}>{roleText(s.role)}</td>
      <td className="ui-num">{when(s.issuedAt)}</td>
      <td>{s.revokedAt ? <Pill tone="bad">Revoked {when(s.revokedAt)}</Pill> : <Pill tone="idle">Expired</Pill>}</td>
    </tr>
  );
}

function useSessions() {
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSessions((await adminFetch<{ sessions: AdminSession[] }>('/admin/sessions')).sessions);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { sessions, loading, error, load };
}

export default function SessionsPage() {
  const [superAdmin, setSuperAdmin] = useState(false);
  const { sessions, loading, error, load } = useSessions();
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
  }, []);

  const revoke = async (session: AdminSession) => {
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
      <div className="ui-page" style={{ maxWidth: 560 }}>
        <PageHead title="Admin sessions" />
        <Banner tone="warn">
          <strong>Super Admin access required.</strong> Only Super Admins can view and revoke admin sessions.
        </Banner>
      </div>
    );
  }

  const now = new Date();
  const active = sessions.filter((s) => !s.revokedAt && new Date(s.expiresAt) > now);
  const ended = sessions.filter((s) => s.revokedAt || new Date(s.expiresAt) <= now);

  return (
    <div className="ui-page" style={{ maxWidth: 1280 }}>
      <PageHead title="Admin sessions">
        Active and recent sessions for all admin panel accounts. Revoke any session to sign out that user immediately.
      </PageHead>
      <Note message={error ? { ok: false, text: error } : null} />
      {loading && (
        <Card>
          <EmptyState title="Loading sessions…" />
        </Card>
      )}
      {!loading && !error && (
        <>
          <Card title={`Active (${active.length})`}>
            {active.length === 0 ? (
              <EmptyState title="No active sessions">Signed-in admins appear here.</EmptyState>
            ) : (
              <Table headers={['User', 'Role', 'Issued', 'Last seen', 'Expires', 'Browser', 'Action']}>
                {active.map((s) => (
                  <ActiveRow
                    key={s.id}
                    session={s}
                    superAdmin={superAdmin}
                    revoking={revoking === s.id}
                    onRevoke={() => void revoke(s)}
                  />
                ))}
              </Table>
            )}
          </Card>
          {ended.length > 0 && (
            <Card title={`Expired or revoked (${ended.length})`}>
              <Table headers={['User', 'Role', 'Issued', 'Status']}>
                {ended.map((s) => (
                  <EndedRow key={s.id} session={s} />
                ))}
              </Table>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
