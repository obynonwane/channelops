import { sql } from 'drizzle-orm';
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
