import { Hono } from 'hono';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { webAppUrl } from '../lib/web-url.js';
import { orgContext } from '../middleware/org-context.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import { getUserById } from '../repositories/users.js';
import { BillingError } from '../services/billing-error.js';
import { startPackPurchase } from '../services/credit-purchase.js';
import { getTeamUsage } from '../services/credit-usage.js';
import type { HonoEnv } from '../hono-types.js';

export const creditPurchaseRoute = new Hono<HonoEnv>();

const adminsOnly = requireOrgAdmin('Only an owner or an admin can see team credits and buy more.');

creditPurchaseRoute.get('/team', orgContext, adminsOnly, async (c) =>
  c.json(await getTeamUsage(getDb(), c.get('orgId'), new Date())),
);

const buySchema = z.object({ toUserId: z.string().uuid().nullable() });

function failure(c: Context<HonoEnv>, err: unknown) {
  if (err instanceof BillingError) return c.json({ error: err.message }, err.status);
  console.error('[billing] a pack purchase failed:', err);
  return c.json({ error: 'The payment page could not be opened. Try again in a moment.' }, 502);
}

creditPurchaseRoute.post(
  '/packs/:packId/buy',
  orgContext,
  adminsOnly,
  zValidator('param', z.object({ packId: z.string().uuid() }), (result, c) =>
    result.success ? undefined : c.json({ error: 'That pack is not for sale.' }, 404),
  ),
  zValidator('json', buySchema),
  async (c) => {
    try {
      const db = getDb();
      const email = (await getUserById(db, c.get('userId')))?.email ?? '';
      return c.json(
        await startPackPurchase(db, {
          orgId: c.get('orgId'),
          packId: c.req.valid('param').packId,
          toUserId: c.req.valid('json').toUserId,
          boughtBy: c.get('userId'),
          email,
          returnUrl: `${webAppUrl()}/settings/credits`,
        }),
      );
    } catch (err) {
      return failure(c, err);
    }
  },
);
