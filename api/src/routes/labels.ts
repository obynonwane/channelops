import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { labels } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const labelsRoute = new Hono<HonoEnv>();

labelsRoute.use(orgContext);

const createSchema = z.object({
  name: z.string().min(1).max(50),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

const updateSchema = createSchema.partial();

labelsRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const rows = await db.select().from(labels).where(eq(labels.orgId, orgId)).orderBy(labels.name);

  return c.json({ labels: rows });
});

labelsRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  try {
    const [created] = await db
      .insert(labels)
      .values({
        orgId,
        name: body.name,
        ...(body.color && { color: body.color }),
      })
      .returning();

    if (!created) return c.json({ error: 'Failed to create label' }, 500);
    return c.json({ label: created }, 201);
  } catch {
    return c.json({ error: 'Label name already exists' }, 409);
  }
});

labelsRoute.patch('/:id', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.labels.findFirst({
    where: and(eq(labels.id, id), eq(labels.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  try {
    const [updated] = await db
      .update(labels)
      .set({
        ...(body.name !== undefined && { name: body.name }),
        ...(body.color !== undefined && { color: body.color }),
      })
      .where(and(eq(labels.id, id), eq(labels.orgId, orgId)))
      .returning();

    return c.json({ label: updated });
  } catch {
    return c.json({ error: 'Label name already exists' }, 409);
  }
});

labelsRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const deleted = await db
    .delete(labels)
    .where(and(eq(labels.id, id), eq(labels.orgId, orgId)))
    .returning();

  if (deleted.length === 0) return c.json({ error: 'Not found' }, 404);
  return c.json({ deleted: true });
});
