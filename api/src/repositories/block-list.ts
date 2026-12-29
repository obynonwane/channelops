import { and, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { blockList } from '../db/index.js';
import type { Db, DbOrTx } from '../db/index.js';
import { escapeLike, type PageCursor } from '../lib/paging.js';

/**
 * Adds an email address to an organisation's block list because the recipient unsubscribed. Already blocked is not an error.
 * The caller is a public endpoint, so `orgId` is the one validated from the request body.
 */
export async function addUnsubscribeBlock(db: Db, orgId: string, email: string) {
  await db
    .insert(blockList)
    .values({ orgId, identifier: email.toLowerCase(), platform: 'email', reason: 'unsubscribe' })
    .onConflictDoNothing();
}

/** True when the organisation's block list holds this email address, for any reason. */
export async function isEmailBlocked(db: Db, orgId: string, address: string): Promise<boolean> {
  const rows = await db
    .select({ id: blockList.id })
    .from(blockList)
    .where(
      and(
        eq(blockList.orgId, orgId),
        or(eq(blockList.platform, 'email'), isNull(blockList.platform)),
        sql`lower(${blockList.identifier}) = ${address.toLowerCase()}`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export type BlockListFilter = {
  q?: string | undefined;
  reason?: 'unsubscribe' | 'bounce' | 'complaint' | 'manual' | 'stop' | undefined;
};

const createdText = sql<string>`${blockList.createdAt}::text`;

/** One keyset page of blocked identifiers, newest first; the total is counted on the first page only. */
export async function listBlockedPage(
  db: Db,
  orgId: string,
  filter: BlockListFilter,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const conditions = [eq(blockList.orgId, orgId)];
  if (filter.reason) conditions.push(eq(blockList.reason, filter.reason));
  const q = filter.q?.trim();
  if (q) conditions.push(ilike(blockList.identifier, `%${escapeLike(q)}%`));
  const matching = and(...conditions);
  const after = page.after
    ? sql`(${blockList.createdAt}, ${blockList.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, totals] = await Promise.all([
    db
      .select({ item: blockList, sortKey: createdText })
      .from(blockList)
      .where(and(matching, after))
      .orderBy(desc(blockList.createdAt), desc(blockList.id))
      .limit(page.limit + 1),
    page.after ? Promise.resolve(undefined) : db.select({ cnt: count() }).from(blockList).where(matching),
  ]);
  return { rows: rows.map((r) => ({ ...r.item, sortKey: r.sortKey })), total: totals?.[0]?.cnt };
}

/** Returns the new row, or undefined when the identifier is already blocked on that platform. */
export async function addBlockedIdentifier(
  db: DbOrTx,
  orgId: string,
  data: { identifier: string; platform?: string; reason?: 'unsubscribe' | 'bounce' | 'complaint' | 'manual' | 'stop' },
) {
  const [created] = await db
    .insert(blockList)
    .values({
      orgId,
      identifier:
        data.platform === 'email' || data.identifier.includes('@') ? data.identifier.toLowerCase() : data.identifier,
      ...(data.platform !== undefined && { platform: data.platform }),
      ...(data.reason !== undefined && { reason: data.reason }),
    })
    .onConflictDoNothing()
    .returning();
  return created;
}

/** Returns whether an entry was removed. */
export async function removeBlockedIdentifier(db: Db, orgId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(blockList)
    .where(and(eq(blockList.id, id), eq(blockList.orgId, orgId)))
    .returning();
  return deleted.length > 0;
}

/** Blocks a number that replied STOP; already blocked is not an error. */
export async function addStopBlock(db: Db, orgId: string, identifier: string) {
  await db.insert(blockList).values({ orgId, identifier, platform: 'sms', reason: 'stop' }).onConflictDoNothing();
}
