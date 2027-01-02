'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { JoinRequestsList } from '../../../../../components/JoinRequestsList';
import { SpaceAdminTools } from '../../../../../components/SpaceAdminTools';
import { auth, spaces as api, type Space, type SpaceMember, type SpaceRole } from '../../../../../lib/api';
import { canManageSpace, canRunSpace } from '../../../../../lib/space-permissions';

const ROLES: { value: SpaceRole; label: string }[] = [
  { value: 'space_admin', label: 'Space Admin' },
  { value: 'space_operator', label: 'Operator' },
  { value: 'space_drafter', label: 'Drafter' },
  { value: 'space_viewer', label: 'Viewer' },
];

const card: React.CSSProperties = {
  background: 'var(--surface, #fff)',
  border: '1px solid var(--surface-border, #E0DDD7)',
  borderRadius: 10,
  padding: '18px 20px',
  marginBottom: 16,
};
const heading: React.CSSProperties = { fontSize: 14, fontWeight: 700, margin: '0 0 4px', color: 'var(--color-text)' };
const hint: React.CSSProperties = { fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 12px' };
const input: React.CSSProperties = {
  padding: '7px 10px',
  borderRadius: 6,
  border: '1px solid var(--surface-border, #E0DDD7)',
  fontSize: 13,
  background: 'var(--color-surface-subtle, #F7F6F3)',
  color: 'var(--color-text)',
};
const button: React.CSSProperties = {
  padding: '7px 14px',
  fontSize: 13,
  fontWeight: 600,
  borderRadius: 6,
  border: 'none',
  background: 'var(--color-brand-ink)',
  color: '#fff',
  cursor: 'pointer',
};
const quietButton: React.CSSProperties = {
  ...button,
  background: 'transparent',
  color: 'var(--color-text-secondary)',
  border: '1px solid var(--surface-border, #E0DDD7)',
};

const messageOf = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message.replace(/^Error:\s*/i, '') : fallback;

export default function SpaceSettingsPage() {
  const { id } = useParams<{ id: string }>();
  const [space, setSpace] = useState<Space | null>(null);
  const [canRun, setCanRun] = useState<boolean | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [members, setMembers] = useState<SpaceMember[]>([]);
  const [candidates, setCandidates] = useState<{ id: string; name: string; email: string }[]>([]);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [savedDetails, setSavedDetails] = useState(false);
  const [askSecondAdmin, setAskSecondAdmin] = useState(false);
  const [toAdd, setToAdd] = useState('');
  const [roleToAdd, setRoleToAdd] = useState<SpaceRole>('space_viewer');

  const loadPeople = useCallback(async () => {
    const [m, c] = await Promise.all([api.members(id), api.memberCandidates(id)]);
    setMembers(m.members);
    setCandidates(c.users);
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ space: loaded }, me, mine] = await Promise.all([api.get(id), auth.me(), api.list()]);
        if (cancelled) return;
        const myRole = mine.spaces.find((s) => s.id === id)?.myRole;
        const runner = canRunSpace(me.orgRole, myRole);
        if (runner) await loadPeople();
        if (cancelled) return;
        setSpace(loaded);
        setName(loaded.name);
        setDescription(loaded.description ?? '');
        setCanRun(runner);
        setCanManage(canManageSpace(me.orgRole, myRole));
      } catch (err) {
        if (!cancelled) {
          setError(messageOf(err, 'Could not load this space.'));
          setCanRun(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, loadPeople]);

  const change = async (body: Parameters<typeof api.update>[1]) => {
    setError('');
    try {
      const r = await api.update(id, body);
      setSpace(r.space);
      return true;
    } catch (err) {
      setError(messageOf(err, 'Could not save the change.'));
      return false;
    }
  };

  const saveDetails = async () => {
    setSavedDetails(false);
    const ok = await change({ name: name.trim(), description: description.trim() || null });
    setSavedDetails(ok);
  };

  const spaceAdmins = members.filter((m) => m.role === 'space_admin').length;

  const toggleApproval = async (on: boolean) => {
    if (on && spaceAdmins < 2) {
      setAskSecondAdmin(true);
      return;
    }
    setAskSecondAdmin(false);
    await change({ approvalMode: on });
  };

  const people = async (action: () => Promise<unknown>, fallback: string) => {
    setError('');
    try {
      await action();
      await loadPeople();
    } catch (err) {
      setError(messageOf(err, fallback));
    }
  };

  if (canRun === null) return <div style={{ padding: '32px 40px' }}>Loading…</div>;

  return (
    <div style={{ padding: '32px 40px', maxWidth: 720 }}>
      <Link href="/spaces" style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
        ← All spaces
      </Link>
      <h1 style={{ fontSize: 22, fontWeight: 700, margin: '8px 0 20px', color: 'var(--color-text)' }}>
        {space ? `${space.name} settings` : 'Space settings'}
      </h1>

      {error && (
        <p role="alert" style={{ fontSize: 13, color: '#F87171', margin: '0 0 14px' }}>
          {error}
        </p>
      )}

      {!canRun || !space ? (
        !error && (
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
            Only people who run this Space can open this page.
          </p>
        )
      ) : (
        <>
          <div style={card}>
            <p style={heading}>Details</p>
            {!canManage && <p style={hint}>Only a Space Admin can change this.</p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Name
                <input
                  value={name}
                  disabled={!canManage}
                  onChange={(e) => setName(e.target.value)}
                  style={{ ...input, display: 'block', width: '100%' }}
                />
              </label>
              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Description
                <input
                  value={description}
                  disabled={!canManage}
                  onChange={(e) => setDescription(e.target.value)}
                  style={{ ...input, display: 'block', width: '100%' }}
                />
              </label>
              <div>
                <button onClick={() => void saveDetails()} disabled={!canManage || !name.trim()} style={button}>
                  Save details
                </button>
                {savedDetails && <span style={{ marginLeft: 10, fontSize: 12, color: '#15803D' }}>Saved ✓</span>}
              </div>
            </div>
          </div>

          <div style={card}>
            <p style={heading}>Who can join</p>
            {!canManage && <p style={hint}>Only a Space Admin can change this.</p>}
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={space.openToJoin}
                disabled={!canManage}
                onChange={(e) => void change({ openToJoin: e.target.checked })}
              />
              <span>
                <strong>Open to join</strong> — any member of your organisation can join this space as a read-only
                viewer. When it is off, people join only when someone who runs this Space adds them.
              </span>
            </label>
          </div>

          <div style={card}>
            <p style={heading}>Approval</p>
            {!canManage && <p style={hint}>Only a Space Admin can change this.</p>}
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={space.approvalMode}
                disabled={!canManage}
                onChange={(e) => void toggleApproval(e.target.checked)}
              />
              <span>
                <strong>Require approval</strong> before announcements in this space are sent.
              </span>
            </label>
            {askSecondAdmin && (
              <div
                style={{
                  marginTop: 10,
                  padding: '10px 12px',
                  borderRadius: 6,
                  border: '1px solid #FDE68A',
                  background: 'rgba(253, 230, 138, 0.15)',
                }}
              >
                <p style={{ margin: '0 0 8px', fontSize: 12 }}>
                  This space has only one Space Admin. Add a second Space Admin first, so an announcement is never stuck
                  waiting for someone who is away. You can also turn approval on now and add one later.
                </p>
                <button
                  onClick={() => {
                    setAskSecondAdmin(false);
                    void change({ approvalMode: true });
                  }}
                  style={button}
                >
                  Turn on anyway
                </button>{' '}
                <button onClick={() => setAskSecondAdmin(false)} style={quietButton}>
                  Add a Space Admin first
                </button>
              </div>
            )}
          </div>

          {canManage && <SpaceAdminTools space={space} onSaved={setSpace} />}

          <JoinRequestsList spaceId={id} onDecided={() => void loadPeople()} canGrantAdmin={canManage} />

          <div style={card}>
            <p style={heading}>Members</p>
            {!canManage && <p style={hint}>Only a Space Admin can change a person's role or remove someone.</p>}
            <p style={hint}>
              Space Admins manage the space. Operators run it day to day, and send and schedule. Drafters write drafts,
              Viewers can only look.
            </p>
            {members.map((m) => (
              <div
                key={m.userId}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', fontSize: 13 }}
              >
                <span style={{ flex: 1, minWidth: 0 }}>
                  <strong>{m.name}</strong> <span style={{ color: 'var(--color-text-secondary)' }}>{m.email}</span>
                </span>
                {canManage ? (
                  <select
                    aria-label={`Role of ${m.name}`}
                    value={m.role}
                    onChange={(e) =>
                      void people(
                        () => api.setMemberRole(id, m.userId, e.target.value as SpaceRole),
                        'Could not change the role.',
                      )
                    }
                    style={input}
                  >
                    {ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span style={{ fontSize: 13 }}>{ROLES.find((r) => r.value === m.role)?.label}</span>
                )}
                {canManage && (
                  <button
                    aria-label={`Remove ${m.name}`}
                    onClick={() => void people(() => api.removeMember(id, m.userId), 'Could not remove this person.')}
                    style={quietButton}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}

            <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <select aria-label="Person to add" value={toAdd} onChange={(e) => setToAdd(e.target.value)} style={input}>
                <option value="">Choose a person…</option>
                {candidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
              <select
                aria-label="Role to give"
                value={roleToAdd}
                onChange={(e) => setRoleToAdd(e.target.value as SpaceRole)}
                style={input}
              >
                {ROLES.filter((r) => canManage || r.value !== 'space_admin').map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <button
                disabled={!toAdd}
                onClick={() =>
                  void people(async () => {
                    await api.addMember(id, { userId: toAdd, role: roleToAdd });
                    setToAdd('');
                  }, 'Could not add this person.')
                }
                style={button}
              >
                Add member
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
