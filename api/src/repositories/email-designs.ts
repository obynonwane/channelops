import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { emailDesigns } from '../db/index.js';
import type { Db } from '../db/index.js';
import { firstPageTotal, type PageCursor } from '../lib/paging.js';
import type { SpaceScope } from '../lib/space-access.js';

export type NewEmailDesign = Pick<typeof emailDesigns.$inferInsert, 'spaceId' | 'name' | 'content'>;
export type EmailDesignChanges = Partial<Pick<typeof emailDesigns.$inferInsert, 'name' | 'content' | 'updatedAt'>>;

/** One keyset page of the designs of the Spaces in scope, by name; the total is counted on the first page only. */
export async function listEmailDesignsPage(
  db: Db,
  orgId: string,
  page: { limit: number; after?: PageCursor | undefined },
  scope: SpaceScope,
) {
  const sortName = sql<string>`lower(${emailDesigns.name})`;
  const inScope = scope === null ? undefined : inArray(emailDesigns.spaceId, scope.spaceIds);
  const matching = and(eq(emailDesigns.orgId, orgId), inScope);
  const after = page.after
    ? sql`(${sortName}, ${emailDesigns.id}) > (${page.after.v}, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ design: emailDesigns, sortKey: sortName })
      .from(emailDesigns)
      .where(and(matching, after))
      .orderBy(asc(sortName), asc(emailDesigns.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(emailDesigns)
        .where(matching),
    ),
  ]);
  return { rows: rows.map(({ design, sortKey }) => ({ ...design, sortKey })), total };
}

export async function getEmailDesign(db: Db, orgId: string, id: string) {
  return db.query.emailDesigns.findFirst({ where: and(eq(emailDesigns.id, id), eq(emailDesigns.orgId, orgId)) });
}

export async function findEmailDesignByName(db: Db, orgId: string, spaceId: string, name: string) {
  return db.query.emailDesigns.findFirst({
    where: and(
      eq(emailDesigns.orgId, orgId),
      eq(emailDesigns.spaceId, spaceId),
      sql`lower(${emailDesigns.name}) = lower(${name})`,
    ),
  });
}

export async function createEmailDesign(db: Db, orgId: string, createdBy: string, data: NewEmailDesign) {
  const [design] = await db
    .insert(emailDesigns)
    .values({ orgId, createdBy, ...data })
    .returning();
  return design;
}

export async function updateEmailDesign(db: Db, orgId: string, id: string, changes: EmailDesignChanges) {
  const [updated] = await db
    .update(emailDesigns)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(emailDesigns.id, id), eq(emailDesigns.orgId, orgId)))
    .returning();
  return updated;
}

export async function deleteEmailDesign(db: Db, orgId: string, id: string) {
  await db.delete(emailDesigns).where(and(eq(emailDesigns.id, id), eq(emailDesigns.orgId, orgId)));
}
