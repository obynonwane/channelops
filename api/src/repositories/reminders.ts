import { eq, and, count, desc, ilike, inArray, sql } from 'drizzle-orm';
import { reminderConfigs, reminderTargets } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { SpaceScope } from '../lib/space-access.js';
import { escapeLike, type PageCursor } from '../lib/paging.js';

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

export type ReminderListFilter = {
  q?: string | undefined;
  status?: 'active' | 'paused' | 'ended' | undefined;
  scope: SpaceScope;
};

function listConditions(orgId: string, filter: ReminderListFilter) {
  const conditions = [eq(reminderConfigs.orgId, orgId)];
  if (filter.scope) conditions.push(inArray(reminderConfigs.spaceId, filter.scope.spaceIds));
  if (filter.status) conditions.push(eq(reminderConfigs.status, filter.status));
  const q = filter.q?.trim();
  if (q) conditions.push(ilike(reminderConfigs.title, `%${escapeLike(q)}%`));
  return conditions;
}

const createdText = sql<string>`${reminderConfigs.createdAt}::text`;

/** One keyset page of reminders, newest first; the total is counted on the first page only. */
export async function listReminderConfigsPage(
  db: Db,
  orgId: string,
  filter: ReminderListFilter,
  page: { limit: number; after?: PageCursor | undefined },
) {
  if (filter.scope && filter.scope.spaceIds.length === 0) return { rows: [], total: page.after ? undefined : 0 };
  const matching = and(...listConditions(orgId, filter));
  const after = page.after
    ? sql`(${reminderConfigs.createdAt}, ${reminderConfigs.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({ reminder: reminderConfigs, sortKey: createdText })
      .from(reminderConfigs)
      .where(and(matching, after))
      .orderBy(desc(reminderConfigs.createdAt), desc(reminderConfigs.id))
      .limit(page.limit + 1),
    page.after ? Promise.resolve(undefined) : db.select({ cnt: count() }).from(reminderConfigs).where(matching),
  ]);
  return { rows: rows.map((r) => ({ ...r.reminder, sortKey: r.sortKey })), total: totals?.[0]?.cnt };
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
