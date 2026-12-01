import { eq, and, ne, sql } from 'drizzle-orm';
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

export async function countUsersInOrg(db: Db, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.orgId, orgId));
  return row?.n ?? 1;
}

/** Cross-organisation: is there a user with this email domain in any organisation other than `orgId`? */
export async function hasUserWithEmailDomainInOtherOrgsAcrossOrgs(
  db: Db,
  orgId: string,
  domain: string,
): Promise<boolean> {
  const [existing] = await db
    .select({ orgId: users.orgId })
    .from(users)
    .where(and(sql`lower(${users.email}) like ${'%@' + domain}`, ne(users.orgId, orgId)))
    .limit(1);
  return !!existing;
}
