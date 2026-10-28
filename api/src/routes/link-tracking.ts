import { Hono } from 'hono';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { linkClicks } from '../db/index.js';

// Public — no auth. Handles short-link redirects for tracked URLs.
export const linkTrackingRoute = new Hono();

linkTrackingRoute.get('/:shortCode', async c => {
  const shortCode = c.req.param('shortCode');
  const db = getDb();

  const row = await db.query.linkClicks.findFirst({
    where: eq(linkClicks.shortCode, shortCode),
  });

  if (!row) return c.text('Link not found', 404);

  const now = new Date();
  await db
    .update(linkClicks)
    .set({
      clickCount: sql`${linkClicks.clickCount} + 1`,
      lastClickedAt: now,
      ...(row.firstClickedAt == null && { firstClickedAt: now }),
    })
    .where(eq(linkClicks.shortCode, shortCode));

  return c.redirect(row.originalUrl, 302);
});
