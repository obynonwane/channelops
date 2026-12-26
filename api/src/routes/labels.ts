import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { createLabel, deleteLabel, getLabel, updateLabel } from '../repositories/labels.js';
import { labelsPage } from '../services/small-lists.js';
import { orgContext } from '../middleware/org-context.js';
import { requireDrafter } from '../middleware/space-access.js';
import type { HonoEnv } from '../hono-types.js';

export const labelsRoute = new Hono<HonoEnv>();

labelsRoute.use(orgContext, async (c, next) => {
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return next();
  return requireDrafter('Only people who can write announcements can change labels.')(c, next);
});

const createSchema = z.object({
  name: z.string().min(1).max(50),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

const updateSchema = createSchema.partial();

labelsRoute.get('/', zValidator('query', pageQuery), async (c) => {
  const page = await labelsPage(getDb(), c.get('orgId'), c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ labels: items, ...rest });
});

labelsRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  try {
    const created = await createLabel(db, orgId, { name: body.name, ...(body.color && { color: body.color }) });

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

  const existing = await getLabel(db, orgId, id);
  if (!existing) return c.json({ error: 'Not found' }, 404);

  try {
    const updated = await updateLabel(db, orgId, id, {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.color !== undefined && { color: body.color }),
    });

    return c.json({ label: updated });
  } catch {
    return c.json({ error: 'Label name already exists' }, 409);
  }
});

labelsRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const deleted = await deleteLabel(db, orgId, id);

  if (!deleted) return c.json({ error: 'Not found' }, 404);
  return c.json({ deleted: true });
});
