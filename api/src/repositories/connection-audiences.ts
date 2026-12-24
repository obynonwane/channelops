import { and, eq } from 'drizzle-orm';
import { audiences, connectionAudiences } from '../db/index.js';
import { countOwnedAudiences } from './audiences.js';
import type { Db, DbOrTx } from '../db/index.js';

export async function audiencesOfConnection(db: DbOrTx, orgId: string, connectionId: string) {
  return db
    .select({ id: audiences.id, name: audiences.name })
    .from(connectionAudiences)
    .innerJoin(audiences, eq(audiences.id, connectionAudiences.audienceId))
    .where(and(eq(connectionAudiences.orgId, orgId), eq(connectionAudiences.connectionId, connectionId)));
}

/** An empty list removes the limit. Returns false when an audience is not this organisation's. */
export async function setConnectionAudiences(db: Db, orgId: string, connectionId: string, audienceIds: string[]) {
  const ids = [...new Set(audienceIds)];
  return db.transaction(async (tx) => {
    if (ids.length > 0 && (await countOwnedAudiences(tx, orgId, ids)) !== ids.length) return false;
    await tx
      .delete(connectionAudiences)
      .where(and(eq(connectionAudiences.orgId, orgId), eq(connectionAudiences.connectionId, connectionId)));
    if (ids.length > 0) {
      await tx.insert(connectionAudiences).values(ids.map((audienceId) => ({ orgId, connectionId, audienceId })));
    }
    return true;
  });
}

export async function deleteAudienceLimitsOf(db: DbOrTx, orgId: string, connectionId: string) {
  await db
    .delete(connectionAudiences)
    .where(and(eq(connectionAudiences.orgId, orgId), eq(connectionAudiences.connectionId, connectionId)));
}
