import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { getOrgForStaff } from '../repositories/admin/orgs.js';
import { orgEmailSending } from '../services/org-email-sending.js';
import {
  EmailProviderChangeError,
  getEmailProviderOverview,
  setActiveEmailProvider,
} from '../services/email-provider-setting.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { rejectionsPage } from '../services/inbound-rejections.js';
import type { StaffActor } from '../services/staff-settings.js';

type AdminVars = { adminRole: 'admin' | 'superadmin'; adminEmail: string };

export const emailProvidersRoute = new Hono<{ Variables: AdminVars }>();

emailProvidersRoute.use('/email-providers/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.get('adminRole') !== 'superadmin') {
    return c.json({ error: 'Super admin access required to change the email provider' }, 403);
  }
  await next();
  return undefined;
});

emailProvidersRoute.get('/email-providers', async (c) =>
  c.json({ providers: await getEmailProviderOverview(getDb()) }),
);

emailProvidersRoute.put(
  '/email-providers/active',
  zValidator(
    'json',
    z.object({
      provider: z
        .string()
        .trim()
        .regex(/^[a-z0-9_-]{1,40}$/i, 'Use letters, numbers, - and _ only'),
      reason: z.string().trim().min(1).max(500),
    }),
  ),
  async (c) => {
    const actor: StaffActor = {
      email: c.get('adminEmail') ?? c.req.header('X-Admin-Email') ?? undefined,
      role: c.get('adminRole'),
    };
    try {
      await setActiveEmailProvider(getDb(), actor, c.req.valid('json'));
      return c.json({ ok: true });
    } catch (err) {
      if (err instanceof EmailProviderChangeError) return c.json({ error: err.message }, 400);
      throw err;
    }
  },
);

emailProvidersRoute.get('/inbound-rejections', zValidator('query', pageQuery), async (c) => {
  const page = await rejectionsPage(getDb(), c.req.valid('query'));
  return page === 'bad_cursor' ? c.json({ error: BAD_CURSOR_MESSAGE }, 400) : c.json(page);
});

emailProvidersRoute.get(
  '/orgs/:id/email-sending',
  zValidator('param', z.object({ id: z.string().uuid() })),
  async (c) => {
    const org = await getOrgForStaff(getDb(), c.req.valid('param').id);
    if (!org) return c.json({ error: 'Not found' }, 404);
    return c.json(await orgEmailSending(org.id));
  },
);
