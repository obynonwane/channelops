import { Hono } from 'hono';
import { z } from 'zod';
import { orgContext } from '../middleware/org-context.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import { getDb } from '../database.js';
import {
  addLegalHoldItem,
  createLegalHold,
  getLegalHold,
  legalHoldItemExists,
  listLegalHoldItems,
  listLegalHolds,
  releaseLegalHold,
} from '../repositories/legal-holds.js';
import type { HonoEnv } from '../hono-types.js';

export const legalHoldRoute = new Hono<HonoEnv>();

legalHoldRoute.use(orgContext, requireOrgAdmin('Only Org Owners and Org Admins can use legal holds.'));

// GET /api/legal-holds
legalHoldRoute.get('/', async (c) => {
  const { orgId } = c.var;
  const db = getDb();
  try {
    const rows = await listLegalHolds(db, orgId);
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
    const hold = await createLegalHold(db, {
      orgId,
      createdBy: userId,
      name: parsed.data.name,
      description: parsed.data.description,
      holdFrom: parsed.data.holdFrom ? new Date(parsed.data.holdFrom) : undefined,
      holdTo: parsed.data.holdTo ? new Date(parsed.data.holdTo) : undefined,
    });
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
    const hold = await getLegalHold(db, orgId, id);
    if (!hold) return c.json({ error: 'Legal hold not found' }, 404);
    await releaseLegalHold(db, orgId, id, userId);
    return c.body(null, 204);
  } catch {
    return c.json({ error: 'Failed to release legal hold' }, 500);
  }
});

// POST /api/legal-holds/:id/items
legalHoldRoute.post('/:id/items', async (c) => {
  const { orgId, orgRole } = c.var;
  if (orgRole !== 'org_owner' && orgRole !== 'org_admin') {
    return c.json({ error: 'Only org owners and admins can add items to a legal hold' }, 403);
  }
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
    const item = { itemType: parsed.data.itemType, itemId: parsed.data.itemId };
    if (!(await legalHoldItemExists(db, orgId, item))) return c.json({ error: 'Item not found' }, 404);
    if (!(await addLegalHoldItem(db, orgId, id, item)))
      return c.json({ error: 'Legal hold not found or inactive' }, 404);
    return c.json({ added: true }, 201);
  } catch (err) {
    console.error('Failed to add item to legal hold:', err instanceof Error ? err.message : 'unknown error');
    return c.json({ error: 'Failed to add item to legal hold' }, 500);
  }
});

// GET /api/legal-holds/:id/items
legalHoldRoute.get('/:id/items', async (c) => {
  const { orgId } = c.var;
  const { id } = c.req.param();
  const db = getDb();
  try {
    const hold = await getLegalHold(db, orgId, id);
    if (!hold) return c.json({ error: 'Legal hold not found' }, 404);
    const items = await listLegalHoldItems(db, id);
    return c.json({ data: items });
  } catch {
    return c.json({ error: 'Failed to load legal hold items' }, 500);
  }
});
