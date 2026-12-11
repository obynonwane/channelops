import { timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { getDb } from '../database.js';
import { runBillingCycle } from '../services/billing-cycle.js';

export const internalBillingRoute = new Hono();

function tokenMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// POST /internal/billing/run — the worker calls this on a schedule. Off until INTERNAL_JOB_TOKEN is set.
internalBillingRoute.post('/run', async (c) => {
  const expected = process.env['INTERNAL_JOB_TOKEN'];
  if (!expected) return c.json({ error: 'Not found' }, 404);
  const given = (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!tokenMatches(given, expected)) return c.json({ error: 'Unauthorized' }, 401);
  return c.json(await runBillingCycle(getDb(), new Date()));
});
