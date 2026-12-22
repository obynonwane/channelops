import type { MiddlewareHandler } from 'hono';
import { getAuth } from '../auth.js';
import { getDb } from '../database.js';
import { getOrg } from '../repositories/orgs.js';
import { usesPasswordSignIn } from '../repositories/two-factor.js';
import { getUserById } from '../repositories/users.js';

/** While the organisation requires two-factor sign-in, a member who signs in with a password may not turn it off. */
export const blockTwoFactorOffWhenRequired: MiddlewareHandler = async (c, next) => {
  const session = await getAuth()
    .api.getSession({ headers: c.req.raw.headers })
    .catch(() => null);
  if (session) {
    const db = getDb();
    const user = await getUserById(db, session.user.id);
    const org = user?.orgId ? await getOrg(db, user.orgId) : undefined;
    if (org?.mfaRequired && (await usesPasswordSignIn(db, session.user.id))) {
      return c.json({ message: 'Your organisation requires two-factor sign-in.' }, 403);
    }
  }
  await next();
};
