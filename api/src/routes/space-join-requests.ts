import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { canManageSpace, canOperateSpace } from '../lib/space-access.js';
import { orgContext } from '../middleware/org-context.js';
import {
  getRequestInSpace,
  listPendingRequests,
  listSpacePeople,
  withdrawRequest,
} from '../repositories/space-join-requests.js';
import { getActiveSpace } from '../repositories/spaces.js';
import { getUserInOrg } from '../repositories/users.js';
import { askToJoin, decideRequest, listRequestsToDecide } from '../services/space-join-requests.js';
import type { HonoEnv } from '../hono-types.js';

export const spaceJoinRequestsRoute = new Hono<HonoEnv>();

const NOT_FOUND = { error: 'Space not found' };
const ROLES = ['space_admin', 'space_operator', 'space_drafter', 'space_viewer'] as const;
const approveSchema = z.object({ role: z.enum(ROLES).optional() });
const isId = (value: string | undefined): boolean => z.string().uuid().safeParse(value).success;

// Waiting requests the caller may decide, across Spaces, with the count that drives the sidebar badge.
spaceJoinRequestsRoute.get('/join-requests', orgContext, async (c) => {
  const requests = await listRequestsToDecide(getDb(), c.get('orgId'), c.get('userId'), c.get('orgRole'));
  return c.json({ requests, count: requests.length });
});

spaceJoinRequestsRoute.get('/:id/people', orgContext, async (c) => {
  const db = getDb();
  const space = isId(c.req.param('id')) ? await getActiveSpace(db, c.get('orgId'), c.req.param('id')) : undefined;
  if (!space) return c.json(NOT_FOUND, 404);
  return c.json({ people: await listSpacePeople(db, c.get('orgId'), space.id) });
});

spaceJoinRequestsRoute.post('/:id/join-requests', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const space = isId(c.req.param('id')) ? await getActiveSpace(db, orgId, c.req.param('id')) : undefined;
  if (!space) return c.json(NOT_FOUND, 404);
  const asker = await getUserInOrg(db, orgId, c.get('userId'));
  if (!asker) return c.json({ error: 'User not found' }, 404);

  const outcome = await askToJoin(db, orgId, space, { id: asker.id, name: asker.name });
  switch (outcome.kind) {
    case 'open':
      return c.json({ error: 'This Space is open: join it directly.' }, 409);
    case 'member':
      return c.json({ error: 'You are already in this Space.' }, 409);
    case 'too_soon':
      return c.json({ error: 'You can send it again tomorrow.', retryAt: outcome.retryAt.toISOString() }, 429);
    case 'renotified':
      return c.json({ request: outcome.request }, 200);
    case 'created':
      return c.json({ request: outcome.request }, 201);
  }
});

spaceJoinRequestsRoute.delete('/:id/join-requests/mine', orgContext, async (c) => {
  if (!isId(c.req.param('id'))) return c.json(NOT_FOUND, 404);
  const withdrawn = await withdrawRequest(getDb(), c.get('orgId'), c.req.param('id'), c.get('userId'));
  if (!withdrawn) return c.json({ error: 'No waiting request found' }, 404);
  return c.json({ ok: true });
});

spaceJoinRequestsRoute.get('/:id/join-requests', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const space = isId(c.req.param('id')) ? await getActiveSpace(db, orgId, c.req.param('id')) : undefined;
  if (!space || !(await canOperateSpace(db, c.get('userId'), c.get('orgRole'), space.id))) {
    return c.json(NOT_FOUND, 404);
  }
  return c.json({ requests: await listPendingRequests(db, orgId, [space.id]) });
});

/** Who may answer: whoever runs the Space; only a Space Admin and above may grant the Space Admin role. */
async function refusalFor(c: Context<HonoEnv>, db: ReturnType<typeof getDb>, spaceId: string, role: string) {
  if (!(await canOperateSpace(db, c.get('userId'), c.get('orgRole'), spaceId))) return c.json(NOT_FOUND, 404);
  if (role === 'space_admin' && !(await canManageSpace(db, c.get('userId'), c.get('orgRole'), spaceId))) {
    return c.json({ error: 'Only a Space Admin can make someone a Space Admin.' }, 403);
  }
  return undefined;
}

async function decide(c: Context<HonoEnv>, approve: boolean, role: string) {
  const orgId = c.get('orgId');
  const db = getDb();
  const spaceId = c.req.param('id') ?? '';
  const space = isId(spaceId) ? await getActiveSpace(db, orgId, spaceId) : undefined;
  if (!space) return c.json(NOT_FOUND, 404);
  const refusal = await refusalFor(c, db, space.id, role);
  if (refusal) return refusal;
  const requestId = c.req.param('requestId') ?? '';
  const request = isId(requestId) ? await getRequestInSpace(db, orgId, space.id, requestId) : undefined;
  if (!request) return c.json({ error: 'Request not found' }, 404);
  const outcome = await decideRequest(db, orgId, space, request, { approve, decidedBy: c.get('userId'), role });
  if (outcome === 'gone') return c.json({ error: 'This request was already closed.' }, 409);
  return c.json({ ok: true });
}

spaceJoinRequestsRoute.post(
  '/:id/join-requests/:requestId/approve',
  orgContext,
  zValidator('json', approveSchema),
  (c) => decide(c, true, c.req.valid('json').role ?? 'space_viewer'),
);

spaceJoinRequestsRoute.post('/:id/join-requests/:requestId/decline', orgContext, (c) =>
  decide(c, false, 'space_viewer'),
);
