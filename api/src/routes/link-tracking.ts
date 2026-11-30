import { Hono } from 'hono';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { linkClicks } from '../db/index.js';

// Public — no auth. Handles short-link redirects for tracked URLs.
export const linkTrackingRoute = new Hono();

const SHORT_CODE_RE = /^[A-Za-z0-9_-]{3,32}$/;

linkTrackingRoute.get('/:shortCode', async (c) => {
  const shortCode = c.req.param('shortCode');

  if (!SHORT_CODE_RE.test(shortCode)) {
    return c.html(
      '<html><body style="font-family:sans-serif;max-width:480px;margin:60px auto;text-align:center"><h2>Link not found</h2><p>This link is invalid or has expired.</p></body></html>',
      404,
    );
  }

  const db = getDb();

  const row = await db.query.linkClicks.findFirst({
    where: eq(linkClicks.shortCode, shortCode),
  });

  if (!row) {
    return c.html(
      '<html><body style="font-family:sans-serif;max-width:480px;margin:60px auto;text-align:center"><h2>Link not found</h2><p>This link is invalid or has expired.</p></body></html>',
      404,
    );
  }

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
