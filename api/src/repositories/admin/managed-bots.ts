import { and, desc, eq, isNull } from 'drizzle-orm';
import { managedBotRequests, orgs, users } from '../../db/index.js';
import type { Db } from '../../db/index.js';

// Staff queries: the admin panel works across every organisation. Only admin-authenticated routes import this file.

export async function listManagedBotRequestsForStaff(db: Db, status: string) {
  return db.query.managedBotRequests.findMany({
    where: status === 'all' ? undefined : eq(managedBotRequests.status, status),
    orderBy: desc(managedBotRequests.requestedAt),
    limit: 200,
  });
}

export async function getPendingManagedBotRequestForStaff(db: Db, id: string) {
  return db.query.managedBotRequests.findFirst({
    where: and(eq(managedBotRequests.id, id), eq(managedBotRequests.status, 'pending')),
  });
}

export async function getOrgNameForStaff(db: Db, orgId: string) {
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId), columns: { name: true } });
  return org?.name;
}

/** The organisation's most recently created active user: told how a request went when no requester is known. */
export async function getNewestOrgUserContactForStaff(db: Db, orgId: string) {
  return db.query.users.findFirst({
    where: and(eq(users.orgId, orgId), isNull(users.deactivatedAt)),
    columns: { email: true, name: true },
    orderBy: desc(users.createdAt),
  });
}

export async function markManagedBotRequestFulfilled(
  db: Db,
  id: string,
  data: { encryptedToken: string | null; channelId: string | null; adminNotes: string },
) {
  const rows = await db
    .update(managedBotRequests)
    .set({
      status: 'fulfilled',
      encryptedToken: data.encryptedToken,
      channelId: data.channelId,
      adminNotes: data.adminNotes,
      fulfilledAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(managedBotRequests.id, id), eq(managedBotRequests.status, 'pending')))
    .returning({ id: managedBotRequests.id });
  return rows.length > 0;
}

export async function markManagedBotRequestRejected(db: Db, id: string, adminNotes: string) {
  const rows = await db
    .update(managedBotRequests)
    .set({ status: 'rejected', adminNotes, fulfilledAt: new Date(), updatedAt: new Date() })
    .where(and(eq(managedBotRequests.id, id), eq(managedBotRequests.status, 'pending')))
    .returning({ id: managedBotRequests.id });
  return rows.length > 0;
}
