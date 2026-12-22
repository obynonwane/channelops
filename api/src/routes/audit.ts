import { Hono } from 'hono';
import { getDb } from '../database.js';
import { listAuditEntries } from '../repositories/audit.js';
import { BAD_CURSOR_MESSAGE, cursorOf, pageOf } from '../lib/paging.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const auditRoute = new Hono<HonoEnv>();

auditRoute.use(orgContext);

auditRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const {
    from,
    to,
    search,
    limit: limitStr,
    offset: offsetStr,
    spaceId,
    cursor,
  } = c.req.query() as {
    from?: string;
    to?: string;
    search?: string;
    limit?: string;
    offset?: string;
    spaceId?: string;
    cursor?: string;
  };

  const limit = Math.min(Math.max(Number(limitStr ?? 50) || 50, 1), 200);
  const offset = Number(offsetStr ?? 0);
  const after = cursorOf(cursor, 'time');
  if (after === 'bad') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);

  const rows = await listAuditEntries(db, orgId, {
    limit: limit + 1,
    offset,
    after,
    ...(spaceId !== undefined && { spaceId }),
    ...(from !== undefined && { from }),
    ...(to !== undefined && { to }),
    ...(search !== undefined && { search }),
  });

  const { items, nextCursor } = pageOf(rows, limit, (row) => row.sortKey);
  return c.json({
    entries: items.map(({ sortKey: _sortKey, ...entry }) => entry),
    limit,
    offset,
    nextCursor,
  });
});
