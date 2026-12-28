import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { callerOf, resolveSpaceScope } from '../lib/space-access.js';
import { orgContext } from '../middleware/org-context.js';
import { emailImagesPage } from '../services/small-lists.js';
import { removeImage, visibleImage, withRemoval } from '../services/email-images.js';
import type { HonoEnv } from '../hono-types.js';

export const emailImagesRoute = new Hono<HonoEnv>();
emailImagesRoute.use(orgContext);

emailImagesRoute.get(
  '/',
  zValidator('query', pageQuery.extend({ spaceId: z.string().uuid().optional() })),
  async (c) => {
    const query = c.req.valid('query');
    const db = getDb();
    const scope = await resolveSpaceScope(db, callerOf(c), query.spaceId);
    if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
    const page = await emailImagesPage(db, c.get('orgId'), scope, query);
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    const { items, ...rest } = page;
    return c.json({ images: await withRemoval(db, callerOf(c), items), ...rest });
  },
);

emailImagesRoute.delete('/:id', async (c) => {
  const db = getDb();
  const caller = callerOf(c);
  const image = await visibleImage(db, caller, c.req.param('id'));
  if (!image) return c.json({ error: 'Not found' }, 404);
  const removed = await removeImage(db, caller, image);
  return removed.ok ? c.json({ ok: true }) : c.json({ error: removed.error }, removed.status);
});
