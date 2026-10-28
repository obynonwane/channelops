import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { blockList } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const unsubscribeRoute = new Hono<HonoEnv>();

const unsubSchema = z.object({
  email: z.string().email(),
  orgId: z.string().uuid(),
});

// POST /api/unsubscribe — public, no auth
unsubscribeRoute.post('/', zValidator('json', unsubSchema), async c => {
  const { email, orgId } = c.req.valid('json');
  const db = getDb();

  // Upsert into block_list (ignore if already blocked)
  await db
    .insert(blockList)
    .values({
      orgId,
      identifier: email,
      platform: 'email',
      reason: 'unsubscribe',
    })
    .onConflictDoNothing();

  return c.json({ ok: true });
});
