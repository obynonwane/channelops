import { and, desc, eq } from 'drizzle-orm';
import { managedBotRequests } from '../db/index.js';
import type { Db } from '../db/index.js';

const LIST_LIMIT = 50;

export async function listPendingManagedBotRequests(db: Db, orgId: string) {
  return db.query.managedBotRequests.findMany({
    where: and(eq(managedBotRequests.orgId, orgId), eq(managedBotRequests.status, 'pending')),
    limit: LIST_LIMIT,
  });
}

export async function createManagedBotRequest(
  db: Db,
  data: {
    orgId: string;
    platform: string;
    botDisplayName: string;
    botUsername: string;
    notes: string;
    requestedBy: string;
  },
) {
  const [request] = await db.insert(managedBotRequests).values(data).returning();
  return request;
}

export async function listManagedBotRequests(db: Db, orgId: string) {
  return db.query.managedBotRequests.findMany({
    where: eq(managedBotRequests.orgId, orgId),
    orderBy: desc(managedBotRequests.requestedAt),
    limit: LIST_LIMIT,
  });
}

export async function cancelPendingManagedBotRequest(db: Db, orgId: string, id: string) {
  const rows = await db
    .update(managedBotRequests)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where(
      and(eq(managedBotRequests.id, id), eq(managedBotRequests.orgId, orgId), eq(managedBotRequests.status, 'pending')),
    )
    .returning({ id: managedBotRequests.id });
  return rows.length > 0;
}
