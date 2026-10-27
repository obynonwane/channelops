import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { blockList } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const suppressionRoute = new Hono<HonoEnv>();

suppressionRoute.use(orgContext);

suppressionRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();
  const rows = await db
    .select()
    .from(blockList)
    .where(eq(blockList.orgId, orgId))
    .orderBy(blockList.createdAt);

  return c.json({ items: rows });
});

const addSchema = z.object({
  identifier: z.string().min(1),
  platform: z.string().optional(),
  reason: z.enum(['unsubscribe', 'bounce', 'manual', 'stop']).optional(),
});

suppressionRoute.post('/', zValidator('json', addSchema), async c => {
  const orgId = c.get('orgId');
  const { identifier, platform, reason } = c.req.valid('json');
  const db = getDb();

  const [created] = await db
    .insert(blockList)
    .values({
      orgId,
      identifier,
      ...(platform !== undefined && { platform }),
      ...(reason !== undefined && { reason }),
    })
    .onConflictDoNothing()
    .returning();

  if (!created) {
    return c.json({ error: 'This identifier is already blocked on the selected platform.' }, 409);
  }

  return c.json({ item: created }, 201);
});

suppressionRoute.delete('/:id', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const deleted = await db
    .delete(blockList)
    .where(and(eq(blockList.id, id), eq(blockList.orgId, orgId)))
    .returning();

  if (deleted.length === 0) return c.json({ error: 'Not found' }, 404);
  return c.json({ removed: true });
});
