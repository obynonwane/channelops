import { eq, and, asc, ilike, isNull, ne, sql, TransactionRollbackError } from 'drizzle-orm';
import { users } from '../db/index.js';
import type { Tx } from './credit-wallets.js';
import type { Db } from '../db/index.js';
import { firstPageTotal, type PageCursor } from '../lib/paging.js';

export async function getUserOrgRole(db: Db, userId: string, orgId: string) {
  return db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { orgRole: true },
  });
}

export async function getUserTourSeen(db: Db, userId: string, orgId: string): Promise<boolean> {
  const row = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { tourSeenAt: true },
  });
  return row?.tourSeenAt != null;
}

export async function markTourSeen(db: Db, userId: string, orgId: string): Promise<void> {
  await db
    .update(users)
    .set({ tourSeenAt: new Date() })
    .where(and(eq(users.id, userId), eq(users.orgId, orgId), isNull(users.tourSeenAt)));
}

export async function markSpaceChosen(db: Db, userId: string, orgId: string): Promise<void> {
  await db
    .update(users)
    .set({ spaceChosenAt: new Date() })
    .where(and(eq(users.id, userId), eq(users.orgId, orgId), isNull(users.spaceChosenAt)));
}

export async function getSpaceChosenAt(db: Db, userId: string, orgId: string): Promise<Date | null> {
  const row = await db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { spaceChosenAt: true },
  });
  return row?.spaceChosenAt ?? null;
}

/**
 * Looks a user up by id alone, without checking an organisation. For callers that already hold an authenticated user id
 * (a session, or the authenticated request itself) and need that user's row, including the OAuth callbacks, which must
 * learn the user's organisation before any org context exists.
 */
export async function getUserById(db: Db | Tx, userId: string) {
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

export async function getApprovalAvailability(db: Db, orgId: string, userId: string) {
  return db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { approvalUnavailableUntil: true, approvalBackupUserId: true },
  });
}

export async function getUserContact(db: Db, orgId: string, userId: string) {
  return db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId)),
    columns: { id: true, name: true, email: true, deactivatedAt: true },
  });
}

/** A member of the organisation other than `exceptUserId`, if `userId` is one. */
export async function findOtherMemberId(db: Db, orgId: string, exceptUserId: string, userId: string) {
  return db.query.users.findFirst({
    where: and(eq(users.id, userId), eq(users.orgId, orgId), ne(users.id, exceptUserId)),
    columns: { id: true },
  });
}

export async function setApprovalAvailability(
  db: Db,
  orgId: string,
  userId: string,
  updates: Record<string, Date | string | null>,
) {
  await db
    .update(users)
    .set(updates)
    .where(and(eq(users.id, userId), eq(users.orgId, orgId)));
}

/** One keyset page, by name, of everyone in the organisation except one person. */
export async function listOtherMembersPage(
  db: Db,
  orgId: string,
  exceptUserId: string,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const sortName = sql<string>`lower(${users.name})`;
  const matching = and(eq(users.orgId, orgId), ne(users.id, exceptUserId), isNull(users.deactivatedAt));
  const after = page.after ? sql`(${sortName}, ${users.id}) > (${page.after.v}, ${page.after.id}::uuid)` : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, orgRole: users.orgRole, sortKey: sortName })
      .from(users)
      .where(and(matching, after))
      .orderBy(asc(sortName), asc(users.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(users)
        .where(matching),
    ),
  ]);
  return { rows, total };
}

/** Both role changes or neither; false when the roles are no longer owner and admin. */
export async function transferOrgOwnership(db: Db, orgId: string, fromUserId: string, toUserId: string) {
  try {
    await db.transaction(async (tx) => {
      const demoted = await tx
        .update(users)
        .set({ orgRole: 'org_admin' })
        .where(and(eq(users.id, fromUserId), eq(users.orgId, orgId), eq(users.orgRole, 'org_owner')))
        .returning({ id: users.id });
      const promoted = await tx
        .update(users)
        .set({ orgRole: 'org_owner' })
        .where(and(eq(users.id, toUserId), eq(users.orgId, orgId), eq(users.orgRole, 'org_admin')))
        .returning({ id: users.id });
      if (demoted.length === 0 || promoted.length === 0) tx.rollback();
    });
    return true;
  } catch (err) {
    if (err instanceof TransactionRollbackError) return false;
    throw err;
  }
}

export async function getUserInOrg(db: Db, orgId: string, userId: string) {
  return db.query.users.findFirst({ where: and(eq(users.id, userId), eq(users.orgId, orgId)) });
}

/** SCIM reads by position: `count` users from `offset` (by creation time), with how many match in all. */
export async function listOrgUsersForScim(
  db: Db,
  orgId: string,
  page: { offset: number; limit: number; email?: string | undefined },
) {
  const matching = page.email ? and(eq(users.orgId, orgId), ilike(users.email, page.email)) : eq(users.orgId, orgId);
  const [rows, [totals]] = await Promise.all([
    db
      .select()
      .from(users)
      .where(matching)
      .orderBy(asc(users.createdAt), asc(users.id))
      .limit(page.limit)
      .offset(page.offset),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(matching),
  ]);
  return { rows, total: totals?.n ?? 0 };
}

/** Cross-organisation: the user with this email in any organisation. SCIM provisioning uses it to refuse an address another organisation owns. */
export async function findUserByEmailAcrossOrgs(db: Db, email: string) {
  return db.query.users.findFirst({ where: eq(users.email, email) });
}

export async function createOrgUser(db: Db, data: { email: string; name: string; orgId: string; orgRole: null }) {
  const [row] = await db.insert(users).values(data).returning();
  return row;
}

export async function updateOrgUser(
  db: Db,
  orgId: string,
  userId: string,
  changes: Partial<typeof users.$inferInsert>,
) {
  await db
    .update(users)
    .set(changes)
    .where(and(eq(users.id, userId), eq(users.orgId, orgId)));
}
