import type { Db } from '../db/index.js';
import type { CreditType } from '../lib/credit-types.js';
import {
  countPendingRequests,
  hasPendingRequest,
  insertCreditRequest,
  listCreditRequests,
  lockCreditRequest,
  markCreditRequestDecided,
  type CreditRequest,
  type CreditRequestWithName,
} from '../repositories/credit-requests.js';
import { getUserById } from '../repositories/users.js';
import { emailAdminsOfRequest } from './credit-request-email.js';
import { moveFromReserve } from './credit-transfers.js';

const LIST_LIMIT = 50;

export class PendingRequestError extends Error {
  constructor() {
    super('You already have a request for these credits waiting for an answer');
  }
}

export async function createCreditRequest(
  db: Db,
  input: { orgId: string; userId: string; type: CreditType; amount: number; note: string | null },
): Promise<CreditRequest> {
  if (await hasPendingRequest(db, input)) {
    throw new PendingRequestError();
  }
  const created = await insertCreditRequest(db, {
    orgId: input.orgId,
    requesterUserId: input.userId,
    creditType: input.type,
    amount: input.amount,
    note: input.note,
  });
  const requesterName = (await getUserById(db, input.userId))?.name ?? 'Someone on your team';
  await emailAdminsOfRequest(db, {
    orgId: input.orgId,
    requesterName,
    type: input.type,
    amount: input.amount,
    note: input.note,
  }).catch((err) => console.error('[credit-request] could not email the admins:', err));
  return created;
}

/** An Org Owner or Org Admin sees every request; anyone else sees their own. */
export async function listRequests(
  db: Db,
  who: { orgId: string; userId: string; isAdmin: boolean },
): Promise<{ pendingCount: number; requests: CreditRequestWithName[] }> {
  const scope = who.isAdmin ? { orgId: who.orgId } : { orgId: who.orgId, requesterUserId: who.userId };
  const [pendingCount, requests] = await Promise.all([
    countPendingRequests(db, scope),
    listCreditRequests(db, { ...scope, limit: LIST_LIMIT }),
  ]);
  return { pendingCount, requests };
}

export type DecisionResult = { ok: true } | { ok: false; status: 404 | 409; error: string };

type Decision = { orgId: string; requestId: string; actorUserId: string };

/** Approves a request, moving the credits from the reserve to the requester. A different amount can be approved. */
export async function approveRequest(db: Db, decision: Decision & { amount?: number }): Promise<DecisionResult> {
  return db.transaction(async (tx) => {
    const found = await lockCreditRequest(tx, decision.orgId, decision.requestId);
    if (!found) return { ok: false, status: 404, error: 'Request not found' };
    if (found.status !== 'pending') return { ok: false, status: 409, error: 'This request was already decided' };
    const amount = decision.amount ?? found.amount;
    const moved = await moveFromReserve(tx, {
      orgId: decision.orgId,
      type: found.creditType as CreditType,
      amount,
      actorUserId: decision.actorUserId,
      toUserId: found.requesterUserId,
      reference: `request:${found.id}`,
    });
    if (!moved.ok) {
      const gone = moved.status === 404;
      return gone
        ? { ok: false, status: 409, error: 'This person is no longer on the team. Decline the request.' }
        : moved;
    }
    await markCreditRequestDecided(
      tx,
      { orgId: decision.orgId, id: found.id },
      { status: 'approved', approvedAmount: amount, decidedBy: decision.actorUserId },
    );
    return { ok: true };
  });
}

export async function declineRequest(db: Db, decision: Decision): Promise<DecisionResult> {
  return db.transaction(async (tx) => {
    const found = await lockCreditRequest(tx, decision.orgId, decision.requestId);
    if (!found) return { ok: false, status: 404, error: 'Request not found' };
    if (found.status !== 'pending') return { ok: false, status: 409, error: 'This request was already decided' };
    await markCreditRequestDecided(
      tx,
      { orgId: decision.orgId, id: found.id },
      { status: 'declined', approvedAmount: null, decidedBy: decision.actorUserId },
    );
    return { ok: true };
  });
}
