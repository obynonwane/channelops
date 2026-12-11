import type { Db } from '../db/index.js';
import type { Tx } from '../repositories/credit-wallets.js';
import type { CreditType } from '../lib/credit-types.js';
import { insertHold, listHeld, markReleased } from '../repositories/credit-holds.js';
import { listOrphanedHolds } from '../repositories/admin/credit-holds.js';
import { refundCredits, spendCredits } from './credits.js';
import { notEnoughMessage, payerOf, quoteSend } from './send-credits.js';

/** Credit types that are set aside when a send is scheduled. */
export const HELD_TYPES: ReadonlySet<CreditType> = new Set<CreditType>(['sms', 'whatsapp']);

type SendRow = { id: string; orgId: string; createdBy: string; payerUserId: string | null };
type Channel = { id: string; platform: string; externalId: string; platformConnectionId: string };

const referenceOf = (announcementId: string): string => `hold:${announcementId}`;

type NewHold = { orgId: string; announcementId: string; userId: string; type: CreditType; amount: number };

async function spendHold(db: Db | Tx, hold: NewHold): Promise<void> {
  const result = await spendCredits(db, {
    orgId: hold.orgId,
    userId: hold.userId,
    type: hold.type,
    amount: hold.amount,
    reference: referenceOf(hold.announcementId),
    reason: 'hold',
  });
  if (result.ok) return;
  const message = await notEnoughMessage(db, {
    type: hold.type,
    needed: hold.amount,
    have: result.balance,
    payerId: hold.userId,
  });
  throw new Error(message);
}

async function recordHold(db: Db | Tx, hold: NewHold): Promise<void> {
  await insertHold(db, {
    orgId: hold.orgId,
    announcementId: hold.announcementId,
    userId: hold.userId,
    creditType: hold.type,
    amount: hold.amount,
  });
}

async function giveBack(
  db: Db | Tx,
  held: { id: string; orgId: string; userId: string; creditType: string; announcementId: string },
) {
  await refundCredits(db, {
    orgId: held.orgId,
    userId: held.userId,
    type: held.creditType as CreditType,
    reference: referenceOf(held.announcementId),
    reason: 'hold_release',
  });
  await markReleased(db, { orgId: held.orgId, id: held.id }, new Date());
}

/** Gives back whatever is set aside for an announcement. Asking twice gives back once. */
export async function releaseHolds(
  db: Db | Tx,
  orgId: string,
  announcementId: string,
  only?: readonly string[],
): Promise<void> {
  for (const held of await listHeld(db, { orgId, announcementId })) {
    if (!only || only.includes(held.creditType)) await giveBack(db, held);
  }
}

/**
 * Sets aside the SMS and WhatsApp credits a scheduled send will need, from the payer's wallet. Refuses, naming the
 * shortfall, when the payer cannot cover one of them; nothing stays set aside then.
 */
export async function placeHolds(db: Db, send: SendRow, channels: Channel[]): Promise<void> {
  await releaseHolds(db, send.orgId, send.id);
  const userId = payerOf(send);
  const needs = [...(await quoteSend(db, send, channels))].filter(([type]) => HELD_TYPES.has(type));
  const placed: CreditType[] = [];
  try {
    for (const [type, amount] of needs) {
      const hold = { orgId: send.orgId, announcementId: send.id, userId, type, amount };
      await db.transaction(async (tx) => {
        await spendHold(tx, hold);
        await recordHold(tx, hold);
      });
      placed.push(type);
    }
  } catch (err) {
    await releaseHolds(db, send.orgId, send.id, placed);
    throw err;
  }
}

/** Moves what is set aside for an announcement to another payer. Refuses, changing nothing, when they cannot cover it. */
export async function moveHolds(
  db: Db | Tx,
  move: { orgId: string; announcementId: string; toUserId: string },
): Promise<void> {
  const old = (await listHeld(db, move)).filter((h) => h.userId !== move.toUserId);
  const moved: NewHold[] = old.map((h) => ({
    ...move,
    userId: move.toUserId,
    type: h.creditType as CreditType,
    amount: h.amount,
  }));
  const placed: NewHold[] = [];
  try {
    for (const hold of moved) {
      await spendHold(db, hold);
      placed.push(hold);
    }
  } catch (err) {
    for (const hold of placed) {
      await refundCredits(db, { ...hold, reference: referenceOf(hold.announcementId), reason: 'hold_release' });
    }
    throw err;
  }
  for (const held of old) await giveBack(db, held);
  for (const hold of moved) await recordHold(db, hold);
}

const SWEEP_GRACE_MS = 10 * 60 * 1000;

/**
 * Safety net: gives back credits held for a send that is no longer waiting (cancelled, failed, removed by another path).
 * Holds younger than ten minutes are left, since a send is marked scheduled just after its credits are set aside.
 */
export async function releaseOrphanedHolds(db: Db, now: Date = new Date()): Promise<number> {
  const orphans = await listOrphanedHolds(db, new Date(now.getTime() - SWEEP_GRACE_MS));
  let released = 0;
  for (const o of orphans) {
    try {
      await releaseHolds(db, o.orgId, o.announcementId);
      released += 1;
    } catch (err) {
      console.error('[credits] could not give back set-aside credits:', err instanceof Error ? err.message : err);
    }
  }
  return released;
}
