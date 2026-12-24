import { and, asc, eq, sql } from 'drizzle-orm';
import { platformConnections } from '../db/index.js';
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
