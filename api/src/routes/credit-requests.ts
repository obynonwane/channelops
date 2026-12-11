import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { CREDIT_TYPES } from '../lib/credit-types.js';
import { isOrgAdmin } from '../lib/space-access.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import { orgContext } from '../middleware/org-context.js';
import {
  approveRequest,
  createCreditRequest,
  declineRequest,
  listRequests,
  PendingRequestError,
} from '../services/credit-requests.js';
import type { HonoEnv } from '../hono-types.js';

export const creditRequestsRoute = new Hono<HonoEnv>();

creditRequestsRoute.use(orgContext);

const askSchema = z.object({
  type: z.enum(CREDIT_TYPES),
  amount: z.number().int().positive().max(1_000_000),
  note: z.string().trim().max(500).optional(),
});

const approveSchema = z.object({ amount: z.number().int().positive().max(1_000_000).optional() });

// POST /api/credits/requests — anyone on the team asks for credits
creditRequestsRoute.post('/', zValidator('json', askSchema), async (c) => {
  const body = c.req.valid('json');
  try {
    const request = await createCreditRequest(getDb(), {
      orgId: c.get('orgId'),
      userId: c.get('userId'),
      type: body.type,
      amount: body.amount,
      note: body.note || null,
    });
    return c.json({ request }, 201);
  } catch (err) {
    if (err instanceof PendingRequestError) return c.json({ error: err.message }, 409);
    throw err;
  }
});

// GET /api/credits/requests — an Org Owner or Org Admin sees every request and the pending count; others see their own
creditRequestsRoute.get('/', async (c) => {
  const who = { orgId: c.get('orgId'), userId: c.get('userId'), isAdmin: isOrgAdmin(c.get('orgRole')) };
  return c.json(await listRequests(getDb(), who));
});

const isId = (value: string): boolean => z.string().uuid().safeParse(value).success;

const adminOnly = requireOrgAdmin('Only Org Owners and Org Admins can decide a credit request');

// POST /api/credits/requests/:id/approve — move the credits from the reserve, optionally a different amount
creditRequestsRoute.post('/:id/approve', adminOnly, zValidator('json', approveSchema), async (c) => {
  if (!isId(c.req.param('id'))) return c.json({ error: 'Request not found' }, 404);
  const { amount } = c.req.valid('json');
  const result = await approveRequest(getDb(), {
    orgId: c.get('orgId'),
    requestId: c.req.param('id'),
    actorUserId: c.get('userId'),
    ...(amount !== undefined && { amount }),
  });
  if (!result.ok) return c.json({ error: result.error }, result.status);
  return c.json({ ok: true });
});

// POST /api/credits/requests/:id/decline
creditRequestsRoute.post('/:id/decline', adminOnly, async (c) => {
  if (!isId(c.req.param('id'))) return c.json({ error: 'Request not found' }, 404);
  const result = await declineRequest(getDb(), {
    orgId: c.get('orgId'),
    requestId: c.req.param('id'),
    actorUserId: c.get('userId'),
  });
  if (!result.ok) return c.json({ error: result.error }, result.status);
  return c.json({ ok: true });
});
