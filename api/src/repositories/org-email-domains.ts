import { and, isNull, asc, eq } from 'drizzle-orm';
import { orgEmailDomains } from '../db/index.js';
import type { Db } from '../db/index.js';

export type EmailDomainChanges = Partial<typeof orgEmailDomains.$inferInsert>;

export async function listEmailDomains(db: Db, orgId: string) {
  return db
    .select()
    .from(orgEmailDomains)
    .where(eq(orgEmailDomains.orgId, orgId))
    .orderBy(asc(orgEmailDomains.createdAt), asc(orgEmailDomains.domain));
}

export async function findEmailDomainByName(db: Db, orgId: string, domain: string) {
  return db.query.orgEmailDomains.findFirst({
    where: and(eq(orgEmailDomains.orgId, orgId), eq(orgEmailDomains.domain, domain)),
  });
}

export async function findEmailDomainById(db: Db, orgId: string, id: string) {
  return db.query.orgEmailDomains.findFirst({
    where: and(eq(orgEmailDomains.orgId, orgId), eq(orgEmailDomains.id, id)),
  });
}

export async function countEmailDomains(db: Db, orgId: string): Promise<number> {
  const rows = await db
    .select({ id: orgEmailDomains.id })
    .from(orgEmailDomains)
    .where(eq(orgEmailDomains.orgId, orgId));
  return rows.length;
}

export async function createEmailDomain(db: Db, data: typeof orgEmailDomains.$inferInsert) {
  const [row] = await db.insert(orgEmailDomains).values(data).returning();
  return row;
}

export async function getEmailDomain(db: Db, orgId: string, id: string) {
  return db.query.orgEmailDomains.findFirst({
    where: and(eq(orgEmailDomains.id, id), eq(orgEmailDomains.orgId, orgId)),
  });
}

export async function updateEmailDomain(db: Db, orgId: string, id: string, changes: EmailDomainChanges) {
  const [updated] = await db
    .update(orgEmailDomains)
    .set(changes)
    .where(and(eq(orgEmailDomains.id, id), eq(orgEmailDomains.orgId, orgId)))
    .returning();
  return updated;
}

/** Saves changes without reading the row back. */
export async function saveEmailDomainChanges(db: Db, orgId: string, id: string, changes: EmailDomainChanges) {
  await db
    .update(orgEmailDomains)
    .set(changes)
    .where(and(eq(orgEmailDomains.id, id), eq(orgEmailDomains.orgId, orgId)));
}

/** Clears the organisation's current primary domain. */
export async function demotePrimaryEmailDomain(db: Db, orgId: string) {
  await db
    .update(orgEmailDomains)
    .set({ isPrimary: false, updatedAt: new Date() })
    .where(and(eq(orgEmailDomains.orgId, orgId), eq(orgEmailDomains.isPrimary, true)));
}

export async function deleteEmailDomain(db: Db, orgId: string, id: string) {
  await db.delete(orgEmailDomains).where(and(eq(orgEmailDomains.id, id), eq(orgEmailDomains.orgId, orgId)));
}

/** Makes the organisation's oldest remaining domain the primary one, if it has any. */
export async function promoteOldestEmailDomain(db: Db, orgId: string) {
  const [oldest] = await db
    .select({ id: orgEmailDomains.id })
    .from(orgEmailDomains)
    .where(eq(orgEmailDomains.orgId, orgId))
    .orderBy(asc(orgEmailDomains.createdAt))
    .limit(1);
  if (oldest) {
    await saveEmailDomainChanges(db, orgId, oldest.id, { isPrimary: true, updatedAt: new Date() });
  }
}

/** Keeps a reply subdomain on a domain that has none yet. False when another request got there first. */
export async function claimReplyDomain(
  db: Db,
  orgId: string,
  id: string,
  changes: Pick<
    EmailDomainChanges,
    'replySubdomain' | 'replyProviderDomainId' | 'receivingProvider' | 'receivingStatus'
  >,
): Promise<boolean> {
  const claimed = await db
    .update(orgEmailDomains)
    .set(changes)
    .where(
      and(eq(orgEmailDomains.id, id), eq(orgEmailDomains.orgId, orgId), isNull(orgEmailDomains.replyProviderDomainId)),
    )
    .returning({ id: orgEmailDomains.id });
  return claimed.length > 0;
}
