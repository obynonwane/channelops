'use client';

import type { DirectorySpace } from '../../lib/api';
import { roleLabel, spaceAction, type SpaceAction } from '../../lib/choose-space';

type Props = {
  space: DirectorySpace;
  hero?: boolean | undefined;
  busy: boolean;
  onPrimary: (space: DirectorySpace) => void;
  onWithdraw: (space: DirectorySpace) => void;
  onPeople: (space: DirectorySpace) => void;
};

function Facts({ space }: { space: DirectorySpace }) {
  const admins = space.admins.length > 0 ? ` · Admin: ${space.admins.slice(0, 2).join(', ')}` : '';
  return (
    <p className="cs-meta">
      {space.memberCount} {space.memberCount === 1 ? 'person' : 'people'}
      {admins}
    </p>
  );
}

function Waiting({ canResend }: { canResend: boolean }) {
  return (
    <div className="cs-waiting">
      <strong>Request sent</strong>
      {canResend
        ? 'Nobody has answered yet. You can send it again.'
        : 'The Space admins have been told. You can send it again tomorrow.'}
    </div>
  );
}

function Actions({
  space,
  action,
  hero,
  busy,
  onPrimary,
  onWithdraw,
}: Omit<Props, 'onPeople'> & { action: SpaceAction }) {
  const press = () => onPrimary(space);
  if (action === 'continue') {
    return (
      <button type="button" className={hero ? 'cs-primary' : 'cs-secondary'} disabled={busy} onClick={press}>
        Continue in {space.name}
      </button>
    );
  }
  if (action === 'join') {
    return (
      <button type="button" className="cs-primary" disabled={busy} onClick={press}>
        Join
      </button>
    );
  }
  if (action === 'ask') {
    return (
      <button type="button" className="cs-secondary" disabled={busy} onClick={press}>
        Ask to join
      </button>
    );
  }
  return (
    <>
      <button type="button" className="cs-secondary" disabled={busy || action === 'waiting'} onClick={press}>
        Send again
      </button>
      <button type="button" className="cs-quiet" disabled={busy} onClick={() => onWithdraw(space)}>
        Withdraw
      </button>
    </>
  );
}

function Role({ space }: { space: DirectorySpace }) {
  if (!space.isMember) return null;
  return space.addedByName ? (
    <p className="cs-invited">
      Invited by {space.addedByName} · {roleLabel(space.myRole)}
    </p>
  ) : (
    <p className="cs-meta">Your role: {roleLabel(space.myRole)}</p>
  );
}

export function SpaceCard({ space, hero, busy, onPrimary, onWithdraw, onPeople }: Props) {
  const action = spaceAction(space, Date.now());
  const waiting = action === 'waiting' || action === 'resend';

  return (
    <article className={hero ? 'cs-hero' : 'cs-card'}>
      <Role space={space} />
      <h3>{space.name}</h3>
      {space.description && <p className="cs-desc">{space.description}</p>}
      <Facts space={space} />
      {action === 'join' && (
        <p className="cs-note">
          You will join as a viewer: you can look around now, and a Space admin can give you the right to send.
        </p>
      )}
      {waiting && <Waiting canResend={action === 'resend'} />}
      <div className="cs-actions">
        <Actions space={space} action={action} hero={hero} busy={busy} onPrimary={onPrimary} onWithdraw={onWithdraw} />
        <button type="button" className="cs-quiet" onClick={() => onPeople(space)}>
          See who is in it
        </button>
      </div>
    </article>
  );
}
