import { sql } from 'drizzle-orm';
import { blockList } from '../db/index.js';
import type { Db } from '../db/index.js';

/**
 * Adds an email address to an organisation's block list because the recipient unsubscribed. Already blocked is not an error.
 * The caller is a public endpoint, so `orgId` is the one validated from the request body.
 */
export async function addUnsubscribeBlock(db: Db, orgId: string, email: string) {
  // Set RLS context from the validated orgId in the request body
  try {
    await db.execute(sql`SELECT set_config('app.org_id', ${orgId}, false)`);
  } catch {
    /* non-fatal */
  }

  await db
    .insert(blockList)
    .values({
      orgId,
      identifier: email,
      platform: 'email',
      reason: 'unsubscribe',
    })
    .onConflictDoNothing();
}
