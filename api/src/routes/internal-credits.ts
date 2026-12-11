import { Hono } from 'hono';
import { getDb } from '../database.js';
import { requireInternalJobToken } from '../middleware/internal-job.js';
import { resetDueAllowances } from '../services/allowance.js';

export const internalCreditsRoute = new Hono();

internalCreditsRoute.post('/reset', requireInternalJobToken, async (c) =>
  c.json(await resetDueAllowances(getDb(), new Date())),
);
