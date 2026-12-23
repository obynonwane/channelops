import type { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../../database.js';
import { BAD_CURSOR_MESSAGE, pageQuery, searchQuery } from '../../lib/paging.js';
import { orgContext } from '../../middleware/org-context.js';
import { getPlatformConnection } from '../../repositories/platform-connections.js';
import { connectionChannelsPage } from '../../services/connection-channels.js';
import type { HonoEnv } from '../../hono-types.js';

const listQuery = pageQuery.extend({ q: searchQuery });

/** The channels added under one connection, a page at a time, with search by name. */
export function addConnectedChannelsRoute(route: Hono<HonoEnv>) {
  route.get('/connections/:id/connected-channels', orgContext, zValidator('query', listQuery), async (c) => {
    const orgId = c.get('orgId');
    const connectionId = c.req.param('id');
    const db = getDb();
    if (!(await getPlatformConnection(db, connectionId, orgId))) return c.json({ error: 'Connection not found' }, 404);
    const { limit, cursor, q } = c.req.valid('query');
    const page = await connectionChannelsPage(db, orgId, connectionId, { limit, cursor, q });
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    return c.json(page);
  });
}
