import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { CREDIT_TYPES } from '../lib/credit-types.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import { orgContext } from '../middleware/org-context.js';
import { moveAllowance, moveFromReserve } from '../services/credit-transfers.js';
import type { HonoEnv } from '../hono-types.js';

export const creditTransfersRoute = new Hono<HonoEnv>();

const base = { type: z.enum(CREDIT_TYPES), amount: z.number().int().positive() };

const transferSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('reserve_to_person'), userId: z.string().uuid(), ...base }),
  z.object({ kind: z.literal('allowance'), fromUserId: z.string().uuid(), toUserId: z.string().uuid(), ...base }),
]);

// POST /api/credits/transfers — move reserve credits to a person, or a person's unspent allowance to another person
creditTransfersRoute.post(
  '/',
  orgContext,
  requireOrgAdmin('Only Org Owners and Org Admins can move credits'),
  zValidator('json', transferSchema),
  async (c) => {
    const body = c.req.valid('json');
    const move = { orgId: c.get('orgId'), type: body.type, amount: body.amount, actorUserId: c.get('userId') };
    const result =
      body.kind === 'reserve_to_person'
        ? await moveFromReserve(getDb(), { ...move, toUserId: body.userId })
        : await moveAllowance(getDb(), { ...move, fromUserId: body.fromUserId, toUserId: body.toUserId });
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json({ ok: true });
  },
);
