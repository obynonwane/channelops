import { Hono } from 'hono';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { listWallets } from '../services/credits.js';
import { creditPurchaseRoute } from './credit-purchase.js';
import { creditRequestsRoute } from './credit-requests.js';
import { creditTransfersRoute } from './credit-transfers.js';
import type { HonoEnv } from '../hono-types.js';

export const creditsRoute = new Hono<HonoEnv>();

creditsRoute.route('/', creditPurchaseRoute);
creditsRoute.route('/transfers', creditTransfersRoute);
creditsRoute.route('/requests', creditRequestsRoute);

const ADMIN_ROLES = ['org_owner', 'org_admin'];

// GET /api/credits — the caller's wallets, and the organisation reserve for an owner or admin
creditsRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const wallets = await listWallets(db, orgId, c.get('userId'));
  const role = c.get('orgRole');
  if (role && ADMIN_ROLES.includes(role)) {
    return c.json({ wallets, reserve: await listWallets(db, orgId, null) });
  }
  return c.json({ wallets });
});
