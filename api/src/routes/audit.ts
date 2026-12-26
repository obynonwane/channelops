import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import { listAuditEntries } from '../repositories/audit.js';
import { BAD_CURSOR_MESSAGE, MAX_CURSOR_LENGTH, PAGE_SIZE, cursorOf, pageOf, searchQuery } from '../lib/paging.js';
import { orgContext } from '../middleware/org-context.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import type { HonoEnv } from '../hono-types.js';

export const auditRoute = new Hono<HonoEnv>();

auditRoute.use(orgContext, requireOrgAdmin('Only Org Owners and Org Admins can read the audit log.'));

const auditQuery = z.object({
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
  search: searchQuery,
  spaceId: z.string().uuid().optional(),
  cursor: z.string().max(MAX_CURSOR_LENGTH).optional(),
  limit: z.coerce
    .number()
    .catch(PAGE_SIZE)
    .transform((n) => Math.min(Math.max(Math.trunc(n) || PAGE_SIZE, 1), 200)),
  offset: z.coerce.number().int().min(0).default(0),
});

auditRoute.get('/', zValidator('query', auditQuery), async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { from, to, search, limit, offset, spaceId, cursor } = c.req.valid('query');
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
