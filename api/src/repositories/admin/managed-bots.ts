import { and, desc, eq, getTableColumns, isNull, sql } from 'drizzle-orm';
import { managedBotRequests, orgs, users } from '../../db/index.js';
import type { Db } from '../../db/index.js';
import { firstPageTotal, type PageCursor } from '../../lib/paging.js';

// Staff queries: the admin panel works across every organisation. Only admin-authenticated routes import this file.

/** Newest request first, a page at a time. `all` reads every status. */
export async function listManagedBotRequestsPage(
  db: Db,
  page: { status: string; limit: number; after?: PageCursor | undefined },
) {
  const match = page.status === 'all' ? undefined : eq(managedBotRequests.status, page.status);
  const after = page.after
    ? sql`(${managedBotRequests.requestedAt}, ${managedBotRequests.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ ...getTableColumns(managedBotRequests), sortKey: sql<string>`${managedBotRequests.requestedAt}::text` })
      .from(managedBotRequests)
      .where(and(match, after))
      .orderBy(desc(managedBotRequests.requestedAt), desc(managedBotRequests.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(managedBotRequests)
        .where(match),
    ),
  ]);
  return { rows, total };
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
