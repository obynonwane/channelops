import { Hono } from 'hono';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { smokeQueue } from '../queues.js';

/**
 * Deployment smoke test for the API → Redis → worker → Redis → API path.
 *
 * Safe by design: it uses its own `smoke-ping` queue, the worker's handler touches neither the
 * database nor any external service, and the whole route is a 404 unless SMOKE_TEST_ENABLED=true.
 * Calls must carry the shared secret in `x-smoke-token` (SMOKE_TEST_TOKEN).
 *
 *   POST /internal/smoke/ping       → { id }                    enqueue a ping
 *   GET  /internal/smoke/ping/:id   → { state, result? }        state is "completed" once the worker answered
 */
export const smokeRoute = new Hono();

function tokenOk(provided: string | undefined): boolean {
  const expected = process.env['SMOKE_TEST_TOKEN'];
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

smokeRoute.use('*', async (c, next) => {
  if (process.env['SMOKE_TEST_ENABLED'] !== 'true') return c.json({ error: 'Not found' }, 404);
  if (!tokenOk(c.req.header('x-smoke-token'))) return c.json({ error: 'Forbidden' }, 403);
  await next();
});

smokeRoute.post('/ping', async (c) => {
  const id = randomUUID();
  await smokeQueue.add(
    'ping',
    { sentAt: new Date().toISOString() },
    { jobId: id, removeOnComplete: { age: 300 }, removeOnFail: { age: 300 }, attempts: 1 },
  );
  return c.json({ id }, 202);
});

smokeRoute.get('/ping/:id', async (c) => {
  const job = await smokeQueue.getJob(c.req.param('id'));
  if (!job) return c.json({ error: 'Not found' }, 404);
  const state = await job.getState();
  return c.json({ state, ...(state === 'completed' && { result: job.returnvalue }) });
});
