import { and, eq } from 'drizzle-orm';
import { labels } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listLabels(db: Db, orgId: string) {
  return db.select().from(labels).where(eq(labels.orgId, orgId)).orderBy(labels.name);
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
