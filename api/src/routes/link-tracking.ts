import { Hono } from 'hono';
import { getDb } from '../database.js';
import { findLinkByShortCode, recordLinkClick } from '../repositories/link-clicks.js';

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

  const row = await findLinkByShortCode(db, shortCode);

  if (!row) {
    return c.html(
      '<html><body style="font-family:sans-serif;max-width:480px;margin:60px auto;text-align:center"><h2>Link not found</h2><p>This link is invalid or has expired.</p></body></html>',
      404,
    );
  }

  await recordLinkClick(db, shortCode, row.firstClickedAt);

  return c.redirect(row.originalUrl, 302);
});
