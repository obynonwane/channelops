import { eq, and } from 'drizzle-orm';
import { users } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function getUserOrgRole(db: Db, userId: string, orgId: string) {
  return db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { orgRole: true },
  });
}

/**
 * Looks a user up by id alone. Only for the OAuth callbacks, which have a session user id and need to learn
 * which organisation that user belongs to before any org context exists.
 */
export async function getUserById(db: Db, userId: string) {
  return db.query.users.findFirst({ where: eq(users.id, userId) });
}
