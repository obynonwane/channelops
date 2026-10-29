import type { MiddlewareHandler } from 'hono';
import { getAuth } from '../auth.js';

export const requireAuth: MiddlewareHandler = async (c, next) => {
  let session: Awaited<ReturnType<ReturnType<typeof getAuth>['api']['getSession']>>;
  try {
    const auth = getAuth();
    session = await auth.api.getSession({ headers: c.req.raw.headers });
  } catch {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  c.set('user', session.user);
  c.set('session', session.session);
  await next();
};
