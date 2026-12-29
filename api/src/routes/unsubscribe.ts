import { Hono } from 'hono';
import { getDb } from '../database.js';
import { addUnsubscribeBlock } from '../repositories/block-list.js';
import { readUnsubscribeToken } from '../services/unsubscribe-token.js';
import type { HonoEnv } from '../hono-types.js';

export const unsubscribeRoute = new Hono<HonoEnv>();

/**
 * POST /api/unsubscribe/:token: public, no auth. The signed token names the address and the organisation. Both the page's
 * click and a mail client's one-click request (`List-Unsubscribe=One-Click`) land here; the body is not read.
 */
unsubscribeRoute.post('/:token', async (c) => {
  const link = readUnsubscribeToken(c.req.param('token'));
  if (!link) return c.json({ error: 'This unsubscribe link is not valid.' }, 400);
  await addUnsubscribeBlock(getDb(), link.orgId, link.email);
  return c.json({ ok: true, email: link.email });
});
