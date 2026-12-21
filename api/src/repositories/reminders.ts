import { eq, and, desc, sql } from 'drizzle-orm';
import { reminderConfigs, reminderTargets } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewReminderConfig = {
  orgId: string;
  spaceId: string;
  title: string;
  message: string;
  intervalHours?: number;
  deadlineAt?: Date;
  maxSends?: number;
  createdBy: string;
  payerUserId?: string;
  announcementId?: string;
};

export async function createReminderConfig(db: Db, data: NewReminderConfig) {
  const [row] = await db
    .insert(reminderConfigs)
    .values({
      orgId: data.orgId,
      spaceId: data.spaceId,
      title: data.title,
      message: data.message,
      ...(data.intervalHours !== undefined && { intervalHours: data.intervalHours }),
      ...(data.deadlineAt !== undefined && { deadlineAt: data.deadlineAt }),
      ...(data.maxSends !== undefined && { maxSends: data.maxSends }),
      ...(data.announcementId !== undefined && { announcementId: data.announcementId }),
      createdBy: data.createdBy,
    })
    .returning();
  if (!row) throw new Error('insert returned no rows');
  return row;
}

export async function listReminderConfigs(db: Db, orgId: string, spaceId?: string) {
  return db.query.reminderConfigs.findMany({
    where: spaceId
      ? and(eq(reminderConfigs.orgId, orgId), eq(reminderConfigs.spaceId, spaceId))
      : eq(reminderConfigs.orgId, orgId),
    orderBy: [desc(reminderConfigs.createdAt)],
  });
}

export async function getReminderConfig(db: Db, id: string, orgId: string) {
  return db.query.reminderConfigs.findFirst({
    where: and(eq(reminderConfigs.id, id), eq(reminderConfigs.orgId, orgId)),
  });
}

export async function updateReminderStatus(db: Db, id: string, orgId: string, status: 'active' | 'paused' | 'ended') {
  const [row] = await db
    .update(reminderConfigs)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(reminderConfigs.id, id), eq(reminderConfigs.orgId, orgId)))
    .returning();
  if (!row) throw new Error('reminder not found');
  return row;
}

export async function addReminderTargets(db: Db, reminderId: string, channelIds: string[]) {
  if (channelIds.length === 0) return [];
  return db
    .insert(reminderTargets)
    .values(channelIds.map((channelId) => ({ reminderId, channelId })))
    .onConflictDoNothing()
    .returning();
}

export async function listReminderTargets(db: Db, reminderId: string) {
  return db.query.reminderTargets.findMany({
    where: eq(reminderTargets.reminderId, reminderId),
    with: { channel: true } as never,
  });
}

export async function acknowledgeTarget(db: Db, reminderId: string, channelId: string) {
  await db
    .update(reminderTargets)
    .set({ status: 'acknowledged', acknowledgedAt: new Date() })
    .where(and(eq(reminderTargets.reminderId, reminderId), eq(reminderTargets.channelId, channelId)));
}

export async function incrementSendCount(db: Db, reminderId: string, channelId: string) {
  await db
    .update(reminderTargets)
    .set({
      sendCount: sql`${reminderTargets.sendCount} + 1`,
      lastSentAt: new Date(),
    })
    .where(and(eq(reminderTargets.reminderId, reminderId), eq(reminderTargets.channelId, channelId)));
}

export async function getPendingTargets(db: Db, reminderId: string) {
  return db.query.reminderTargets.findMany({
    where: and(eq(reminderTargets.reminderId, reminderId), eq(reminderTargets.status, 'pending')),
    with: { channel: true } as never,
  });
}
