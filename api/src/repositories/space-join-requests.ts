import { and, asc, desc, eq, inArray, isNull, ne, notExists, or, sql } from 'drizzle-orm';
import { spaceJoinRequests, spaceMembers, spaces, users } from '../db/index.js';
import type { Db, DbOrTx } from '../db/index.js';

export async function getPendingRequest(db: Db, orgId: string, spaceId: string, userId: string) {
  return db.query.spaceJoinRequests.findFirst({
    where: and(
      eq(spaceJoinRequests.orgId, orgId),
      eq(spaceJoinRequests.spaceId, spaceId),
      eq(spaceJoinRequests.userId, userId),
      eq(spaceJoinRequests.status, 'pending'),
    ),
  });
}

/** The person's most recent request for the Space, whatever happened to it. */
export async function getLatestRequest(db: Db, orgId: string, spaceId: string, userId: string) {
  return db.query.spaceJoinRequests.findFirst({
    where: and(
      eq(spaceJoinRequests.orgId, orgId),
      eq(spaceJoinRequests.spaceId, spaceId),
      eq(spaceJoinRequests.userId, userId),
    ),
    orderBy: desc(spaceJoinRequests.createdAt),
  });
}

/** Returns undefined when another request for the same person and Space is already waiting. */
export async function createRequest(db: Db, data: { orgId: string; spaceId: string; userId: string }) {
  const [row] = await db.insert(spaceJoinRequests).values(data).onConflictDoNothing().returning();
  return row;
}

/** Moves the notice time forward only if nobody else did first, so one caller sends the emails. */
export async function markNotified(db: Db, orgId: string, id: string, previous: Date, at: Date): Promise<boolean> {
  const rows = await db
    .update(spaceJoinRequests)
    .set({ lastNotifiedAt: at })
    .where(
      and(
        eq(spaceJoinRequests.id, id),
        eq(spaceJoinRequests.orgId, orgId),
        eq(spaceJoinRequests.lastNotifiedAt, previous),
      ),
    )
    .returning({ id: spaceJoinRequests.id });
  return rows.length > 0;
}

export async function addMemberIfMissing(
  db: DbOrTx,
  data: { spaceId: string; userId: string; role: string; addedBy: string },
) {
  await db.insert(spaceMembers).values(data).onConflictDoNothing();
}

export async function withdrawRequest(db: Db, orgId: string, spaceId: string, userId: string): Promise<boolean> {
  const rows = await db
    .update(spaceJoinRequests)
    .set({ status: 'withdrawn', decidedAt: new Date() })
    .where(
      and(
        eq(spaceJoinRequests.orgId, orgId),
        eq(spaceJoinRequests.spaceId, spaceId),
        eq(spaceJoinRequests.userId, userId),
        eq(spaceJoinRequests.status, 'pending'),
      ),
    )
    .returning({ id: spaceJoinRequests.id });
  return rows.length > 0;
}

export async function getRequestInSpace(db: Db, orgId: string, spaceId: string, id: string) {
  return db.query.spaceJoinRequests.findFirst({
    where: and(
      eq(spaceJoinRequests.id, id),
      eq(spaceJoinRequests.orgId, orgId),
      eq(spaceJoinRequests.spaceId, spaceId),
    ),
  });
}

/** Closes a waiting request. Returns false when it was no longer waiting. */
export async function closeRequest(
  db: DbOrTx,
  orgId: string,
  id: string,
  decision: { status: 'approved' | 'declined'; decidedBy: string; grantedRole?: string },
): Promise<boolean> {
  const rows = await db
    .update(spaceJoinRequests)
    .set({
      status: decision.status,
      decidedBy: decision.decidedBy,
      decidedAt: new Date(),
      ...(decision.grantedRole !== undefined && { grantedRole: decision.grantedRole }),
    })
    .where(
      and(eq(spaceJoinRequests.id, id), eq(spaceJoinRequests.orgId, orgId), eq(spaceJoinRequests.status, 'pending')),
    )
    .returning({ id: spaceJoinRequests.id });
  return rows.length > 0;
}

/** Waiting requests, oldest first, for the given Spaces (`null` means every Space in the organisation). */
export async function listPendingRequests(db: Db, orgId: string, spaceIds: string[] | null) {
  if (spaceIds && spaceIds.length === 0) return [];
  return db
    .select({
      id: spaceJoinRequests.id,
      spaceId: spaceJoinRequests.spaceId,
      spaceName: spaces.name,
      userId: spaceJoinRequests.userId,
      name: users.name,
      createdAt: spaceJoinRequests.createdAt,
      lastNotifiedAt: spaceJoinRequests.lastNotifiedAt,
    })
    .from(spaceJoinRequests)
    .innerJoin(spaces, eq(spaces.id, spaceJoinRequests.spaceId))
    .innerJoin(users, eq(users.id, spaceJoinRequests.userId))
    .where(
      and(
        eq(spaceJoinRequests.orgId, orgId),
        eq(spaceJoinRequests.status, 'pending'),
        isNull(users.deactivatedAt),
        notExists(
          db
            .select({ one: sql`1` })
            .from(spaceMembers)
            .where(
              and(
                eq(spaceMembers.spaceId, spaceJoinRequests.spaceId),
                eq(spaceMembers.userId, spaceJoinRequests.userId),
              ),
            ),
        ),
        ...(spaceIds ? [inArray(spaceJoinRequests.spaceId, spaceIds)] : []),
      ),
    )
    .orderBy(asc(spaceJoinRequests.createdAt));
}

export async function listMyPendingRequests(db: Db, orgId: string, userId: string) {
  return db
    .select({
      id: spaceJoinRequests.id,
      spaceId: spaceJoinRequests.spaceId,
      status: spaceJoinRequests.status,
      lastNotifiedAt: spaceJoinRequests.lastNotifiedAt,
    })
    .from(spaceJoinRequests)
    .where(
      and(
        eq(spaceJoinRequests.orgId, orgId),
        eq(spaceJoinRequests.userId, userId),
        eq(spaceJoinRequests.status, 'pending'),
      ),
    );
}

/** The people who may decide a request: the Space's admins and operators and the organisation's owners and admins, each once. */
export async function listDeciders(db: Db, orgId: string, spaceId: string) {
  const adminIds = db
    .select({ id: spaceMembers.userId })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), inArray(spaceMembers.role, ['space_admin', 'space_operator'])));
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(
      and(
        eq(users.orgId, orgId),
        isNull(users.deactivatedAt),
        or(inArray(users.orgRole, ['org_owner', 'org_admin']), inArray(users.id, adminIds)),
      ),
    );
}

/** Names and roles of a Space's people, admins first. No email addresses. */
export async function listSpacePeople(db: Db, orgId: string, spaceId: string) {
  return db
    .select({ name: users.name, role: spaceMembers.role })
    .from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId))
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(users.orgId, orgId), isNull(users.deactivatedAt)))
    .orderBy(
      sql`case ${spaceMembers.role} when 'space_admin' then 0 when 'space_operator' then 1 when 'space_drafter' then 2 else 3 end`,
      asc(users.name),
    );
}

/** Per Space of the organisation: how many people it has and the names of its admins. */
export async function summariseSpaces(db: Db, orgId: string, spaceIds: string[]) {
  if (spaceIds.length === 0) return new Map<string, { memberCount: number; admins: string[] }>();
  const rows = await db
    .select({ spaceId: spaceMembers.spaceId, role: spaceMembers.role, name: users.name })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .innerJoin(users, eq(users.id, spaceMembers.userId))
    .where(and(eq(spaces.orgId, orgId), inArray(spaces.id, spaceIds), isNull(users.deactivatedAt)))
    .orderBy(desc(spaceMembers.role), asc(users.name));
  const bySpace = new Map<string, { memberCount: number; admins: string[] }>();
  for (const r of rows) {
    const entry = bySpace.get(r.spaceId) ?? { memberCount: 0, admins: [] };
    entry.memberCount += 1;
    if (r.role === 'space_admin') entry.admins.push(r.name);
    bySpace.set(r.spaceId, entry);
  }
  return bySpace;
}

/** For each Space the person is in, the name of whoever added them, left out when they added themselves. */
export async function listAdderNames(db: Db, orgId: string, userId: string, spaceIds: string[]) {
  if (spaceIds.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ spaceId: spaceMembers.spaceId, name: users.name })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .innerJoin(users, eq(users.id, spaceMembers.addedBy))
    .where(
      and(
        eq(spaces.orgId, orgId),
        inArray(spaces.id, spaceIds),
        eq(spaceMembers.userId, userId),
        ne(spaceMembers.addedBy, userId),
      ),
    );
  return new Map(rows.map((r) => [r.spaceId, r.name]));
}
