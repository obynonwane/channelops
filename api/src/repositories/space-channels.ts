import { inArray, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { channelSpaceAssignments } from '../db/schema.js';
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
