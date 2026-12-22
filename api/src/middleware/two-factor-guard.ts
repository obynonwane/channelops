import type { MiddlewareHandler } from 'hono';
import { getAuth } from '../auth.js';
import { getDb } from '../database.js';
import { getOrg } from '../repositories/orgs.js';
import { getUserById } from '../repositories/users.js';

/** While the organisation requires two-factor sign-in, nobody may turn it off for themselves. */
export const blockTwoFactorOffWhenRequired: MiddlewareHandler = async (c, next) => {
  try {
    const session = await getAuth().api.getSession({ headers: c.req.raw.headers });
    const db = getDb();
    const user = session ? await getUserById(db, session.user.id) : undefined;
    const org = user?.orgId ? await getOrg(db, user.orgId) : undefined;
    if (org?.mfaRequired) return c.json({ message: 'Your organisation requires two-factor sign-in.' }, 403);
  } catch {
    // Let the authentication library answer when the session cannot be read.
  }
  await next();
};
