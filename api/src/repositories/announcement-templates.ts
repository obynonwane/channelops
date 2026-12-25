import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { announcementTemplates } from '../db/index.js';
import type { Db } from '../db/index.js';
import { firstPageTotal, type PageCursor } from '../lib/paging.js';
import type { SpaceScope } from '../lib/space-access.js';

export type NewAnnouncementTemplate = Omit<typeof announcementTemplates.$inferInsert, 'orgId' | 'createdBy'>;
export type AnnouncementTemplateChanges = Partial<typeof announcementTemplates.$inferSelect>;

const visibleTo = (userId: string) =>
  or(eq(announcementTemplates.visibility, 'org'), eq(announcementTemplates.createdBy, userId));

/** A template with no Space is shared with every Space; one with a Space shows in that Space only. Everyone sees them all when the scope is null. */
const inScope = (scope: SpaceScope) =>
  scope === null
    ? undefined
    : or(isNull(announcementTemplates.spaceId), inArray(announcementTemplates.spaceId, scope.spaceIds));

/** One keyset page of the templates of the Spaces in scope (and the shared ones) that the user may see, by name; the total is counted on the first page only. */
export async function listVisibleAnnouncementTemplatesPage(
  db: Db,
  orgId: string,
  userId: string,
  page: { limit: number; after?: PageCursor | undefined },
  scope: SpaceScope,
) {
  const sortName = sql<string>`lower(${announcementTemplates.name})`;
  const matching = and(eq(announcementTemplates.orgId, orgId), visibleTo(userId), inScope(scope));
  const after = page.after
    ? sql`(${sortName}, ${announcementTemplates.id}) > (${page.after.v}, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ template: announcementTemplates, sortKey: sortName })
      .from(announcementTemplates)
      .where(and(matching, after))
      .orderBy(asc(sortName), asc(announcementTemplates.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(announcementTemplates)
        .where(matching),
    ),
  ]);
  return { rows: rows.map(({ template, sortKey }) => ({ ...template, sortKey })), total };
}

export async function getVisibleAnnouncementTemplate(db: Db, orgId: string, userId: string, id: string) {
  return db.query.announcementTemplates.findFirst({
    where: and(eq(announcementTemplates.id, id), eq(announcementTemplates.orgId, orgId), visibleTo(userId)),
  });
}

export async function getAnnouncementTemplate(db: Db, orgId: string, id: string) {
  return db.query.announcementTemplates.findFirst({
    where: and(eq(announcementTemplates.id, id), eq(announcementTemplates.orgId, orgId)),
  });
}

export async function createAnnouncementTemplate(
  db: Db,
  orgId: string,
  createdBy: string,
  data: NewAnnouncementTemplate,
) {
  const [template] = await db
    .insert(announcementTemplates)
    .values({ orgId, createdBy, ...data })
    .returning();
  return template;
}

export async function updateAnnouncementTemplate(
  db: Db,
  orgId: string,
  id: string,
  changes: AnnouncementTemplateChanges,
) {
  const [updated] = await db
    .update(announcementTemplates)
    .set(changes)
    .where(and(eq(announcementTemplates.id, id), eq(announcementTemplates.orgId, orgId)))
    .returning();
  return updated;
}

export async function deleteAnnouncementTemplate(db: Db, orgId: string, id: string) {
  await db
    .delete(announcementTemplates)
    .where(and(eq(announcementTemplates.id, id), eq(announcementTemplates.orgId, orgId)));
}
