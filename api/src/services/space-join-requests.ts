import { sendJoinDecisionEmail, sendJoinRequestEmail } from './space-join-emails.js';
import {
  closeRequest,
  createRequest,
  getPendingRequest,
  listDeciders,
  markNotified,
} from '../repositories/space-join-requests.js';
import { createSpaceMember, getSpaceMember } from '../repositories/spaces.js';
import { getUserInOrg } from '../repositories/users.js';
import type { Db } from '../db/index.js';

export const RESEND_AFTER_MS = 24 * 60 * 60 * 1000;

type Space = { id: string; name: string; openToJoin: boolean };
type Asker = { id: string; name: string };
type PendingRequest = NonNullable<Awaited<ReturnType<typeof getPendingRequest>>>;

export type AskOutcome =
  | { kind: 'created' | 'renotified'; request: PendingRequest }
  | { kind: 'too_soon'; retryAt: Date }
  | { kind: 'open' }
  | { kind: 'member' };

async function tellDeciders(db: Db, orgId: string, space: Space, asker: Asker): Promise<void> {
  const deciders = (await listDeciders(db, orgId, space.id)).filter((d) => d.id !== asker.id);
  await Promise.all(
    deciders.map((d) =>
      sendJoinRequestEmail({ to: d.email, requesterName: asker.name, spaceName: space.name, spaceId: space.id }).catch(
        (err: unknown) => console.error('[space-join] could not email a decider', err),
      ),
    ),
  );
}

export async function askToJoin(db: Db, orgId: string, space: Space, asker: Asker): Promise<AskOutcome> {
  if (space.openToJoin) return { kind: 'open' };
  if (await getSpaceMember(db, space.id, asker.id)) return { kind: 'member' };

  const waiting = await getPendingRequest(db, orgId, space.id, asker.id);
  const now = new Date();
  if (waiting) {
    const retryAt = new Date(waiting.lastNotifiedAt.getTime() + RESEND_AFTER_MS);
    if (retryAt > now) return { kind: 'too_soon', retryAt };
    await markNotified(db, orgId, waiting.id, now);
    await tellDeciders(db, orgId, space, asker);
    return { kind: 'renotified', request: { ...waiting, lastNotifiedAt: now } };
  }

  const request = await createRequest(db, { orgId, spaceId: space.id, userId: asker.id });
  await tellDeciders(db, orgId, space, asker);
  return { kind: 'created', request };
}

export type DecideOutcome = 'done' | 'gone';

export async function decideRequest(
  db: Db,
  orgId: string,
  space: Pick<Space, 'id' | 'name'>,
  request: { id: string; userId: string; status: string },
  decision: { approve: boolean; decidedBy: string; role: string },
): Promise<DecideOutcome> {
  if (request.status !== 'pending') return 'gone';
  const closed = await closeRequest(db, orgId, request.id, {
    status: decision.approve ? 'approved' : 'declined',
    decidedBy: decision.decidedBy,
    ...(decision.approve && { grantedRole: decision.role }),
  });
  if (!closed) return 'gone';
  if (decision.approve && !(await getSpaceMember(db, space.id, request.userId))) {
    await createSpaceMember(db, {
      spaceId: space.id,
      userId: request.userId,
      role: decision.role,
      addedBy: decision.decidedBy,
    });
  }
  const person = await getUserInOrg(db, orgId, request.userId);
  if (person) {
    await sendJoinDecisionEmail({ to: person.email, spaceName: space.name, approved: decision.approve }).catch(
      (err: unknown) => console.error('[space-join] could not email the person', err),
    );
  }
  return 'done';
}
