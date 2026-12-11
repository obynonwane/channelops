import { timingSafeEqual } from 'node:crypto';
import { createMiddleware } from 'hono/factory';

function tokenMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Routes the worker calls on a schedule. They answer 404 until INTERNAL_JOB_TOKEN is set, and 401 for any other bearer token. */
export const requireInternalJobToken = createMiddleware(async (c, next) => {
  const expected = process.env['INTERNAL_JOB_TOKEN'];
  if (!expected) return c.json({ error: 'Not found' }, 404);
  const given = (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!tokenMatches(given, expected)) return c.json({ error: 'Unauthorized' }, 401);
  await next();
});
