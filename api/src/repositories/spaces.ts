import { eq, and, ne, asc, isNull, notExists, sql } from 'drizzle-orm';
import { spaces, spaceMembers, users } from '../db/index.js';
import type { Db } from '../db/index.js';
import { firstPageTotal, type PageCursor } from '../lib/paging.js';

type Page = { limit: number; after?: PageCursor | undefined; skipTotal?: boolean };

/** One keyset page of the active Spaces a person belongs to, oldest first, with their role in each. */
export async function listSpacesForUserPage(db: Db, userId: string, orgId: string, page: Page) {
  const matching = and(eq(spaceMembers.userId, userId), eq(spaces.orgId, orgId), eq(spaces.status, 'active'));
  const after = page.after
    ? sql`(${spaces.createdAt}, ${spaces.id}) > (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ space: spaces, myRole: spaceMembers.role, sortKey: sql<string>`${spaces.createdAt}::text` })
      .from(spaceMembers)
      .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
      .where(and(matching, after))
      .orderBy(asc(spaces.createdAt), asc(spaces.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(spaceMembers)
        .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
        .where(matching),
    ),
  ]);
  return { rows: rows.map(({ space, myRole, sortKey }) => ({ ...space, myRole, sortKey })), total };
}

export async function countSpacesForUser(db: Db, userId: string, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(and(eq(spaceMembers.userId, userId), eq(spaces.orgId, orgId), eq(spaces.status, 'active')));
  return row?.n ?? 0;
}

export async function isInActiveSpace(db: Db, userId: string, orgId: string, spaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: spaces.id })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(
      and(
        eq(spaceMembers.userId, userId),
        eq(spaces.orgId, orgId),
        eq(spaces.status, 'active'),
        eq(spaces.id, spaceId),
      ),
    )
    .limit(1);
  return !!row;
}

export async function getSpace(db: Db, id: string, orgId: string) {
  return db.query.spaces.findFirst({
    where: and(eq(spaces.id, id), eq(spaces.orgId, orgId)),
  });
}

export async function createSpace(
  db: Db,
  data: { orgId: string; name: string; description?: string; createdBy: string },
) {
  const [row] = await db
    .insert(spaces)
    .values({
      orgId: data.orgId,
      name: data.name,
      ...(data.description !== undefined && { description: data.description }),
      createdBy: data.createdBy,
    })
    .returning();
  if (!row) throw new Error('insert returned no rows');

  // Make creator a space_admin
  await db.insert(spaceMembers).values({
    spaceId: row.id,
    userId: data.createdBy,
    role: 'space_admin',
    addedBy: data.createdBy,
  });

  return row;
}

/** One keyset page of the organisation's active Spaces, oldest first. */
export async function listActiveSpacesPage(db: Db, orgId: string, page: Page) {
  const matching = and(eq(spaces.orgId, orgId), eq(spaces.status, 'active'));
  const after = page.after
    ? sql`(${spaces.createdAt}, ${spaces.id}) > (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ space: spaces, sortKey: sql<string>`${spaces.createdAt}::text` })
      .from(spaces)
      .where(and(matching, after))
      .orderBy(asc(spaces.createdAt), asc(spaces.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(spaces)
        .where(matching),
    ),
  ]);
  return { rows: rows.map(({ space, sortKey }) => ({ ...space, sortKey })), total };
}

export async function countActiveSpaces(db: Db, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(spaces)
    .where(and(eq(spaces.orgId, orgId), eq(spaces.status, 'active')));
  return row?.n ?? 0;
}

export async function getActiveSpace(db: Db, orgId: string, id: string) {
  return db.query.spaces.findFirst({
    where: and(eq(spaces.id, id), eq(spaces.orgId, orgId), eq(spaces.status, 'active')),
  });
}

export async function countNonArchivedSpaces(db: Db, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(spaces)
    .where(and(eq(spaces.orgId, orgId), ne(spaces.status, 'archived')));
  return row?.n ?? 0;
}

/** Spaces that are not archived (id and name only). */
export async function listNonArchivedSpaces(db: Db, orgId: string) {
  return db.query.spaces.findMany({
    where: and(eq(spaces.orgId, orgId), ne(spaces.status, 'archived')),
    columns: { id: true, name: true },
  });
}

/** The organisation's only active Space, or undefined when it has none or several. */
export async function onlyActiveSpaceId(db: Db, orgId: string): Promise<string | undefined> {
  const active = await db
    .select({ id: spaces.id })
    .from(spaces)
    .where(and(eq(spaces.orgId, orgId), eq(spaces.status, 'active')))
    .limit(2);
  return active.length === 1 ? active[0]?.id : undefined;
}

export async function oldestActiveSpaceId(db: Db, orgId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ id: spaces.id })
    .from(spaces)
    .where(and(eq(spaces.orgId, orgId), eq(spaces.status, 'active')))
    .orderBy(asc(spaces.createdAt), asc(spaces.id))
    .limit(1);
  return row?.id;
}

export type SpaceChanges = Partial<typeof spaces.$inferInsert>;

export async function updateSpace(db: Db, orgId: string, id: string, changes: SpaceChanges) {
  const [updated] = await db
    .update(spaces)
    .set(changes)
    .where(and(eq(spaces.id, id), eq(spaces.orgId, orgId)))
    .returning();
  return updated;
}

/** Saves approval settings and returns just those columns. */
export async function updateSpaceApprovalSettings(db: Db, orgId: string, id: string, updates: Record<string, unknown>) {
  const [updated] = await db
    .update(spaces)
    .set(updates)
    .where(and(eq(spaces.id, id), eq(spaces.orgId, orgId)))
    .returning({
      approvalMode: spaces.approvalMode,
      approvalQuorum: spaces.approvalQuorum,
      approvalDesignated: spaces.approvalDesignated,
    });
  return updated;
}

// Space members have no organisation column: callers check the space's organisation first.

export async function listUserSpaceIds(db: Db, userId: string) {
  return db.query.spaceMembers.findMany({
    where: eq(spaceMembers.userId, userId),
    columns: { spaceId: true, role: true },
  });
}

/** One keyset page of a Space's people by name, with the name and address of each. */
export async function listSpaceMembersPage(db: Db, orgId: string, spaceId: string, page: Page) {
  const sortName = sql<string>`lower(${users.name})`;
  const matching = and(eq(spaceMembers.spaceId, spaceId), eq(users.orgId, orgId));
  const after = page.after ? sql`(${sortName}, ${users.id}) > (${page.after.v}, ${page.after.id}::uuid)` : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({
        id: users.id,
        userId: users.id,
        name: users.name,
        email: users.email,
        role: spaceMembers.role,
        addedAt: spaceMembers.addedAt,
        sortKey: sortName,
      })
      .from(spaceMembers)
      .innerJoin(users, eq(users.id, spaceMembers.userId))
      .where(and(matching, after))
      .orderBy(asc(sortName), asc(users.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(spaceMembers)
        .innerJoin(users, eq(users.id, spaceMembers.userId))
        .where(matching),
    ),
  ]);
  return { rows, total };
}

export async function getSpaceMember(db: Db, spaceId: string, userId: string) {
  return db.query.spaceMembers.findFirst({
    where: and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)),
  });
}

/** One keyset page, by name, of the organisation's people who are not members of the space. */
export async function listNonMembersPage(db: Db, orgId: string, spaceId: string, page: Page) {
  const sortName = sql<string>`lower(${users.name})`;
  const matching = and(
    eq(users.orgId, orgId),
    isNull(users.deactivatedAt),
    notExists(
      db
        .select({ id: spaceMembers.id })
        .from(spaceMembers)
        .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, users.id))),
    ),
  );
  const after = page.after ? sql`(${sortName}, ${users.id}) > (${page.after.v}, ${page.after.id}::uuid)` : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, sortKey: sortName })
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

/** Adds the user to the space with `role`; already being a member is not an error. */
export async function joinSpace(db: Db, spaceId: string, userId: string, role: 'space_viewer' | 'space_admin') {
  await db.insert(spaceMembers).values({ spaceId, userId, role, addedBy: userId }).onConflictDoNothing();
}

export async function createSpaceMember(
  db: Db,
  data: { spaceId: string; userId: string; role: string; addedBy: string },
) {
  const [member] = await db.insert(spaceMembers).values(data).returning();
  return member;
}

export async function updateSpaceMemberRole(db: Db, spaceId: string, userId: string, role: string) {
  const [updated] = await db
    .update(spaceMembers)
    .set({ role })
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)))
    .returning();
  return updated;
}

export async function removeSpaceMember(db: Db, spaceId: string, userId: string) {
  await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)));
}

export async function spaceExistsInOrg(db: Db, orgId: string, id: string): Promise<boolean> {
  const space = await db.query.spaces.findFirst({ where: and(eq(spaces.id, id), eq(spaces.orgId, orgId)) });
  return !!space;
}
