import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcementAcks } from '../db/index.js';

export const ackRoute = new Hono();

// Ack routes are public token-validated endpoints — bypass RLS (app-level token validation is the gate)
ackRoute.use('*', async (c, next) => {
  const db = getDb();
  try { await db.execute(sql`SELECT set_config('app.admin_bypass', 'true', false)`); } catch { /* non-fatal */ }
  await next();
  try { await db.execute(sql`SELECT set_config('app.admin_bypass', 'false', false)`); } catch { /* non-fatal */ }
});

// GET /ack/:token — one-click email ack
ackRoute.get('/:token', async c => {
  const token = c.req.param('token');
  const db = getDb();

  const ack = await db.query.announcementAcks.findFirst({
    where: eq(announcementAcks.ackToken, token),
  });

  if (!ack) {
    return c.html('<html><body style="font-family:sans-serif;max-width:480px;margin:60px auto;text-align:center"><h2>Link not found</h2><p>This confirmation link is invalid or has expired.</p></body></html>', 404);
  }

  if (ack.status === 'acknowledged') {
    return c.html('<html><body style="font-family:sans-serif;max-width:480px;margin:60px auto;text-align:center"><h2>Already confirmed ✓</h2><p>Your confirmation was already recorded. Thank you.</p></body></html>');
  }

  await db
    .update(announcementAcks)
    .set({ status: 'acknowledged', acknowledgedAt: new Date(), platform: 'email' })
    .where(eq(announcementAcks.ackToken, token));

  return c.html('<html><body style="font-family:sans-serif;max-width:480px;margin:60px auto;text-align:center"><h2>Confirmed ✓</h2><p>Thank you — your confirmation has been received.</p><p style="color:#666;font-size:14px">You can close this tab.</p></body></html>');
});

const extendSchema = z.object({
  token: z.string().min(1),
  note: z.string().max(500).optional(),
});

// POST /ack/extend — "we need more time"
ackRoute.post('/extend', zValidator('json', extendSchema), async c => {
  const { token, note } = c.req.valid('json');
  const db = getDb();

  const ack = await db.query.announcementAcks.findFirst({
    where: eq(announcementAcks.ackToken, token),
  });

  if (!ack) return c.json({ error: 'Token not found' }, 404);
  if (ack.status === 'acknowledged') return c.json({ error: 'Already acknowledged' }, 409);

  await db
    .update(announcementAcks)
    .set({ status: 'extended', extensionNote: note ?? null })
    .where(eq(announcementAcks.ackToken, token));

  return c.json({ ok: true, status: 'extended' });
});
