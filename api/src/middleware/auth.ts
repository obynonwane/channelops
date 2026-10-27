import type { MiddlewareHandler } from 'hono';
import { getAuth } from '../auth.js';

export const requireAuth: MiddlewareHandler = async (c, next) => {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  c.set('user', session.user);
  c.set('session', session.session);
  await next();
};
