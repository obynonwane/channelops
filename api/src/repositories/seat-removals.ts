import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { announcements, reminderConfigs, seatRemovals, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Tx } from './credit-wallets.js';

export type SeatRemoval = typeof seatRemovals.$inferSelect;

const announcementPayerIs = (userId: string) =>
  sql`coalesce(${announcements.payerUserId}, ${announcements.createdBy}) = ${userId}`;
const reminderPayerIs = (userId: string) =>
  sql`coalesce(${reminderConfigs.payerUserId}, ${reminderConfigs.createdBy}) = ${userId}`;

/** Null when the person already has a removal waiting. */
export async function insertSeatRemoval(
  db: Db | Tx,
  values: { orgId: string; userId: string; requestedBy: string; takeEffectAt: Date },
): Promise<SeatRemoval | null> {
  const [row] = await db.insert(seatRemovals).values(values).onConflictDoNothing().returning();
  return row ?? null;
}

export async function cancelPendingRemoval(db: Db, orgId: string, userId: string): Promise<boolean> {
  const rows = await db
    .update(seatRemovals)
    .set({ status: 'cancelled', completedAt: new Date() })
    .where(and(eq(seatRemovals.orgId, orgId), eq(seatRemovals.userId, userId), eq(seatRemovals.status, 'pending')))
    .returning({ id: seatRemovals.id });
  return rows.length > 0;
}

export async function listDueRemovals(db: Db, orgId: string, now: Date): Promise<SeatRemoval[]> {
  return db
    .select()
    .from(seatRemovals)
    .where(and(eq(seatRemovals.orgId, orgId), eq(seatRemovals.status, 'pending'), lte(seatRemovals.takeEffectAt, now)));
}

export async function hasPendingRemoval(db: Db | Tx, orgId: string, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: seatRemovals.id })
    .from(seatRemovals)
    .where(and(eq(seatRemovals.orgId, orgId), eq(seatRemovals.userId, userId), eq(seatRemovals.status, 'pending')))
    .limit(1);
  return row !== undefined;
}

/** True for the one caller that moves a removal from pending to done, so it is carried out once. */
export async function claimRemoval(tx: Tx, orgId: string, id: string, now: Date): Promise<boolean> {
  const rows = await tx
    .update(seatRemovals)
    .set({ status: 'done', completedAt: now })
    .where(and(eq(seatRemovals.orgId, orgId), eq(seatRemovals.id, id), eq(seatRemovals.status, 'pending')))
    .returning({ id: seatRemovals.id });
  return rows.length > 0;
}

export async function listScheduledAnnouncementsOf(db: Db | Tx, orgId: string, userId: string) {
  return db
    .select({ id: announcements.id, title: announcements.title, sendAt: announcements.sendAt })
    .from(announcements)
    .where(and(eq(announcements.orgId, orgId), eq(announcements.status, 'scheduled'), announcementPayerIs(userId)));
}

export async function listLiveRemindersOf(db: Db | Tx, orgId: string, userId: string) {
  return db
    .select({ id: reminderConfigs.id, title: reminderConfigs.title })
    .from(reminderConfigs)
    .where(
      and(
        eq(reminderConfigs.orgId, orgId),
        inArray(reminderConfigs.status, ['active', 'paused']),
        reminderPayerIs(userId),
      ),
    );
}

export async function setAnnouncementPayer(db: Db | Tx, orgId: string, id: string, payerUserId: string): Promise<void> {
  await db
    .update(announcements)
    .set({ payerUserId, updatedAt: new Date() })
    .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId)));
}

export async function setReminderPayer(db: Db | Tx, orgId: string, id: string, payerUserId: string): Promise<void> {
  await db
    .update(reminderConfigs)
    .set({ payerUserId, updatedAt: new Date() })
    .where(and(eq(reminderConfigs.id, id), eq(reminderConfigs.orgId, orgId)));
}

/** The hours between sends, so the caller can remove the repeating job. */
export async function endReminder(db: Db | Tx, orgId: string, id: string): Promise<number | undefined> {
  const [row] = await db
    .update(reminderConfigs)
    .set({ status: 'ended', updatedAt: new Date() })
    .where(and(eq(reminderConfigs.id, id), eq(reminderConfigs.orgId, orgId)))
    .returning({ intervalHours: reminderConfigs.intervalHours });
  return row?.intervalHours;
}

export async function cancelScheduledAnnouncement(db: Db | Tx, orgId: string, id: string): Promise<void> {
  await db
    .update(announcements)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where(and(eq(announcements.id, id), eq(announcements.orgId, orgId), eq(announcements.status, 'scheduled')));
}

const UNSENT = ['draft', 'pending_approval', 'scheduled'];

/** Everything still waiting, or not yet sent, that this person pays for goes to someone else. */
export async function moveAllPayer(tx: Tx, orgId: string, from: string, to: string): Promise<void> {
  const now = new Date();
  await tx
    .update(announcements)
    .set({ payerUserId: to, updatedAt: now })
    .where(and(eq(announcements.orgId, orgId), inArray(announcements.status, UNSENT), announcementPayerIs(from)));
  await tx
    .update(reminderConfigs)
    .set({ payerUserId: to, updatedAt: now })
    .where(
      and(
        eq(reminderConfigs.orgId, orgId),
        inArray(reminderConfigs.status, ['active', 'paused']),
        reminderPayerIs(from),
      ),
    );
}

export async function deactivateUser(tx: Tx, orgId: string, userId: string, now: Date): Promise<void> {
  await tx
    .update(users)
    .set({ deactivatedAt: now })
    .where(and(eq(users.id, userId), eq(users.orgId, orgId), isNull(users.deactivatedAt)));
}

export async function findOrgOwnerId(db: Db | Tx, orgId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.orgId, orgId), eq(users.orgRole, 'org_owner'), isNull(users.deactivatedAt)))
    .limit(1);
  return row?.id;
}
