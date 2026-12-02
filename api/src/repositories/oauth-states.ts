import { lt } from 'drizzle-orm';
import { oauthStateUses } from '../db/index.js';
import type { Db } from '../db/index.js';

const KEEP_MS = 60 * 60 * 1000;

/** Records that a state was used. False when it had been used before. */
export async function markOAuthStateUsed(db: Db, stateHash: string): Promise<boolean> {
  await db.delete(oauthStateUses).where(lt(oauthStateUses.usedAt, new Date(Date.now() - KEEP_MS)));
  const rows = await db
    .insert(oauthStateUses)
    .values({ stateHash })
    .onConflictDoNothing()
    .returning({ stateHash: oauthStateUses.stateHash });
  return rows.length > 0;
}
