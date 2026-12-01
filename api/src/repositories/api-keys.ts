import { and, eq } from 'drizzle-orm';
import { apiKeys } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listApiKeys(db: Db, orgId: string) {
  return db.select().from(apiKeys).where(eq(apiKeys.orgId, orgId)).orderBy(apiKeys.createdAt);
}

export async function createApiKey(
  db: Db,
  data: { orgId: string; createdBy: string; name: string; scopes: string[]; keyHash: string; keyPreview: string },
) {
  const [created] = await db.insert(apiKeys).values(data).returning();
  return created;
}

/** Returns whether a key was deleted. */
export async function deleteApiKey(db: Db, orgId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.id, id), eq(apiKeys.orgId, orgId)))
    .returning();
  return deleted.length > 0;
}
