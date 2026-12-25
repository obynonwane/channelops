import { and, eq, inArray, isNull, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { channels, channelSpaceAssignments } from '../db/schema.js';
import type { Db } from '../db/index.js';
import type { SpaceScope } from '../lib/space-access.js';

/** Restricts a channel id column to the channels assigned to the scope's Spaces. `null` scope (everything) adds no restriction. */
export function channelInScope(db: Db, channelId: AnyColumn, scope: SpaceScope): SQL | undefined {
  if (!scope) return undefined;
  if (scope.spaceIds.length === 0) return sql`false`;
  return inArray(
    channelId,
    db
      .select({ id: channelSpaceAssignments.channelId })
      .from(channelSpaceAssignments)
      .where(inArray(channelSpaceAssignments.spaceId, scope.spaceIds)),
  );
}

/** Restricts a Space id column to the scope's Spaces. `null` scope (everything) adds no restriction. */
export function spaceInScope(spaceId: AnyColumn, scope: SpaceScope): SQL | undefined {
  if (!scope) return undefined;
  return scope.spaceIds.length === 0 ? sql`false` : inArray(spaceId, scope.spaceIds);
}

/** How many of the channels are in use and placed in the Space. */
export async function countSpaceChannelsAmong(db: Db, orgId: string, spaceId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .innerJoin(channelSpaceAssignments, eq(channelSpaceAssignments.channelId, channels.id))
    .where(
      and(
        eq(channels.orgId, orgId),
        eq(channelSpaceAssignments.spaceId, spaceId),
        inArray(channels.id, ids),
        isNull(channels.removedAt),
      ),
    );
  return row?.n ?? 0;
}
