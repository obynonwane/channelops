import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { blockList } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const unsubscribeRoute = new Hono<HonoEnv>();

const unsubSchema = z.object({
  email: z.string().email(),
  orgId: z.string().uuid(),
});

// POST /api/unsubscribe — public, no auth; org_id comes from validated body
unsubscribeRoute.post('/', zValidator('json', unsubSchema), async (c) => {
  const { email, orgId } = c.req.valid('json');
  const db = getDb();
  // Set RLS context from the validated orgId in the request body
  try {
    await db.execute(sql`SELECT set_config('app.org_id', ${orgId}, false)`);
  } catch {
    /* non-fatal */
  }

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
