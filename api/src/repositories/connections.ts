import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { channels, platformConnections } from '../db/index.js';
import { firstPageTotal, type PageCursor } from '../lib/paging.js';
import type { DbOrTx } from '../db/index.js';
import type { Platform } from '../types/index.js';

const HIDDEN = sql`${platformConnections.status} not in ('disconnected', 'deleted')`;

export async function listConnectionsPage(
  db: DbOrTx,
  orgId: string,
  platform: Platform | undefined,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const sortTime = sql<string>`${platformConnections.createdAt}::text`;
  const base = and(
    eq(platformConnections.orgId, orgId),
    platform ? eq(platformConnections.platform, platform) : undefined,
    HIDDEN,
  );
  const after = page.after
    ? sql`(${platformConnections.createdAt}, ${platformConnections.id}) > (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({
        id: platformConnections.id,
        platform: platformConnections.platform,
        name: platformConnections.name,
        status: platformConnections.status,
        meta: platformConnections.meta,
        sortKey: sortTime,
      })
      .from(platformConnections)
      .where(and(base, after))
      .orderBy(asc(platformConnections.createdAt), asc(platformConnections.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(platformConnections)
        .where(base),
    ),
  ]);
  return { rows, total };
}

/** Takes a deleted bot or app out of what announcements and reminders chose to send through. */
export async function clearViaConnection(db: DbOrTx, orgId: string, connectionId: string) {
  for (const table of ['announcements', 'reminder_configs']) {
    await db.execute(sql`
      update ${sql.identifier(table)} set via_connections = coalesce((
        select jsonb_object_agg(e.key, e.value) from jsonb_each(via_connections) e where e.value #>> '{}' <> ${connectionId}
      ), '{}'::jsonb)
      where org_id = ${orgId} and via_connections <> '{}'::jsonb
    `);
  }
}

export async function findActiveConnectionsByIds(db: DbOrTx, orgId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({ id: platformConnections.id, platform: platformConnections.platform, name: platformConnections.name })
    .from(platformConnections)
    .where(
      and(
        eq(platformConnections.orgId, orgId),
        inArray(platformConnections.id, ids),
        eq(platformConnections.status, 'active'),
      ),
    );
}

export async function findChannelsByIds(db: DbOrTx, orgId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({
      id: channels.id,
      name: channels.name,
      platform: channels.platform,
      platformConnectionId: channels.platformConnectionId,
    })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), inArray(channels.id, ids)));
}
