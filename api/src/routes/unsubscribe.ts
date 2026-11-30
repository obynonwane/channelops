import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { addUnsubscribeBlock } from '../repositories/block-list.js';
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
  await addUnsubscribeBlock(db, orgId, email);

  return c.json({ ok: true });
});
