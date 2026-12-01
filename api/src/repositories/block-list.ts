import { and, eq, sql } from 'drizzle-orm';
import { blockList } from '../db/index.js';
import type { Db } from '../db/index.js';

/**
 * Adds an email address to an organisation's block list because the recipient unsubscribed. Already blocked is not an error.
 * The caller is a public endpoint, so `orgId` is the one validated from the request body.
 */
export async function addUnsubscribeBlock(db: Db, orgId: string, email: string) {
  // The row-level-security policy on block_list reads app.org_id. The setting is transaction-local (third argument true)
  // so it ends with the transaction and cannot carry over to the next request on a pooled connection.
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.org_id', ${orgId}, true)`);
    await tx
      .insert(blockList)
      .values({ orgId, identifier: email, platform: 'email', reason: 'unsubscribe' })
      .onConflictDoNothing();
  });
}

export async function listBlockedIdentifiers(db: Db, orgId: string) {
  return db.select().from(blockList).where(eq(blockList.orgId, orgId)).orderBy(blockList.createdAt);
}

/** Returns the new row, or undefined when the identifier is already blocked on that platform. */
export async function addBlockedIdentifier(
  db: Db,
  orgId: string,
  data: { identifier: string; platform?: string; reason?: 'unsubscribe' | 'bounce' | 'manual' | 'stop' },
) {
  const [created] = await db
    .insert(blockList)
    .values({
      orgId,
      identifier: data.identifier,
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
