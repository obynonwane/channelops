import type { Db } from '../db/index.js';
import { listDueRemovalsAcrossOrgs } from '../repositories/admin/seat-removals.js';
import { reminderQueue } from '../queues.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { findSubscription } from '../repositories/billing-records.js';
import { isActiveMember } from '../repositories/seats.js';
import {
  cancelPendingRemoval,
  cancelScheduledAnnouncement,
  claimRemoval,
  deactivateUser,
  endReminder,
  findOrgOwnerId,
  hasPendingRemoval,
  insertSeatRemoval,
  listDueRemovals,
  listLiveRemindersOf,
  listScheduledAnnouncementsOf,
  moveAllPayer,
  setAnnouncementPayer,
  setReminderPayer,
  type SeatRemoval,
} from '../repositories/seat-removals.js';
import { getUserById } from '../repositories/users.js';
import { closeSeatWallets } from './credits.js';
import { RemovalError } from './seat-removal-error.js';
import {
  moveHoldsBack,
  moveHoldsForAnswers,
  releaseHoldsForAnswers,
  settleHoldsAtClose,
} from './seat-removal-holds.js';

export { RemovalError };

export type RemovalItem = { kind: 'announcement' | 'reminder'; id: string; title: string; sendAt: Date | null };
export type RemovalAnswer = {
  kind: RemovalItem['kind'];
  id: string;
  action: 'reassign' | 'cancel';
  toUserId?: string | undefined;
};

const keyOf = (item: { kind: string; id: string }) => `${item.kind}:${item.id}`;

async function leavingItems(db: Db, orgId: string, userId: string): Promise<RemovalItem[]> {
  const [sends, reminders] = await Promise.all([
    listScheduledAnnouncementsOf(db, orgId, userId),
    listLiveRemindersOf(db, orgId, userId),
  ]);
  return [
    ...sends.map((s) => ({ kind: 'announcement' as const, id: s.id, title: s.title, sendAt: s.sendAt })),
    ...reminders.map((r) => ({ kind: 'reminder' as const, id: r.id, title: r.title, sendAt: null })),
  ];
}

/** The end of the paid period, or now when nothing is paid for yet (a trial). */
async function takeEffectAt(db: Db, orgId: string, now: Date): Promise<Date> {
  const sub = await findSubscription(db, orgId);
  return sub && sub.periodEnd > now ? sub.periodEnd : now;
}

async function requirePerson(db: Db, orgId: string, userId: string) {
  const person = await getUserById(db, userId);
  if (!person || person.orgId !== orgId || person.deactivatedAt) {
    throw new RemovalError('That person is not in your team.', 404);
  }
  return person;
}

export async function previewRemoval(db: Db, orgId: string, userId: string, now: Date = new Date()) {
  const person = await requirePerson(db, orgId, userId);
  return {
    person: { id: person.id, name: person.name, email: person.email },
    takeEffectAt: await takeEffectAt(db, orgId, now),
    items: await leavingItems(db, orgId, userId),
  };
}

async function checkAnswers(
  db: Db,
  input: { orgId: string; userId: string; answers: RemovalAnswer[] },
  items: RemovalItem[],
): Promise<void> {
  const known = new Set(items.map(keyOf));
  const given = new Set<string>();
  for (const answer of input.answers) {
    if (!known.has(keyOf(answer)) || given.has(keyOf(answer))) {
      throw new RemovalError('An answer is for something that does not belong to this person.');
    }
    given.add(keyOf(answer));
    if (answer.action === 'reassign') await checkNewOwner(db, input, answer.toUserId);
  }
  const missing = items.filter((item) => !given.has(keyOf(item)));
  if (missing.length > 0) {
    throw new RemovalError(`Say what happens to: ${missing.map((m) => `"${m.title}"`).join(', ')}.`);
  }
}

async function checkNewOwner(db: Db, input: { orgId: string; userId: string }, toUserId: string | undefined) {
  if (!toUserId || toUserId === input.userId || !(await isActiveMember(db, input.orgId, toUserId))) {
    throw new RemovalError('Choose someone in your team to take over.');
  }
  if (await hasPendingRemoval(db, input.orgId, toUserId)) {
    throw new RemovalError('That person is also being removed. Choose someone who is staying.');
  }
}

/** The hours between sends of a reminder that was ended, or undefined when nothing was ended. */
async function applyAnswer(db: Db | Tx, orgId: string, answer: RemovalAnswer): Promise<number | undefined> {
  if (answer.action === 'reassign' && answer.toUserId) {
    if (answer.kind === 'announcement') await setAnnouncementPayer(db, orgId, answer.id, answer.toUserId);
    else await setReminderPayer(db, orgId, answer.id, answer.toUserId);
  } else if (answer.kind === 'announcement') await cancelScheduledAnnouncement(db, orgId, answer.id);
  else return endReminder(db, orgId, answer.id);
  return undefined;
}

async function stopRepeating(endedReminders: Array<{ id: string; intervalHours: number }>): Promise<void> {
  for (const { id, intervalHours } of endedReminders) {
    try {
      await reminderQueue.removeRepeatable(`reminder:${id}`, { every: intervalHours * 3600000 });
    } catch (err) {
      console.error('[seats] could not stop a reminder job:', err instanceof Error ? err.message : err);
    }
  }
}

export type RemovalRequest = {
  orgId: string;
  userId: string;
  requestedBy: string;
  answers: RemovalAnswer[];
  now: Date;
};

/**
 * Asks to remove a seat. Every scheduled send and reminder the person pays for needs an answer first; nothing changes
 * until all are given. The person stays until the end of the paid period, when `applyDueRemovals` closes their seat.
 */
export async function requestRemoval(
  db: Db,
  input: RemovalRequest,
): Promise<{ takeEffectAt: Date; immediate: boolean }> {
  const person = await requirePerson(db, input.orgId, input.userId);
  if (person.orgRole === 'org_owner') {
    throw new RemovalError('The owner of the workspace cannot be removed. Hand over ownership first.');
  }
  if (input.userId === input.requestedBy) throw new RemovalError('You cannot remove yourself.');
  await checkAnswers(db, input, await leavingItems(db, input.orgId, input.userId));
  const takeEffect = await takeEffectAt(db, input.orgId, input.now);
  const immediate = takeEffect <= input.now;
  const ended: Array<{ id: string; intervalHours: number }> = [];
  const moved = await moveHoldsForAnswers(db, input, input.answers);
  try {
    await recordRemoval(db, input, { takeEffect, immediate, ended });
  } catch (err) {
    await moveHoldsBack(db, input, moved);
    throw err;
  }
  await releaseHoldsForAnswers(db, input.orgId, input.answers);
  await stopRepeating(ended);
  return { takeEffectAt: takeEffect, immediate };
}

async function recordRemoval(
  db: Db,
  input: RemovalRequest,
  plan: { takeEffect: Date; immediate: boolean; ended: Array<{ id: string; intervalHours: number }> },
): Promise<void> {
  const { takeEffect, immediate, ended } = plan;
  await db.transaction(async (tx) => {
    const removal = await insertSeatRemoval(tx, {
      orgId: input.orgId,
      userId: input.userId,
      requestedBy: input.requestedBy,
      takeEffectAt: takeEffect,
    });
    if (!removal) throw new RemovalError('This person is already being removed.', 409);
    for (const answer of input.answers) {
      const intervalHours = await applyAnswer(tx, input.orgId, answer);
      if (intervalHours !== undefined) ended.push({ id: answer.id, intervalHours });
    }
    if (immediate) await completeRemoval(tx, removal, input.now);
  });
}

export async function cancelRemoval(db: Db, orgId: string, userId: string): Promise<void> {
  if (!(await cancelPendingRemoval(db, orgId, userId))) {
    throw new RemovalError('This person is not being removed.', 404);
  }
}

/** Anything the person scheduled since the question goes to whoever asked, or to the owner when they have gone. */
async function successor(db: Db | Tx, removal: SeatRemoval): Promise<string | undefined> {
  if (removal.requestedBy && (await isActiveMember(db, removal.orgId, removal.requestedBy))) return removal.requestedBy;
  return findOrgOwnerId(db, removal.orgId);
}

async function completeRemoval(db: Db | Tx, removal: SeatRemoval, now: Date): Promise<boolean> {
  const heir = await successor(db, removal);
  return db.transaction(async (tx) => {
    if (!(await claimRemoval(tx, removal.orgId, removal.id, now))) return false;
    await settleHoldsAtClose(db, removal, heir);
    if (heir) await moveAllPayer(tx, removal.orgId, removal.userId, heir);
    await closeSeatWallets(tx, removal);
    await deactivateUser(tx, removal.orgId, removal.userId, now);
    return true;
  });
}

/** Closes the seats whose removal is due. Safe to repeat: each removal is carried out once. */
export async function applyDueRemovals(
  db: Db,
  now: Date,
  orgId?: string,
): Promise<{ removed: number; errors: number }> {
  const summary = { removed: 0, errors: 0 };
  const due = orgId ? await listDueRemovals(db, orgId, now) : await listDueRemovalsAcrossOrgs(db, now);
  for (const removal of due) {
    try {
      if (await completeRemoval(db, removal, now)) summary.removed += 1;
    } catch (err) {
      summary.errors += 1;
      console.error('[seats] could not remove a seat:', err instanceof Error ? err.message : err);
    }
  }
  return summary;
}
