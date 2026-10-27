import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { spaces } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { checkSpaceLimit } from '../middleware/plan-limits.js';
import { listSpacesForUser, createSpace, getSpace } from '../repositories/spaces.js';
import type { HonoEnv } from '../hono-types.js';

export const spacesRoute = new Hono<HonoEnv>();

spacesRoute.use(orgContext);

spacesRoute.get('/', async c => {
  const { userId, orgId } = { userId: c.get('userId'), orgId: c.get('orgId') };
  const db = getDb();
  const items = await listSpacesForUser(db, userId, orgId);
  return c.json({ spaces: items });
});

spacesRoute.get('/:id', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  const space = await getSpace(db, id, orgId);
  if (!space) return c.json({ error: 'Not found' }, 404);
  return c.json({ space });
});

const createSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
});

spacesRoute.post('/', zValidator('json', createSchema), async c => {
  const { userId, orgId } = { userId: c.get('userId'), orgId: c.get('orgId') };
  const { name, description } = c.req.valid('json');
  const db = getDb();

  try {
    await checkSpaceLimit(db, orgId);
  } catch (err) {
    return c.json({ error: String(err) }, 402);
  }

  try {
    const space = await createSpace(db, {
      orgId, name, createdBy: userId,
      ...(description !== undefined && { description }),
    });
    return c.json({ space }, 201);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

const updateSpaceSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  approvalMode: z.boolean().optional(),
  status: z.enum(['active', 'archived']).optional(),
});

spacesRoute.patch('/:id', zValidator('json', updateSpaceSchema), async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await getSpace(db, id, orgId);
  if (!existing) return c.json({ error: 'Not found' }, 404);

  const [updated] = await db
    .update(spaces)
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.approvalMode !== undefined && { approvalMode: body.approvalMode }),
      ...(body.status !== undefined && {
        status: body.status,
        archivedAt: body.status === 'archived' ? new Date() : null,
      }),
    })
    .where(and(eq(spaces.id, id), eq(spaces.orgId, orgId)))
    .returning();

  return c.json({ space: updated });
});
