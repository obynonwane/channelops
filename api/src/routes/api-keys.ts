import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { randomBytes, createHash } from 'crypto';
import { getDb } from '../database.js';
import { apiKeys } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const apiKeysRoute = new Hono<HonoEnv>();

apiKeysRoute.use(orgContext);

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

// GET /api/api-keys
apiKeysRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const rows = await db.select().from(apiKeys).where(eq(apiKeys.orgId, orgId)).orderBy(apiKeys.createdAt);

  return c.json({
    keys: rows.map((k) => ({
      id: k.id,
      name: k.name,
      scopes: k.scopes,
      keyPreview: k.keyPreview,
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
    })),
  });
});

const createSchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.string()).min(1),
});

// POST /api/api-keys
apiKeysRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const { name, scopes } = c.req.valid('json');
  const db = getDb();

  const rawKey = `co_${randomBytes(32).toString('hex')}`;
  const keyHash = hashKey(rawKey);
  const keyPreview = `...${rawKey.slice(-4)}`;

  const [created] = await db
    .insert(apiKeys)
    .values({
      orgId,
      createdBy: userId,
      name,
      scopes,
      keyHash,
      keyPreview,
    })
    .returning();

  if (!created) return c.json({ error: 'Failed to create key' }, 500);

  return c.json(
    {
      key: rawKey,
      id: created.id,
      name: created.name,
      scopes: created.scopes,
      keyPreview: created.keyPreview,
      createdAt: created.createdAt.toISOString(),
    },
    201,
  );
});

// DELETE /api/api-keys/:id
apiKeysRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const deleted = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.id, id), eq(apiKeys.orgId, orgId)))
    .returning();

  if (deleted.length === 0) return c.json({ error: 'Key not found' }, 404);
  return c.json({ ok: true });
});
