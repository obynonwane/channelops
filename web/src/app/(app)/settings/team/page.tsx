'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ResetTwoFactor } from '../../../../components/ResetTwoFactor';
import ShowMore from '../../../../components/ShowMore';
import { usePagedList } from '../../../../lib/use-paged-list';
import { team, spaces, auth, type OrgMember, type PendingInvite, type Space } from '../../../../lib/api';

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
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
        background: accent ? 'var(--color-brand-light, #FEF0E7)' : 'var(--surface-sub, #F0EEE9)',
        color: accent ? 'var(--color-brand, var(--color-brand))' : 'var(--color-text-secondary)',
      }}
    >
      {children}
    </span>
  );
}

type SpaceAssignment = { spaceId: string; role: string };

export default function TeamPage() {
  const membersList = usePagedList<OrgMember>(
    (cursor) =>
      team.membersPage({ cursor }).then((r) => ({ items: r.members, nextCursor: r.nextCursor, total: r.total })),
    'members',
  );
  const invitesList = usePagedList<PendingInvite>(
    (cursor) =>
      team.invitesPage({ cursor }).then((r) => ({ items: r.invites, nextCursor: r.nextCursor, total: r.total })),
    'invites',
  );
  const { rows: members } = membersList;
  const { rows: invites } = invitesList;
  const [everyone, setEveryone] = useState<OrgMember[] | null>(null);
  const [allSpaces, setAllSpaces] = useState<Space[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserRole, setCurrentUserRole] = useState<string | null>(null);

  // Invite form state
  const [showForm, setShowForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteOrgAdmin, setInviteOrgAdmin] = useState(false);
  const [spaceAssignments, setSpaceAssignments] = useState<SpaceAssignment[]>([]);
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // Transfer ownership state
  const [transferModal, setTransferModal] = useState(false);
  const [transferTarget, setTransferTarget] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState('');

  useEffect(() => {
    Promise.all([spaces.list(), auth.session(), auth.me()])
      .then(([s, session, me]) => {
        setAllSpaces(s.spaces);
        if (session.user) setCurrentUserId(session.user.id);
        setCurrentUserRole(me.orgRole);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function addSpaceRow() {
    const first = allSpaces[0];
    if (!first) return;
    setSpaceAssignments((prev) => [...prev, { spaceId: first.id, role: 'space_operator' }]);
  }

  function updateSpaceRow(idx: number, patch: Partial<SpaceAssignment>) {
    setSpaceAssignments((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function removeSpaceRow(idx: number) {
    setSpaceAssignments((prev) => prev.filter((_, i) => i !== idx));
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
      void invitesList.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to send invite');
    } finally {
      setSending(false);
    }
  }

  async function handleRevoke(id: string) {
    await team.revokeInvite(id).catch(() => {});
    invitesList.removeWhere((i) => i.id === id);
  }

  async function handleResend(id: string) {
    await team.resendInvite(id).catch(() => {});
  }

  async function handleTransferOwnership() {
    if (!transferTarget) return;
    setTransferring(true);
    setTransferError('');
    try {
      await team.transferOwnership(transferTarget);
      setTransferModal(false);
      // Refresh members to reflect new roles
      void membersList.refresh();
      setCurrentUserRole((await auth.me()).orgRole);
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'Transfer failed. Please try again.');
    } finally {
      setTransferring(false);
    }
  }

  const card: React.CSSProperties = {
    background: 'var(--surface, #fff)',
    border: '1px solid var(--surface-border, #E0DDD7)',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
  };

  return (
    <div style={{ maxWidth: 640 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, marginBottom: 4 }}>Team</h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Manage members and pending invites.
          </p>
        </div>
        <button
          onClick={() => {
            setShowForm((v) => !v);
            setFormError('');
            setFormSuccess('');
          }}
          className="btn btn-primary"
          style={{ padding: '8px 16px', fontSize: 13 }}
        >
          {showForm ? 'Cancel' : '+ Invite'}
        </button>
      </div>

      {formSuccess && (
        <div
          style={{
            padding: '10px 14px',
            background: '#DCFCE7',
            border: '1px solid #86EFAC',
            borderRadius: 8,
            fontSize: 13,
            color: '#15803D',
            marginBottom: 16,
          }}
        >
          {formSuccess}
        </div>
      )}

      {showForm && (
        <div style={{ ...card, padding: 20, marginBottom: 20 }}>
          <p
            style={{
              margin: '0 0 14px',
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--color-text-secondary)',
            }}
          >
            New invite
          </p>
          <form onSubmit={handleInvite} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Email address</label>
              <input
                type="email"
                required
                className="input"
                placeholder="colleague@company.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={inviteOrgAdmin} onChange={(e) => setInviteOrgAdmin(e.target.checked)} />
              Grant org-level admin access
            </label>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Space access</p>
                <button
                  type="button"
                  onClick={addSpaceRow}
                  style={{
                    fontSize: 12,
                    color: 'var(--color-brand, var(--color-brand))',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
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
                    onChange={(e) => updateSpaceRow(idx, { spaceId: e.target.value })}
                    style={{ flex: 1 }}
                  >
                    {allSpaces.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="input"
                    value={row.role}
                    onChange={(e) => updateSpaceRow(idx, { role: e.target.value })}
                    style={{ width: 120 }}
                  >
                    {SPACE_ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => removeSpaceRow(idx)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--color-text-secondary)',
                      fontSize: 16,
                      padding: '0 4px',
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            {formError && (
              <div
                style={{
                  padding: '10px 12px',
                  background: '#FEE2E2',
                  border: '1px solid #FECACA',
                  borderRadius: 6,
                  fontSize: 13,
                  color: '#DC2626',
                }}
              >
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
          <p
            style={{
              margin: 0,
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--color-text-secondary)',
            }}
          >
            Members
          </p>
        </div>
        {loading || membersList.loading ? (
          <div style={{ padding: 18 }}>
            {[1, 2].map((i) => (
              <div key={i} className="skeleton" style={{ height: 20, marginBottom: 10, borderRadius: 4 }} />
            ))}
          </div>
        ) : members.length === 0 ? (
          <p style={{ padding: 18, fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>No members yet.</p>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Badge accent={m.orgRole === 'org_owner'}>{humanOrgRole(m.orgRole)}</Badge>
                {(currentUserRole === 'org_owner' || (currentUserRole === 'org_admin' && m.orgRole !== 'org_owner')) &&
                  m.id !== currentUserId && <ResetTwoFactor userId={m.id} name={m.name} />}
                {(currentUserRole === 'org_owner' || currentUserRole === 'org_admin') &&
                  m.id !== currentUserId &&
                  m.orgRole !== 'org_owner' && (
                    <Link
                      href={`/settings/team/remove/${m.id}`}
                      style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}
                    >
                      Remove
                    </Link>
                  )}
              </div>
            </div>
          ))
        )}
        {!loading && !membersList.loading && (
          <ShowMore
            shown={members.length}
            total={membersList.total}
            hasMore={membersList.hasMore}
            loading={membersList.loadingMore}
            failed={membersList.failed}
            noun="people"
            onMore={membersList.loadMore}
            onRetry={membersList.retry}
          />
        )}
      </div>

      {/* Pending invites */}
      {(invites.length > 0 || invitesList.hasMore) && (
        <div style={card}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--surface-border, #E0DDD7)' }}>
            <p
              style={{
                margin: 0,
                fontSize: 12,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: 'var(--color-text-secondary)',
              }}
            >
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
                  style={{
                    fontSize: 12,
                    background: 'none',
                    border: '1px solid var(--surface-border, #E0DDD7)',
                    borderRadius: 6,
                    padding: '5px 10px',
                    cursor: 'pointer',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Resend
                </button>
                <button
                  onClick={() => handleRevoke(inv.id)}
                  style={{
                    fontSize: 12,
                    background: 'none',
                    border: '1px solid #FECACA',
                    borderRadius: 6,
                    padding: '5px 10px',
                    cursor: 'pointer',
                    color: '#DC2626',
                  }}
                >
                  Revoke
                </button>
              </div>
            </div>
          ))}
          <ShowMore
            shown={invites.length}
            total={invitesList.total}
            hasMore={invitesList.hasMore}
            loading={invitesList.loadingMore}
            failed={invitesList.failed}
            noun="invites"
            onMore={invitesList.loadMore}
            onRetry={invitesList.retry}
          />
        </div>
      )}

      {/* Transfer ownership section — visible only to org_owner */}
      {currentUserRole === 'org_owner' && (
        <div style={{ ...card, padding: 20, marginTop: 8 }}>
          <p style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 600 }}>Transfer ownership</p>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Pass org ownership to another admin. You will become an admin.
          </p>
          <button
            onClick={() => {
              setTransferModal(true);
              setEveryone(null);
              void team
                .members()
                .then((r) => setEveryone(r.members))
                .catch(() => setTransferError('Could not load the people in your organisation. Please try again.'));
              setTransferTarget('');
              setTransferError('');
            }}
            style={{
              padding: '7px 14px',
              borderRadius: 7,
              fontSize: 13,
              background: 'none',
              border: '1px solid #FECACA',
              color: '#DC2626',
              cursor: 'pointer',
            }}
          >
            Transfer ownership…
          </button>
        </div>
      )}

      {/* Transfer ownership modal */}
      {transferModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setTransferModal(false);
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 420,
              background: 'var(--surface, #fff)',
              border: '1px solid var(--surface-border)',
              borderRadius: 12,
              padding: 24,
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 600 }}>Transfer ownership</h2>
            <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
              Choose an org admin to become the new owner. You will become an admin.
            </p>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 500,
                marginBottom: 6,
                color: 'var(--color-text-secondary)',
              }}
            >
              New owner
            </label>
            <select
              value={transferTarget}
              onChange={(e) => setTransferTarget(e.target.value)}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: 7,
                border: '1px solid var(--surface-border)',
                fontSize: 14,
                marginBottom: 16,
                background: 'var(--surface)',
              }}
            >
              <option value="">Select an admin…</option>
              {(everyone ?? [])
                .filter((m) => m.orgRole === 'org_admin' && m.id !== currentUserId)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.email})
                  </option>
                ))}
            </select>
            {transferError && <p style={{ fontSize: 13, color: '#DC2626', margin: '0 0 12px' }}>{transferError}</p>}
            {everyone !== null &&
              everyone.filter((m) => m.orgRole === 'org_admin' && m.id !== currentUserId).length === 0 && (
                <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 16px' }}>
                  No org admins to transfer to. Invite someone as an admin first.
                </p>
              )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setTransferModal(false)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 7,
                  fontSize: 13,
                  background: 'none',
                  border: '1px solid var(--surface-border)',
                  cursor: 'pointer',
                  color: 'var(--color-text-secondary)',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleTransferOwnership}
                disabled={!transferTarget || transferring}
                style={{
                  padding: '8px 18px',
                  borderRadius: 7,
                  fontSize: 13,
                  fontWeight: 600,
                  background: '#DC2626',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                  opacity: !transferTarget || transferring ? 0.5 : 1,
                }}
              >
                {transferring ? 'Transferring…' : 'Transfer ownership'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
