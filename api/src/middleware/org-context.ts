import type { MiddlewareHandler } from 'hono';
import { eq } from 'drizzle-orm';
import { users } from '../db/index.js';
import { getAuth } from '../auth.js';
import { getDb, getTenantPoolDb } from '../database.js';
import type { HonoEnv } from '../hono-types.js';
import { RequestFailed, runAsOrg, tenantRlsEnabled } from '../lib/tenant-db.js';
import { mfaSetupRequired } from '../repositories/two-factor.js';

const OPEN_WITHOUT_TWO_FACTOR = /^\/api\/(me|auth\/.*|security\/two-factor\/.*|security\/mfa-enforcement)\/?$/;

async function needsTwoFactorSetup(path: string, userId: string, orgId: string): Promise<boolean> {
  return !OPEN_WITHOUT_TWO_FACTOR.test(path) && (await mfaSetupRequired(getDb(), userId, orgId));
}

/**
 * Verifies the Better Auth session and attaches userId + orgId to context.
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

    if (await needsTwoFactorSetup(c.req.path, user.id, user.orgId)) {
      return c.json({ error: 'Set up two-factor sign-in to continue.', code: 'two_factor_setup_required' }, 403);
    }

    c.set('userId', user.id);
    c.set('orgId', user.orgId);
    c.set('orgRole', user.orgRole ?? null);

    if (tenantRlsEnabled()) {
      await runAsOrg(getTenantPoolDb(), user.orgId, async () => {
        await next();
        if (c.error) throw new RequestFailed();
      });
    } else await next();
  } catch (err) {
    if (err instanceof RequestFailed) return;
    console.error('[orgContext] error:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
};
