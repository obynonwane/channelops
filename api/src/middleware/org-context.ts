import type { MiddlewareHandler } from 'hono';
import { eq, sql } from 'drizzle-orm';
import { users } from '../db/index.js';
import { getAuth } from '../auth.js';
import { getDb } from '../database.js';
import type { HonoEnv } from '../hono-types.js';

/**
 * Verifies the Better Auth session and attaches userId + orgId to context.
 * Also sets app.org_id on the Postgres connection for RLS enforcement.
 * Use this on all routes that require authentication.
 */
export const orgContext: MiddlewareHandler<HonoEnv> = async (c, next) => {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: 'Unauthorized' }, 401);

    const db = getDb();
    const user = await db.query.users.findFirst({
      where: eq(users.id, session.user.id),
    });

    if (!user) return c.json({ error: 'User not found' }, 404);
    if (!user.orgId) return c.json({ error: 'No organisation found' }, 403);
    if (user.deactivatedAt) return c.json({ error: 'Your access to this workspace has ended.' }, 403);

    c.set('userId', user.id);
    c.set('orgId', user.orgId);
    c.set('orgRole', user.orgRole ?? null);

    // Set RLS context so Postgres policies see the current org
    try {
      await db.execute(sql`SELECT set_config('app.org_id', ${user.orgId}, false)`);
    } catch {
      // Non-fatal: RLS is defense-in-depth; app-level WHERE clauses remain
    }

    await next();

    // Reset after request so pooled connections don't leak org context
    try {
      await db.execute(sql`SELECT set_config('app.org_id', '', false)`);
    } catch {
      // Non-fatal
    }
  } catch (err) {
    console.error('[orgContext] error:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
};
