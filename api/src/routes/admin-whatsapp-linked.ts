import { Hono } from 'hono';
import type { Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { pageQuery, BAD_CURSOR_MESSAGE } from '../lib/paging.js';
import {
  pauseNumber,
  removeOrgOverride,
  resumeNumber,
  setGlobalSwitch,
  setNumberProxy,
  setOrgOverride,
  setOrgSwitch,
  staffNumbers,
  staffUnlink,
  updateDefaults,
} from '../services/admin-whatsapp-linked.js';
import type { StaffActor } from '../services/staff-settings.js';
import { getLinkedSettings } from '../services/whatsapp-linked-settings.js';
import { isRedisFailure, linkedStore } from '../services/whatsapp-linked-redis.js';

type AdminVars = { adminRole: 'admin' | 'superadmin'; adminEmail: string };
type AdminContext = Context<{ Variables: AdminVars }>;

export const adminWhatsappLinkedRoute = new Hono<{ Variables: AdminVars }>();

const reason = z.string().trim().min(1).max(500);
const uuid = z.string().uuid();
const value = z.union([z.string().max(100), z.number(), z.boolean()]);
const reasonOnly = z.object({ reason });
const NOT_FOUND = { error: 'Not found' } as const;

const actorOf = (c: AdminContext): StaffActor => ({
  email: c.get('adminEmail') ?? c.req.header('X-Admin-Email') ?? undefined,
  role: c.get('adminRole'),
});

const SAFE_FOR_SUPPORT = /\/numbers\/[^/]+\/(pause|resume)$/;

adminWhatsappLinkedRoute.use('/whatsapp-linked/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.get('adminRole') !== 'superadmin' && !SAFE_FOR_SUPPORT.test(c.req.path)) {
    return c.json({ error: 'Super admin access required to change linked-phone WhatsApp settings' }, 403);
  }
  await next();
  return undefined;
});

function outcome(c: AdminContext, result: Awaited<ReturnType<typeof pauseNumber>>) {
  return result.ok ? c.json({ ok: true }) : c.json({ error: result.error }, result.status);
}

adminWhatsappLinkedRoute.get('/whatsapp-linked/settings', async (c) => c.json(await getLinkedSettings(getDb())));

adminWhatsappLinkedRoute.put(
  '/whatsapp-linked/settings',
  zValidator('json', z.object({ values: z.record(z.string(), value), reason })),
  async (c) => outcome(c, await updateDefaults(getDb(), actorOf(c), c.req.valid('json'))),
);

adminWhatsappLinkedRoute.put(
  '/whatsapp-linked/switch',
  zValidator('json', z.object({ enabled: z.boolean(), reason })),
  async (c) => {
    await setGlobalSwitch(getDb(), actorOf(c), c.req.valid('json'));
    return c.json({ ok: true });
  },
);

adminWhatsappLinkedRoute.put(
  '/whatsapp-linked/orgs/:orgId/switch',
  zValidator('json', z.object({ enabled: z.boolean().nullable(), reason })),
  async (c) => {
    const orgId = uuid.safeParse(c.req.param('orgId'));
    if (!orgId.success) return c.json(NOT_FOUND, 404);
    return outcome(c, await setOrgSwitch(getDb(), actorOf(c), { orgId: orgId.data, ...c.req.valid('json') }));
  },
);

adminWhatsappLinkedRoute.put(
  '/whatsapp-linked/orgs/:orgId/settings/:name',
  zValidator('json', z.object({ value, reason })),
  async (c) => {
    const orgId = uuid.safeParse(c.req.param('orgId'));
    if (!orgId.success) return c.json(NOT_FOUND, 404);
    const input = { orgId: orgId.data, name: c.req.param('name'), ...c.req.valid('json') };
    return outcome(c, await setOrgOverride(getDb(), actorOf(c), input));
  },
);

adminWhatsappLinkedRoute.delete(
  '/whatsapp-linked/orgs/:orgId/settings/:name',
  zValidator('json', reasonOnly),
  async (c) => {
    const orgId = uuid.safeParse(c.req.param('orgId'));
    if (!orgId.success) return c.json(NOT_FOUND, 404);
    const input = { orgId: orgId.data, name: c.req.param('name'), ...c.req.valid('json') };
    return outcome(c, await removeOrgOverride(getDb(), actorOf(c), input));
  },
);

adminWhatsappLinkedRoute.get('/whatsapp-linked/numbers', zValidator('query', pageQuery), async (c) => {
  const page = await staffNumbers(getDb(), linkedStore(), c.req.valid('query'));
  return page ? c.json(page) : c.json({ error: BAD_CURSOR_MESSAGE }, 400);
});

async function onNumber(
  c: AdminContext,
  run: (connectionId: string) => Promise<Awaited<ReturnType<typeof pauseNumber>>>,
): Promise<Response> {
  const id = uuid.safeParse(c.req.param('id'));
  if (!id.success) return c.json(NOT_FOUND, 404);
  try {
    return outcome(c, await run(id.data));
  } catch (err) {
    if (!isRedisFailure(err)) throw err;
    return c.json({ error: 'The linking service is not reachable right now. Try again in a moment.' }, 503);
  }
}

adminWhatsappLinkedRoute.post('/whatsapp-linked/numbers/:id/pause', zValidator('json', reasonOnly), (c) =>
  onNumber(c, (connectionId) => pauseNumber(getDb(), actorOf(c), { connectionId, ...c.req.valid('json') })),
);

adminWhatsappLinkedRoute.post('/whatsapp-linked/numbers/:id/resume', zValidator('json', reasonOnly), (c) =>
  onNumber(c, (connectionId) => resumeNumber(getDb(), actorOf(c), { connectionId, ...c.req.valid('json') })),
);

adminWhatsappLinkedRoute.put(
  '/whatsapp-linked/numbers/:id/proxy',
  zValidator('json', z.object({ proxy: z.string().max(500).nullable(), reason })),
  (c) => onNumber(c, (connectionId) => setNumberProxy(getDb(), actorOf(c), { connectionId, ...c.req.valid('json') })),
);

adminWhatsappLinkedRoute.post('/whatsapp-linked/numbers/:id/unlink', zValidator('json', reasonOnly), (c) =>
  onNumber(c, (connectionId) =>
    staffUnlink(getDb(), linkedStore(), actorOf(c), { connectionId, ...c.req.valid('json') }),
  ),
);
