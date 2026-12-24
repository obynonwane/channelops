import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { connectionBrandings } from '../db/index.js';
import type { Db, DbOrTx } from '../db/index.js';

export type ConnectionLook = { displayName: string | null; description: string | null; logoUrl: string | null };

const scope = (orgId: string, connectionId: string, spaceId: string | null) =>
  and(
    eq(connectionBrandings.orgId, orgId),
    eq(connectionBrandings.connectionId, connectionId),
    spaceId ? eq(connectionBrandings.spaceId, spaceId) : isNull(connectionBrandings.spaceId),
  );

export async function getConnectionBranding(db: DbOrTx, orgId: string, connectionId: string, spaceId: string | null) {
  return db.query.connectionBrandings.findFirst({ where: scope(orgId, connectionId, spaceId) });
}

export async function brandingsOfConnections(db: DbOrTx, orgId: string, connectionIds: string[]) {
  if (connectionIds.length === 0) return [];
  return db
    .select()
    .from(connectionBrandings)
    .where(and(eq(connectionBrandings.orgId, orgId), inArray(connectionBrandings.connectionId, connectionIds)));
}

const keep = (given: string | null | undefined, saved: string | null | undefined) =>
  given !== undefined ? given : (saved ?? null);

const DEFAULT_LOOK_TARGET = {
  target: connectionBrandings.connectionId,
  targetWhere: sql`${connectionBrandings.spaceId} is null`,
};
const SPACE_LOOK_TARGET = {
  target: [connectionBrandings.connectionId, connectionBrandings.spaceId],
  targetWhere: sql`${connectionBrandings.spaceId} is not null`,
};

/** Fields left out keep what was saved; a field sent as null is cleared. */
export async function saveConnectionBranding(
  db: Db,
  orgId: string,
  connectionId: string,
  spaceId: string | null,
  look: { [K in keyof ConnectionLook]?: ConnectionLook[K] | undefined },
) {
  await db.transaction(async (tx) => {
    const saved = await getConnectionBranding(tx, orgId, connectionId, spaceId);
    const merged = {
      displayName: keep(look.displayName, saved?.displayName),
      description: keep(look.description, saved?.description),
      logoUrl: keep(look.logoUrl, saved?.logoUrl),
    };
    await tx
      .insert(connectionBrandings)
      .values({ orgId, connectionId, spaceId, ...merged })
      .onConflictDoUpdate({
        ...(spaceId ? SPACE_LOOK_TARGET : DEFAULT_LOOK_TARGET),
        set: { ...merged, updatedAt: new Date() },
      });
  });
}

export async function deleteConnectionBranding(
  db: DbOrTx,
  orgId: string,
  connectionId: string,
  spaceId: string | null,
) {
  const removed = await db
    .delete(connectionBrandings)
    .where(scope(orgId, connectionId, spaceId))
    .returning({ id: connectionBrandings.id });
  return removed.length > 0;
}

export async function deleteBrandingsOf(db: DbOrTx, orgId: string, connectionId: string) {
  await db
    .delete(connectionBrandings)
    .where(and(eq(connectionBrandings.orgId, orgId), eq(connectionBrandings.connectionId, connectionId)));
}
