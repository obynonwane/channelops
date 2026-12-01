import { and, eq } from 'drizzle-orm';
import { notificationPreferences } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getNotificationPreferences(db: Db, orgId: string, userId: string) {
  return db.query.notificationPreferences.findFirst({
    where: and(eq(notificationPreferences.userId, userId), eq(notificationPreferences.orgId, orgId)),
  });
}

export async function updateNotificationPreferences(
  db: Db,
  orgId: string,
  userId: string,
  data: { emailOn?: string[]; slackOn?: string[] },
) {
  const [updated] = await db
    .update(notificationPreferences)
    .set({
      ...(data.emailOn !== undefined && { emailOn: data.emailOn }),
      ...(data.slackOn !== undefined && { slackOn: data.slackOn }),
      updatedAt: new Date(),
    })
    .where(and(eq(notificationPreferences.userId, userId), eq(notificationPreferences.orgId, orgId)))
    .returning();
  return updated;
}

export async function createNotificationPreferences(
  db: Db,
  orgId: string,
  userId: string,
  data: { emailOn: string[]; slackOn: string[] },
) {
  const [created] = await db
    .insert(notificationPreferences)
    .values({ userId, orgId, emailOn: data.emailOn, slackOn: data.slackOn })
    .returning();
  return created;
}
