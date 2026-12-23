import { and, desc, eq, sql } from 'drizzle-orm';
import { dsarRequests, partners, users } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listDsarRequests(db: Db, orgId: string) {
  return db
    .select()
    .from(dsarRequests)
    .where(eq(dsarRequests.orgId, orgId))
    .orderBy(desc(dsarRequests.createdAt))
    .limit(50);
}

export async function createDsarRequest(
  db: Db,
  data: {
    orgId: string;
    requestedBy: string;
    subjectEmail: string;
    requestType: 'export' | 'delete';
    status: 'pending' | 'processing';
  },
) {
  const [created] = await db.insert(dsarRequests).values(data).returning();
  return created;
}

export async function completeDsarExport(
  db: Db,
  orgId: string,
  id: string,
  data: { downloadUrl: string; expiresAt: Date },
) {
  await db
    .update(dsarRequests)
    .set({ status: 'completed', downloadUrl: data.downloadUrl, expiresAt: data.expiresAt, completedAt: new Date() })
    .where(and(eq(dsarRequests.id, id), eq(dsarRequests.orgId, orgId)));
}

export async function completeDsarDeletion(db: Db, orgId: string, id: string) {
  await db
    .update(dsarRequests)
    .set({ status: 'completed', completedAt: new Date() })
    .where(and(eq(dsarRequests.id, id), eq(dsarRequests.orgId, orgId)));
}

export async function getDsarRequest(db: Db, orgId: string, id: string) {
  return db.query.dsarRequests.findFirst({ where: and(eq(dsarRequests.id, id), eq(dsarRequests.orgId, orgId)) });
}

export async function findUsersByEmail(db: Db, orgId: string, email: string) {
  return db
    .select()
    .from(users)
    .where(and(eq(users.email, email), eq(users.orgId, orgId)));
}

export async function anonymiseUsersByEmail(db: Db, orgId: string, email: string, requestId: string) {
  await db
    .update(users)
    .set({ name: '[deleted]', email: `deleted+${requestId}@erased.channelops.io` })
    .where(and(eq(users.email, email), eq(users.orgId, orgId)));
}

/** Partners whose `meta.contactEmail` (stored in JSONB) matches. */
export async function findPartnersByContactEmail(db: Db, orgId: string, email: string) {
  return db
    .select()
    .from(partners)
    .where(and(eq(partners.orgId, orgId), sql`coalesce(meta->>'contactEmail', meta->>'email') = ${email}`));
}

export async function anonymisePartner(db: Db, orgId: string, id: string) {
  await db
    .update(partners)
    .set({ name: '[deleted]', meta: sql`meta - 'contactEmail' - 'email'` })
    .where(and(eq(partners.id, id), eq(partners.orgId, orgId)));
}
