import { eq } from 'drizzle-orm';
import { emailThreads } from '../db/index.js';
import type { Db } from '../db/index.js';

/**
 * The thread a reply address names. The token is the credential: nothing else is known about the sender, so this read
 * has no org to filter by. Every read and write after it carries the org it returns.
 */
export async function findThreadByTokenAcrossOrgs(db: Db, token: string) {
  return (await db.query.emailThreads.findFirst({ where: eq(emailThreads.token, token) })) ?? null;
}
