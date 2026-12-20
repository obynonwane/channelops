import { eq, and, ne, asc, sql } from 'drizzle-orm';
import { spaces, spaceMembers, users } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listSpacesForUser(db: Db, userId: string, orgId: string) {
  const memberships = await db.query.spaceMembers.findMany({
    where: eq(spaceMembers.userId, userId),
    with: { space: true },
  });
  return memberships
    .filter((m) => m.space.orgId === orgId && m.space.status === 'active')
    .map((m) => ({ ...m.space, myRole: m.role }));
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

export async function listActiveSpaces(db: Db, orgId: string) {
  return db.query.spaces.findMany({
    where: and(eq(spaces.orgId, orgId), eq(spaces.status, 'active')),
    orderBy: asc(spaces.createdAt),
  });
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

/** Spaces that are not archived (id and name only). */
export async function listNonArchivedSpaces(db: Db, orgId: string) {
  return db.query.spaces.findMany({
    where: and(eq(spaces.orgId, orgId), ne(spaces.status, 'archived')),
    columns: { id: true, name: true },
  });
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

export async function listSpaceMembers(db: Db, spaceId: string) {
  return db.query.spaceMembers.findMany({ where: eq(spaceMembers.spaceId, spaceId) });
}

export async function getSpaceMember(db: Db, spaceId: string, userId: string) {
  return db.query.spaceMembers.findFirst({
    where: and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)),
  });
}

/** The organisation's people who are not members of the space. */
export async function listNonMembers(db: Db, orgId: string, spaceId: string) {
  const members = await listSpaceMembers(db, spaceId);
  const inSpace = new Set(members.map((m) => m.userId));
  const everyone = await db.query.users.findMany({ where: eq(users.orgId, orgId) });
  return everyone.filter((u) => !inSpace.has(u.id));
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
