import { and, eq, inArray, sql } from 'drizzle-orm';
import { audiences, connectionAudiences } from '../db/index.js';
import { countOwnedAudiences } from './audiences.js';
import type { Db, DbOrTx } from '../db/index.js';

/** The audiences a bot or app is limited to; with a Space, only that Space's copies. */
export async function audiencesOfConnection(db: DbOrTx, orgId: string, connectionId: string, spaceId?: string) {
  return db
    .select({ id: audiences.id, name: audiences.name })
    .from(connectionAudiences)
    .innerJoin(audiences, eq(audiences.id, connectionAudiences.audienceId))
    .where(
      and(
        eq(connectionAudiences.orgId, orgId),
        eq(connectionAudiences.connectionId, connectionId),
        spaceId ? eq(audiences.spaceId, spaceId) : undefined,
      ),
    );
}

const lowerName = sql<string>`lower(${audiences.name})`;

async function namesOf(db: DbOrTx, orgId: string, where: { ids?: string[]; spaceId?: string }): Promise<string[]> {
  if (where.ids?.length === 0) return [];
  const rows = await db
    .selectDistinct({ name: lowerName })
    .from(audiences)
    .where(
      and(
        eq(audiences.orgId, orgId),
        where.ids ? inArray(audiences.id, where.ids) : undefined,
        where.spaceId ? eq(audiences.spaceId, where.spaceId) : undefined,
      ),
    );
  return rows.map((r) => r.name);
}

async function copiesOfNames(db: DbOrTx, orgId: string, names: string[]): Promise<string[]> {
  if (names.length === 0) return [];
  const rows = await db
    .select({ id: audiences.id })
    .from(audiences)
    .where(and(eq(audiences.orgId, orgId), inArray(lowerName, names)));
  return rows.map((r) => r.id);
}

/**
 * Limits a bot or app to audience names: every Space's copy of each name is linked (ADR 0033). With a Space, only the
 * names that Space has are replaced, so a limit to a name that exists only in another Space stays. An empty list removes
 * the limit. Returns false when an audience is not this organisation's.
 */
export async function setConnectionAudiences(
  db: Db,
  orgId: string,
  connectionId: string,
  audienceIds: string[],
  spaceId?: string,
) {
  const ids = [...new Set(audienceIds)];
  return db.transaction(async (tx) => {
    if (ids.length > 0 && (await countOwnedAudiences(tx, orgId, ids)) !== ids.length) return false;
    const mine = and(eq(connectionAudiences.orgId, orgId), eq(connectionAudiences.connectionId, connectionId));
    if (!spaceId) {
      await tx.delete(connectionAudiences).where(mine);
    } else {
      const replaced = await copiesOfNames(tx, orgId, await namesOf(tx, orgId, { spaceId }));
      if (replaced.length > 0) {
        await tx.delete(connectionAudiences).where(and(mine, inArray(connectionAudiences.audienceId, replaced)));
      }
    }
    const linked = await copiesOfNames(tx, orgId, await namesOf(tx, orgId, { ids }));
    if (linked.length > 0) {
      await tx
        .insert(connectionAudiences)
        .values(linked.map((audienceId) => ({ orgId, connectionId, audienceId })))
        .onConflictDoNothing();
    }
    return true;
  });
}

export async function deleteAudienceLimitsOf(db: DbOrTx, orgId: string, connectionId: string) {
  await db
    .delete(connectionAudiences)
    .where(and(eq(connectionAudiences.orgId, orgId), eq(connectionAudiences.connectionId, connectionId)));
}
