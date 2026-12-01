import { eq, and } from 'drizzle-orm';
import { spaces, spaceMembers } from '../db/index.js';
import type { Db } from '../db/index.js';

export async function listSpacesForUser(db: Db, userId: string, orgId: string) {
  const memberships = await db.query.spaceMembers.findMany({
    where: eq(spaceMembers.userId, userId),
    with: { space: true },
  });
  return memberships.map((m) => m.space).filter((s) => s.orgId === orgId && s.status === 'active');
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

/** Cross-organisation: a space by id alone. Prefer `getSpace`, which also checks the organisation. */
export async function getSpaceByIdAcrossOrgs(db: Db, id: string) {
  return db.query.spaces.findFirst({ where: eq(spaces.id, id) });
}
