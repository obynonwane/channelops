import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { apiKeys, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { PageCursor } from '../lib/paging.js';

/** One keyset page of keys, oldest first; the total is counted on the first page only. */
export async function listApiKeysPage(db: Db, orgId: string, page: { limit: number; after?: PageCursor | undefined }) {
  const after = page.after
    ? sql`(${apiKeys.createdAt}, ${apiKeys.id}) > (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({ key: apiKeys, sortKey: sql<string>`${apiKeys.createdAt}::text` })
      .from(apiKeys)
      .where(and(eq(apiKeys.orgId, orgId), after))
      .orderBy(asc(apiKeys.createdAt), asc(apiKeys.id))
      .limit(page.limit + 1),
    page.after
      ? Promise.resolve(undefined)
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(apiKeys)
          .where(eq(apiKeys.orgId, orgId)),
  ]);
  return { rows: rows.map(({ key, sortKey }) => ({ ...key, sortKey })), total: totals?.[0]?.n };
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

/**
 * Cross-organisation: a request carries only the API key, whose hash identifies the organisation. A key whose creator
 * has been removed from the team no longer works.
 */
export async function findApiKeyByHashAcrossOrgs(db: Db, keyHash: string) {
  const key = await db.query.apiKeys.findFirst({ where: eq(apiKeys.keyHash, keyHash) });
  if (!key) return undefined;
  const creator = await db.query.users.findFirst({
    where: and(eq(users.id, key.createdBy), isNull(users.deactivatedAt)),
    columns: { id: true },
  });
  return creator ? key : undefined;
}

export async function touchApiKey(db: Db, orgId: string, id: string) {
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.orgId, orgId)));
}
