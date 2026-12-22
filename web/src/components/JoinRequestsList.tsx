'use client';

import { useCallback, useEffect, useState } from 'react';
import { spaces as api, type JoinRequest, type SpaceRole } from '../lib/api';
import { JOIN_REQUESTS_CHANGED } from '../lib/use-join-request-count';
import { roleLabel } from '../lib/choose-space';

const ROLES: SpaceRole[] = ['space_viewer', 'space_drafter', 'space_operator', 'space_admin'];
const ROLES_WITHOUT_ADMIN = ROLES.filter((r) => r !== 'space_admin');

const approveButton: React.CSSProperties = {
  background: 'var(--color-brand)',
  color: 'var(--color-surface)',
  border: 0,
  borderRadius: 6,
  padding: '6px 12px',
  fontWeight: 600,
  fontSize: 13,
  cursor: 'pointer',
};

const declineButton: React.CSSProperties = {
  background: 'none',
  border: 0,
  color: 'var(--color-text-secondary)',
  textDecoration: 'underline',
  fontSize: 13,
  cursor: 'pointer',
};

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', fontSize: 13 };

export function JoinRequestsList({
  spaceId,
  onDecided,
  canGrantAdmin = true,
}: {
  spaceId: string;
  onDecided?: () => void;
  canGrantAdmin?: boolean;
}) {
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [roles, setRoles] = useState<Record<string, SpaceRole>>({});
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api
      .joinRequests(spaceId)
      .then((r) => setRequests(r.requests))
      .catch(() => setError('We could not load the requests to join.'));
  }, [spaceId]);

  useEffect(load, [load]);

  const decide = async (request: JoinRequest, approve: boolean) => {
    setError('');
    try {
      await api.decideRequest(spaceId, request.id, approve, roles[request.id] ?? 'space_viewer');
      setRequests((list) => list.filter((r) => r.id !== request.id));
      window.dispatchEvent(new Event(JOIN_REQUESTS_CHANGED));
      onDecided?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
      load();
    }
  };

  if (requests.length === 0 && !error) return null;

  return (
    <div
      style={{
        background: 'var(--surface, #fff)',
        border: '1px solid var(--color-brand-border)',
        borderRadius: 10,
        padding: '18px 20px',
        marginBottom: 16,
      }}
    >
      <p style={{ margin: '0 0 4px', fontWeight: 600, fontSize: 14 }}>Asking to join</p>
      <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
        These people asked to join this Space. They join as a viewer unless you pick another role.
      </p>
      {error && (
        <p role="alert" style={{ color: 'var(--color-error)', fontSize: 13 }}>
          {error}
        </p>
      )}
      {requests.map((r) => (
        <div key={r.id} style={row}>
          <strong style={{ flex: 1, minWidth: 0 }}>{r.name ?? 'Someone'}</strong>
          <select
            aria-label={`Role for ${r.name ?? 'this person'}`}
            value={roles[r.id] ?? 'space_viewer'}
            onChange={(e) => setRoles((m) => ({ ...m, [r.id]: e.target.value as SpaceRole }))}
          >
            {(canGrantAdmin ? ROLES : ROLES_WITHOUT_ADMIN).map((role) => (
              <option key={role} value={role}>
                {roleLabel(role)}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void decide(r, true)} style={approveButton}>
            Approve
          </button>
          <button type="button" onClick={() => void decide(r, false)} style={declineButton}>
            Decline
          </button>
        </div>
      ))}
    </div>
  );
}
