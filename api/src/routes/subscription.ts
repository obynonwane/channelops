import { Hono } from 'hono';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { webAppUrl } from '../lib/web-url.js';
import { orgContext } from '../middleware/org-context.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import { getUserById } from '../repositories/users.js';
import {
  getBillingSummary,
  listCustomerInvoices,
  setCancelAtPeriodEnd,
  startCheckoutForOrg,
  startMethodUpdateForOrg,
  startPayAmountDue,
} from '../services/billing-account.js';
import { BillingError } from '../services/billing-error.js';
import type { HonoEnv } from '../hono-types.js';

export const subscriptionRoute = new Hono<HonoEnv>();

subscriptionRoute.use(orgContext);
subscriptionRoute.use(requireOrgAdmin('Only an owner or an admin can see or change billing.'));

const PAGE_FAILED = 'The payment page could not be opened. Try again in a moment.';
const billingPage = () => `${webAppUrl()}/settings/billing`;

async function ownerEmail(c: Context<HonoEnv>): Promise<string> {
  return (await getUserById(getDb(), c.get('userId')))?.email ?? '';
}

function failure(c: Context<HonoEnv>, err: unknown, fallback = 'That did not work. Try again in a moment.') {
  if (err instanceof BillingError) {
    return c.json({ error: err.message, ...(err.payInstead && { payInstead: true }) }, err.status);
  }
  console.error('[billing] a request failed:', err);
  return c.json({ error: fallback }, 502);
}

subscriptionRoute.get('/', async (c) => c.json(await getBillingSummary(getDb(), c.get('orgId'))));

subscriptionRoute.get('/invoices', async (c) =>
  c.json({ invoices: await listCustomerInvoices(getDb(), c.get('orgId')) }),
);

subscriptionRoute.post(
  '/checkout',
  zValidator('json', z.object({ interval: z.enum(['month', 'year']) })),
  async (c) => {
    try {
      const { url } = await startCheckoutForOrg(getDb(), {
        orgId: c.get('orgId'),
        interval: c.req.valid('json').interval,
        email: await ownerEmail(c),
        returnUrl: billingPage(),
      });
      return c.json({ url });
    } catch (err) {
      return failure(c, err, PAGE_FAILED);
    }
  },
);

subscriptionRoute.post('/pay', async (c) => {
  try {
    return c.json(
      await startPayAmountDue(getDb(), { orgId: c.get('orgId'), email: await ownerEmail(c), returnUrl: billingPage() }),
    );
  } catch (err) {
    return failure(c, err, PAGE_FAILED);
  }
});

subscriptionRoute.post('/payment-method', async (c) => {
  try {
    return c.json(await startMethodUpdateForOrg(getDb(), { orgId: c.get('orgId'), returnUrl: billingPage() }));
  } catch (err) {
    return failure(c, err, PAGE_FAILED);
  }
});

subscriptionRoute.post('/cancel', async (c) => {
  try {
    await setCancelAtPeriodEnd(getDb(), c.get('orgId'), true);
    return c.json({ ok: true });
  } catch (err) {
    return failure(c, err);
  }
});

subscriptionRoute.post('/resume', async (c) => {
  try {
    await setCancelAtPeriodEnd(getDb(), c.get('orgId'), false);
    return c.json({ ok: true });
  } catch (err) {
    return failure(c, err);
  }
});
