import { and, desc, eq } from 'drizzle-orm';
import { managedBotRequests } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getPendingManagedBotRequest(db: Db, orgId: string) {
  return db.query.managedBotRequests.findFirst({
    where: and(eq(managedBotRequests.orgId, orgId), eq(managedBotRequests.status, 'pending')),
  });
}

export async function createManagedBotRequest(
  db: Db,
  data: { orgId: string; botDisplayName: string; botUsername: string; notes: string },
) {
  const [request] = await db
    .insert(managedBotRequests)
    .values({ ...data, platform: 'telegram' })
    .returning();
  return request;
}

export async function getLatestManagedBotRequest(db: Db, orgId: string) {
  return db.query.managedBotRequests.findFirst({
    where: eq(managedBotRequests.orgId, orgId),
    orderBy: desc(managedBotRequests.requestedAt),
  });
}

export async function cancelManagedBotRequest(db: Db, orgId: string, id: string) {
  await db
    .update(managedBotRequests)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where(and(eq(managedBotRequests.id, id), eq(managedBotRequests.orgId, orgId)));
}
