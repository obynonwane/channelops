import { Hono } from 'hono';
import { z } from 'zod';
import { eq, and, desc, sql } from 'drizzle-orm';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import { legalHolds, legalHoldItems } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const legalHoldRoute = new Hono<HonoEnv>();

legalHoldRoute.use(orgContext);

// GET /api/legal-holds
legalHoldRoute.get('/', async (c) => {
  const { orgId } = c.var;
  const db = getDb();
  try {
    const rows = await db
      .select()
      .from(legalHolds)
      .where(eq(legalHolds.orgId, orgId))
      .orderBy(desc(legalHolds.createdAt));
    return c.json({ data: rows });
  } catch {
    return c.json({ error: 'Failed to load legal holds' }, 500);
  }
});

// POST /api/legal-holds
legalHoldRoute.post('/', async (c) => {
  const { orgId, userId, orgRole } = c.var;
  if (orgRole !== 'org_owner' && orgRole !== 'org_admin') {
    return c.json({ error: 'Only org owners and admins can create legal holds' }, 403);
  }
  const body = await c.req.json<unknown>();
  const schema = z.object({
    name: z.string().min(1).max(200),
    description: z.string().max(1000).optional(),
    holdFrom: z.string().datetime().optional(),
    holdTo: z.string().datetime().optional(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const db = getDb();
  try {
    const [hold] = await db
      .insert(legalHolds)
      .values({
        orgId,
        createdBy: userId,
        name: parsed.data.name,
        description: parsed.data.description,
        holdFrom: parsed.data.holdFrom ? new Date(parsed.data.holdFrom) : undefined,
        holdTo: parsed.data.holdTo ? new Date(parsed.data.holdTo) : undefined,
      })
      .returning();
    return c.json(hold, 201);
  } catch {
    return c.json({ error: 'Failed to create legal hold' }, 500);
  }
});

// DELETE /api/legal-holds/:id — release hold
legalHoldRoute.delete('/:id', async (c) => {
  const { orgId, userId, orgRole } = c.var;
  if (orgRole !== 'org_owner') {
    return c.json({ error: 'Only org owners can release legal holds' }, 403);
  }
  const { id } = c.req.param();
  const db = getDb();
  try {
    const hold = await db.query.legalHolds.findFirst({
      where: and(eq(legalHolds.id, id), eq(legalHolds.orgId, orgId)),
    });
    if (!hold) return c.json({ error: 'Legal hold not found' }, 404);
    await db
      .update(legalHolds)
      .set({
        active: false,
        releasedAt: new Date(),
        releasedBy: userId,
      })
      .where(eq(legalHolds.id, id));
    return c.body(null, 204);
  } catch {
    return c.json({ error: 'Failed to release legal hold' }, 500);
  }
});

// POST /api/legal-holds/:id/items
legalHoldRoute.post('/:id/items', async (c) => {
  const { orgId } = c.var;
  const { id } = c.req.param();
  const body = await c.req.json<unknown>();
  const schema = z.object({
    itemType: z.enum(['announcement', 'conversation', 'partner']),
    itemId: z.string().uuid(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const db = getDb();
  try {
    const hold = await db.query.legalHolds.findFirst({
      where: and(eq(legalHolds.id, id), eq(legalHolds.orgId, orgId), eq(legalHolds.active, true)),
    });
    if (!hold) return c.json({ error: 'Legal hold not found or inactive' }, 404);
    await db
      .insert(legalHoldItems)
      .values({
        holdId: id,
        itemType: parsed.data.itemType,
        itemId: parsed.data.itemId,
      })
      .onConflictDoNothing();
    // Update record count
    await db
      .update(legalHolds)
      .set({
        recordCount: sql`record_count + 1`,
      })
      .where(eq(legalHolds.id, id));
    return c.json({ added: true }, 201);
  } catch {
    return c.json({ error: 'Failed to add item to legal hold' }, 500);
  }
});

// GET /api/legal-holds/:id/items
legalHoldRoute.get('/:id/items', async (c) => {
  const { orgId } = c.var;
  const { id } = c.req.param();
  const db = getDb();
  try {
    const hold = await db.query.legalHolds.findFirst({
      where: and(eq(legalHolds.id, id), eq(legalHolds.orgId, orgId)),
    });
    if (!hold) return c.json({ error: 'Legal hold not found' }, 404);
    const items = await db.select().from(legalHoldItems).where(eq(legalHoldItems.holdId, id));
    return c.json({ data: items });
  } catch {
    return c.json({ error: 'Failed to load legal hold items' }, 500);
  }
});
