import { Hono } from 'hono';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import {
  getProviderOverview,
  PROVIDER_NAME,
  ProviderChangeError,
  setActiveProvider,
  setProviderEnabled,
} from '../services/payment-providers.js';
import type { StaffActor } from '../services/staff-settings.js';

type AdminVars = { adminRole: 'admin' | 'superadmin'; adminEmail: string };
type AdminContext = Context<{ Variables: AdminVars }>;

export const paymentProvidersRoute = new Hono<{ Variables: AdminVars }>();

const reason = z.string().trim().min(1).max(500);
const name = z.string().trim().regex(PROVIDER_NAME, 'Use letters, numbers, - and _ only');

const actorOf = (c: AdminContext): StaffActor => ({
  email: c.get('adminEmail') ?? c.req.header('X-Admin-Email') ?? undefined,
  role: c.get('adminRole'),
});

paymentProvidersRoute.use('/payment-providers/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to change payment providers' }, 403);
  }
  await next();
  return undefined;
});

paymentProvidersRoute.get('/payment-providers', async (c) => c.json({ providers: await getProviderOverview(getDb()) }));

function refusal(c: AdminContext, err: unknown) {
  if (err instanceof ProviderChangeError) {
    return c.json({ error: err.message, subscriptions: err.subscriptions }, err.status);
  }
  throw err;
}

paymentProvidersRoute.put(
  '/payment-providers/active',
  zValidator('json', z.object({ provider: name, reason })),
  async (c) => {
    try {
      await setActiveProvider(getDb(), actorOf(c), c.req.valid('json'));
      return c.json({ ok: true });
    } catch (err) {
      return refusal(c, err);
    }
  },
);

paymentProvidersRoute.put(
  '/payment-providers/:provider/enabled',
  zValidator('param', z.object({ provider: name })),
  zValidator(
    'json',
    z.object({ enabled: z.boolean(), reason, confirmSubscriptions: z.number().int().min(0).optional() }),
  ),
  async (c) => {
    try {
      await setProviderEnabled(getDb(), actorOf(c), {
        provider: c.req.valid('param').provider,
        ...c.req.valid('json'),
      });
      return c.json({ ok: true });
    } catch (err) {
      return refusal(c, err);
    }
  },
);
