import { sendJoinDecisionEmail, sendJoinRequestEmail } from './space-join-emails.js';
import {
  addMemberIfMissing,
  closeRequest,
  createRequest,
  getLatestRequest,
  getPendingRequest,
  listDeciders,
  listPendingRequests,
  markNotified,
} from '../repositories/space-join-requests.js';
import { getSpaceMember, listSpacesForUser, listUserSpaceIds } from '../repositories/spaces.js';
import { getUserInOrg, markSpaceChosen } from '../repositories/users.js';
import { isOrgAdmin } from '../lib/space-access.js';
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

const tooSoon = (since: Date): AskOutcome => ({
  kind: 'too_soon',
  retryAt: new Date(since.getTime() + RESEND_AFTER_MS),
});

/** One notice a day per person and Space, whether the earlier request is still waiting, was withdrawn or was declined. */
export async function askToJoin(db: Db, orgId: string, space: Space, asker: Asker): Promise<AskOutcome> {
  if (space.openToJoin) return { kind: 'open' };
  if (await getSpaceMember(db, space.id, asker.id)) return { kind: 'member' };

  const now = new Date();
  const latest = await getLatestRequest(db, orgId, space.id, asker.id);
  if (latest && latest.lastNotifiedAt.getTime() + RESEND_AFTER_MS > now.getTime())
    return tooSoon(latest.lastNotifiedAt);

  if (latest?.status === 'pending') {
    if (!(await markNotified(db, orgId, latest.id, latest.lastNotifiedAt, now))) return tooSoon(now);
    await tellDeciders(db, orgId, space, asker);
    return { kind: 'renotified', request: { ...latest, lastNotifiedAt: now } };
  }

  const request = await createRequest(db, { orgId, spaceId: space.id, userId: asker.id });
  if (!request) return tooSoon(now);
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
  const person = await getUserInOrg(db, orgId, request.userId);
  if (request.status !== 'pending' || !person || person.deactivatedAt) return 'gone';

  const outcome = await db.transaction(async (tx) => {
    const closed = await closeRequest(tx, orgId, request.id, {
      status: decision.approve ? 'approved' : 'declined',
      decidedBy: decision.decidedBy,
      ...(decision.approve && { grantedRole: decision.role }),
    });
    if (!closed) return 'gone';
    if (decision.approve) {
      await addMemberIfMissing(tx, {
        spaceId: space.id,
        userId: request.userId,
        role: decision.role,
        addedBy: decision.decidedBy,
      });
    }
    return 'done';
  });
  if (outcome === 'done') {
    await sendJoinDecisionEmail({ to: person.email, spaceName: space.name, approved: decision.approve }).catch(
      (err: unknown) => console.error('[space-join] could not email the person', err),
    );
  }
  return outcome;
}

/** Waiting requests the person may decide: every Space for an org owner or admin, otherwise the Spaces they administer. */
export async function listRequestsToDecide(db: Db, orgId: string, userId: string, orgRole: string | null) {
  let spaceIds: string[] | null = null;
  if (!isOrgAdmin(orgRole)) {
    const memberships = await listUserSpaceIds(db, userId);
    spaceIds = memberships.filter((m) => m.role === 'space_admin' || m.role === 'space_operator').map((m) => m.spaceId);
  }
  return listPendingRequests(db, orgId, spaceIds);
}

/** Records the first-sign-in choice. False when the person is not in that Space. */
export async function chooseSpace(db: Db, orgId: string, userId: string, spaceId: string): Promise<boolean> {
  const mine = await listSpacesForUser(db, userId, orgId);
  if (!mine.some((s) => s.id === spaceId)) return false;
  await markSpaceChosen(db, userId, orgId);
  return true;
}
