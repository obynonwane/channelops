'use client';

import { useEffect, useState } from 'react';
import { team, spaces, type OrgMember, type PendingInvite, type Space } from '../../../../lib/api';

const SPACE_ROLES = [
  { value: 'space_operator', label: 'Operator' },
  { value: 'space_admin', label: 'Admin' },
  { value: 'space_drafter', label: 'Drafter' },
  { value: 'space_viewer', label: 'Viewer' },
] as const;

function humanOrgRole(role: string | null) {
  if (role === 'org_owner') return 'Owner';
  if (role === 'org_admin') return 'Admin';
  return 'Member';
}

function Badge({ children, accent }: { children: string; accent?: boolean }) {
  return (
    <span style={{
      display: 'inline-block',
      padding: '2px 8px',
      borderRadius: 4,
      fontSize: 11,
      fontWeight: 600,
      background: accent ? 'var(--color-brand-light, #FEF0E7)' : 'var(--surface-sub, #F0EEE9)',
      color: accent ? 'var(--color-brand, #C84000)' : 'var(--color-text-secondary)',
    }}>
      {children}
    </span>
  );
}

type SpaceAssignment = { spaceId: string; role: string };

export default function TeamPage() {
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [allSpaces, setAllSpaces] = useState<Space[]>([]);
  const [loading, setLoading] = useState(true);

  // Invite form state
  const [showForm, setShowForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteOrgAdmin, setInviteOrgAdmin] = useState(false);
  const [spaceAssignments, setSpaceAssignments] = useState<SpaceAssignment[]>([]);
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  useEffect(() => {
    Promise.all([team.members(), team.invites(), spaces.list()])
      .then(([m, i, s]) => {
        setMembers(m.members);
        setInvites(i.invites);
        setAllSpaces(s.spaces);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function addSpaceRow() {
    const first = allSpaces[0];
    if (!first) return;
    setSpaceAssignments(prev => [...prev, { spaceId: first.id, role: 'space_operator' }]);
  }

  function updateSpaceRow(idx: number, patch: Partial<SpaceAssignment>) {
    setSpaceAssignments(prev => prev.map((r, i) => i === idx ? { ...r, ...patch } : r));
  }

  function removeSpaceRow(idx: number) {
    setSpaceAssignments(prev => prev.filter((_, i) => i !== idx));
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setFormError('');
    setFormSuccess('');
    try {
      await team.invite({
        email: inviteEmail,
        orgRole: inviteOrgAdmin ? 'org_admin' : null,
        spaces: spaceAssignments,
      });
      setFormSuccess(`Invite sent to ${inviteEmail}`);
      setInviteEmail('');
      setInviteOrgAdmin(false);
      setSpaceAssignments([]);
      setShowForm(false);
      const i = await team.invites();
      setInvites(i.invites);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to send invite');
    } finally {
      setSending(false);
    }
  }

  async function handleRevoke(id: string) {
    await team.revokeInvite(id).catch(() => {});
    setInvites(prev => prev.filter(i => i.id !== id));
  }

  async function handleResend(id: string) {
    await team.resendInvite(id).catch(() => {});
  }

  const card: React.CSSProperties = {
    background: 'var(--surface, #fff)',
    border: '1px solid var(--surface-border, #E0DDD7)',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
  };

  return (
    <div style={{ padding: '32px', maxWidth: 640 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, marginBottom: 4 }}>Team</h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Manage members and pending invites.
          </p>
        </div>
        <button
          onClick={() => { setShowForm(v => !v); setFormError(''); setFormSuccess(''); }}
          className="btn btn-primary"
          style={{ padding: '8px 16px', fontSize: 13 }}
        >
          {showForm ? 'Cancel' : '+ Invite'}
        </button>
      </div>

      {formSuccess && (
        <div style={{ padding: '10px 14px', background: '#DCFCE7', border: '1px solid #86EFAC', borderRadius: 8, fontSize: 13, color: '#15803D', marginBottom: 16 }}>
          {formSuccess}
        </div>
      )}

      {showForm && (
        <div style={{ ...card, padding: 20, marginBottom: 20 }}>
          <p style={{ margin: '0 0 14px', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-secondary)' }}>
            New invite
          </p>
          <form onSubmit={handleInvite} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>
                Email address
              </label>
              <input
                type="email"
                required
                className="input"
                placeholder="colleague@company.com"
                value={inviteEmail}
                onChange={e => setInviteEmail(e.target.value)}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={inviteOrgAdmin}
                onChange={e => setInviteOrgAdmin(e.target.checked)}
              />
              Grant org-level admin access
            </label>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Space access</p>
                <button type="button" onClick={addSpaceRow} style={{ fontSize: 12, color: 'var(--color-brand, #C84000)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                  + Add space
                </button>
              </div>

              {spaceAssignments.length === 0 && (
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                  No spaces added — invite will grant org access only.
                </p>
              )}

              {spaceAssignments.map((row, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <select
                    className="input"
                    value={row.spaceId}
                    onChange={e => updateSpaceRow(idx, { spaceId: e.target.value })}
                    style={{ flex: 1 }}
                  >
                    {allSpaces.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <select
                    className="input"
                    value={row.role}
                    onChange={e => updateSpaceRow(idx, { role: e.target.value })}
                    style={{ width: 120 }}
                  >
                    {SPACE_ROLES.map(r => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => removeSpaceRow(idx)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', fontSize: 16, padding: '0 4px' }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            {formError && (
              <div style={{ padding: '10px 12px', background: '#FEE2E2', border: '1px solid #FECACA', borderRadius: 6, fontSize: 13, color: '#DC2626' }}>
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={sending}
              className="btn btn-primary"
              style={{ alignSelf: 'flex-start', padding: '9px 18px', fontSize: 13 }}
            >
              {sending ? 'Sending…' : 'Send invite'}
            </button>
          </form>
        </div>
      )}

      {/* Members */}
      <div style={card}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--surface-border, #E0DDD7)' }}>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-secondary)' }}>
            Members
          </p>
        </div>
        {loading ? (
          <div style={{ padding: 18 }}>
            {[1, 2].map(i => (
              <div key={i} className="skeleton" style={{ height: 20, marginBottom: 10, borderRadius: 4 }} />
            ))}
          </div>
        ) : members.length === 0 ? (
          <p style={{ padding: 18, fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>
            No members yet.
          </p>
        ) : (
          members.map((m, i) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 18px',
                borderTop: i > 0 ? '1px solid var(--surface-border, #E0DDD7)' : undefined,
              }}
            >
              <div>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>{m.name}</p>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>{m.email}</p>
              </div>
              <Badge accent={m.orgRole === 'org_owner'}>{humanOrgRole(m.orgRole)}</Badge>
            </div>
          ))
        )}
      </div>

      {/* Pending invites */}
      {invites.length > 0 && (
        <div style={card}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--surface-border, #E0DDD7)' }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-secondary)' }}>
              Pending invites
            </p>
          </div>
          {invites.map((inv, i) => (
            <div
              key={inv.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 18px',
                borderTop: i > 0 ? '1px solid var(--surface-border, #E0DDD7)' : undefined,
              }}
            >
              <div>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{inv.email}</p>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  Expires {new Date(inv.expiresAt).toLocaleDateString()}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => handleResend(inv.id)}
                  style={{ fontSize: 12, background: 'none', border: '1px solid var(--surface-border, #E0DDD7)', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', color: 'var(--color-text-secondary)' }}
                >
                  Resend
                </button>
                <button
                  onClick={() => handleRevoke(inv.id)}
                  style={{ fontSize: 12, background: 'none', border: '1px solid #FECACA', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', color: '#DC2626' }}
                >
                  Revoke
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
