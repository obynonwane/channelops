import { Hono } from 'hono';
import type { Context } from 'hono';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { canManageAnySpace } from '../lib/space-access.js';
import { listUserSpaceIds } from '../repositories/spaces.js';
import {
  checkReplyDomain,
  replyDomainRecords,
  replyStatus,
  setUpReplyDomain,
} from '../services/inbound-email/reply-domains.js';
import type { HonoEnv } from '../hono-types.js';

export const inboundEmailRoute = new Hono<HonoEnv>();

inboundEmailRoute.use(orgContext);

const ONLY_SPACE_ADMINS = 'Only a Space Admin, an Org Owner or an Org Admin can see or change where replies come to.';

// Someone who belongs to no Space does not learn that this exists (404); a member without the role is refused (403).
inboundEmailRoute.use(async (c, next) => {
  const db = getDb();
  const orgRole = c.get('orgRole');
  if (await canManageAnySpace(db, c.get('userId'), orgRole)) return next();
  const member = (await listUserSpaceIds(db, c.get('userId'))).length > 0;
  return member ? c.json({ error: ONLY_SPACE_ADMINS }, 403) : c.json({ error: 'Not found' }, 404);
});

type Reply = Awaited<ReturnType<typeof setUpReplyDomain>>;

function answer(c: Context<HonoEnv>, result: Reply, created = false) {
  if (!result.ok) return c.json({ error: result.error }, result.code);
  return c.json({ status: result.status, records: result.records }, created ? 201 : 200);
}

inboundEmailRoute.get('/status', async (c) => c.json(await replyStatus(getDb(), c.get('orgId'))));

inboundEmailRoute.post('/domains/:id/reply-domain', async (c) =>
  answer(c, await setUpReplyDomain(getDb(), c.get('orgId'), c.req.param('id')), true),
);

inboundEmailRoute.get('/domains/:id/reply-domain', async (c) =>
  answer(c, await replyDomainRecords(getDb(), c.get('orgId'), c.req.param('id'))),
);

inboundEmailRoute.post('/domains/:id/verify', async (c) =>
  answer(c, await checkReplyDomain(getDb(), c.get('orgId'), c.req.param('id'))),
);
