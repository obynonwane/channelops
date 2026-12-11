import { Hono } from 'hono';
import { getDb } from '../database.js';
import { requireInternalJobToken } from '../middleware/internal-job.js';
import { runBillingCycle } from '../services/billing-cycle.js';

export const internalBillingRoute = new Hono();

// POST /internal/billing/run — the worker calls this on a schedule.
internalBillingRoute.post('/run', requireInternalJobToken, async (c) =>
  c.json(await runBillingCycle(getDb(), new Date())),
);
