import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { addBlockedIdentifier, removeBlockedIdentifier } from '../repositories/block-list.js';
import { BAD_CURSOR_MESSAGE, pageQuery, searchQuery } from '../lib/paging.js';
import { blockedPage } from '../services/block-list-page.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const suppressionRoute = new Hono<HonoEnv>();

suppressionRoute.use(orgContext);

const listQuery = pageQuery.extend({
  q: searchQuery,
  reason: z.enum(['unsubscribe', 'bounce', 'manual', 'stop']).optional(),
});

// List blocked identifiers one page at a time, newest first.
suppressionRoute.get('/', zValidator('query', listQuery), async (c) => {
  const { limit, cursor, ...filter } = c.req.valid('query');
  const page = await blockedPage(getDb(), c.get('orgId'), filter, { limit, cursor });
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  return c.json(page);
});

const addSchema = z.object({
  identifier: z.string().min(1),
  platform: z.string().optional(),
  reason: z.enum(['unsubscribe', 'bounce', 'manual', 'stop']).optional(),
});

suppressionRoute.post('/', zValidator('json', addSchema), async (c) => {
  const orgId = c.get('orgId');
  const { identifier, platform, reason } = c.req.valid('json');
  const db = getDb();

  const created = await addBlockedIdentifier(db, orgId, {
    identifier,
    ...(platform !== undefined && { platform }),
    ...(reason !== undefined && { reason }),
  });

  if (!created) {
    return c.json({ error: 'This identifier is already blocked on the selected platform.' }, 409);
  }

  return c.json({ item: created }, 201);
});

suppressionRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const removed = await removeBlockedIdentifier(db, orgId, id);

  if (!removed) return c.json({ error: 'Not found' }, 404);
  return c.json({ removed: true });
});
