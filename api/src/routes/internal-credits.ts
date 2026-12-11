import { Hono } from 'hono';
import { getDb } from '../database.js';
import { requireInternalJobToken } from '../middleware/internal-job.js';
import { resetDueAllowances } from '../services/allowance.js';
import { releaseOrphanedHolds } from '../services/credit-holds.js';

export const internalCreditsRoute = new Hono();

internalCreditsRoute.post('/reset', requireInternalJobToken, async (c) => {
  const db = getDb();
  const result = await resetDueAllowances(db, new Date());
  return c.json({ ...result, holdsReleased: await releaseOrphanedHolds(db) });
});
