import { and, eq, inArray, isNull } from 'drizzle-orm';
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

export async function saveConnectionBranding(
  db: Db,
  orgId: string,
  connectionId: string,
  spaceId: string | null,
  look: ConnectionLook,
) {
  await db.transaction(async (tx) => {
    const existing = await getConnectionBranding(tx, orgId, connectionId, spaceId);
    if (existing) {
      await tx
        .update(connectionBrandings)
        .set({ ...look, updatedAt: new Date() })
        .where(eq(connectionBrandings.id, existing.id));
    } else {
      await tx.insert(connectionBrandings).values({ orgId, connectionId, spaceId, ...look });
    }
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
