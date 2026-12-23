import { and, asc, eq, sql } from 'drizzle-orm';
import { labels } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { PageCursor } from '../lib/paging.js';

/** One keyset page of labels by name; the total is counted on the first page only. */
export async function listLabelsPage(db: Db, orgId: string, page: { limit: number; after?: PageCursor | undefined }) {
  const sortName = sql<string>`lower(${labels.name})`;
  const after = page.after ? sql`(${sortName}, ${labels.id}) > (${page.after.v}, ${page.after.id}::uuid)` : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({ label: labels, sortKey: sortName })
      .from(labels)
      .where(and(eq(labels.orgId, orgId), after))
      .orderBy(asc(sortName), asc(labels.id))
      .limit(page.limit + 1),
    page.after
      ? Promise.resolve(undefined)
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(labels)
          .where(eq(labels.orgId, orgId)),
  ]);
  return { rows: rows.map(({ label, sortKey }) => ({ ...label, sortKey })), total: totals?.[0]?.n };
}

/** Throws when the name already exists in the organisation (unique constraint). */
export async function createLabel(db: Db, orgId: string, data: { name: string; color?: string }) {
  const [created] = await db
    .insert(labels)
    .values({ orgId, name: data.name, ...(data.color && { color: data.color }) })
    .returning();
  return created;
}

export async function getLabel(db: Db, orgId: string, id: string) {
  return db.query.labels.findFirst({ where: and(eq(labels.id, id), eq(labels.orgId, orgId)) });
}

/** Throws when the new name already exists in the organisation (unique constraint). */
export async function updateLabel(db: Db, orgId: string, id: string, data: { name?: string; color?: string }) {
  const [updated] = await db
    .update(labels)
    .set({
      ...(data.name !== undefined && { name: data.name }),
      ...(data.color !== undefined && { color: data.color }),
    })
    .where(and(eq(labels.id, id), eq(labels.orgId, orgId)))
    .returning();
  return updated;
}

/** Returns whether a label was deleted. */
export async function deleteLabel(db: Db, orgId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(labels)
    .where(and(eq(labels.id, id), eq(labels.orgId, orgId)))
    .returning();
  return deleted.length > 0;
}
