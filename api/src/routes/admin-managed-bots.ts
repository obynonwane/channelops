import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { getOrgNameForStaff, getPendingManagedBotRequestForStaff } from '../repositories/admin/managed-bots.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { staffBotRequestsPage } from '../services/staff-lists.js';
import { fulfilRequest, rejectRequest, type StaffActor } from '../services/managed-bot-requests.js';

type AdminVars = { adminRole: 'admin' | 'superadmin'; adminEmail: string };

export const adminManagedBotsRoute = new Hono<{ Variables: AdminVars }>();

const actorOf = (c: Context<{ Variables: AdminVars }>): StaffActor => ({
  email: c.get('adminEmail'),
  role: c.get('adminRole'),
});

const NOT_FOUND = 'Request not found or already processed';
const adminNotes = z.string().max(500).optional().default('');

const fulfilBody = z.discriminatedUnion('platform', [
  z.object({ platform: z.literal('telegram'), botToken: z.string().min(10), adminNotes }),
  z.object({
    platform: z.literal('slack'),
    clientId: z.string().trim().min(1).max(100),
    clientSecret: z.string().trim().min(1).max(200),
    signingSecret: z.string().trim().min(1).max(200),
    adminNotes,
  }),
]);

adminManagedBotsRoute.get(
  '/managed-requests',
  zValidator('query', pageQuery.extend({ status: z.string().max(20).default('pending') })),
  async (c) => {
    const page = await staffBotRequestsPage(getDb(), c.req.valid('query'));
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    const requests = await Promise.all(
      page.items.map(async ({ encryptedToken: _stored, ...visible }) => ({
        ...visible,
        orgName: (await getOrgNameForStaff(getDb(), visible.orgId)) ?? visible.orgId,
      })),
    );
    return c.json({
      requests,
      nextCursor: page.nextCursor,
      ...(page.total !== undefined && { total: page.total }),
    });
  },
);

adminManagedBotsRoute.post('/managed-requests/:id/fulfil', zValidator('json', fulfilBody), async (c) => {
  const db = getDb();
  const request = await getPendingManagedBotRequestForStaff(db, c.req.param('id'));
  if (!request) return c.json({ error: NOT_FOUND }, 404);
  const body = c.req.valid('json');
  if (body.platform !== request.platform) return c.json({ error: `This request is for ${request.platform}.` }, 400);
  const outcome = await fulfilRequest(db, request, body, actorOf(c));
  if (!outcome.ok) return c.json({ error: outcome.error }, outcome.status);
  return c.json({ ok: true, connectionId: outcome.connectionId, botUsername: outcome.botUsername });
});

adminManagedBotsRoute.post(
  '/managed-requests/:id/reject',
  zValidator('json', z.object({ adminNotes: z.string().min(1).max(500) })),
  async (c) => {
    const db = getDb();
    const request = await getPendingManagedBotRequestForStaff(db, c.req.param('id'));
    if (!request) return c.json({ error: NOT_FOUND }, 404);
    if (!(await rejectRequest(db, request, c.req.valid('json').adminNotes, actorOf(c))))
      return c.json({ error: NOT_FOUND }, 404);
    return c.json({ ok: true });
  },
);
