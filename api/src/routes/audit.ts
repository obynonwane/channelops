import { Hono } from 'hono';
import { getDb } from '../database.js';
import { listAuditEntries } from '../repositories/audit.js';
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
  } = c.req.query() as {
    from?: string;
    to?: string;
    search?: string;
    limit?: string;
    offset?: string;
    spaceId?: string;
  };

  const limit = Math.min(Number(limitStr ?? 50), 200);
  const offset = Number(offsetStr ?? 0);

  const rows = await listAuditEntries(db, orgId, {
    limit,
    offset,
    ...(spaceId !== undefined && { spaceId }),
    ...(from !== undefined && { from }),
    ...(to !== undefined && { to }),
    ...(search !== undefined && { search }),
  });

  return c.json({ entries: rows, limit, offset });
});
