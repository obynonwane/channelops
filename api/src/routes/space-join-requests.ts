import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { canManageSpace, isOrgAdmin } from '../lib/space-access.js';
import { orgContext } from '../middleware/org-context.js';
import {
  getRequestInSpace,
  listPendingRequests,
  listSpacePeople,
  withdrawRequest,
} from '../repositories/space-join-requests.js';
import { getActiveSpace, getSpace, listUserSpaceIds } from '../repositories/spaces.js';
import { getUserInOrg } from '../repositories/users.js';
import { askToJoin, decideRequest } from '../services/space-join-requests.js';
import type { HonoEnv } from '../hono-types.js';

export const spaceJoinRequestsRoute = new Hono<HonoEnv>();

spaceJoinRequestsRoute.use(orgContext);

const NOT_FOUND = { error: 'Space not found' };
const ROLES = ['space_admin', 'space_operator', 'space_drafter', 'space_viewer'] as const;
const decisionSchema = z.object({ role: z.enum(ROLES).optional() });

// Waiting requests the caller may decide, across Spaces, with the count that drives the sidebar badge.
spaceJoinRequestsRoute.get('/join-requests', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  let spaceIds: string[] | null = null;
  if (!isOrgAdmin(c.get('orgRole'))) {
    const memberships = await listUserSpaceIds(db, c.get('userId'));
    spaceIds = memberships.filter((m) => m.role === 'space_admin').map((m) => m.spaceId);
  }
  const requests = await listPendingRequests(db, orgId, spaceIds);
  return c.json({ requests, count: requests.length });
});

spaceJoinRequestsRoute.get('/:id/people', async (c) => {
  const db = getDb();
  const space = await getSpace(db, c.req.param('id'), c.get('orgId'));
  if (!space) return c.json(NOT_FOUND, 404);
  return c.json({ people: await listSpacePeople(db, c.get('orgId'), space.id) });
});

spaceJoinRequestsRoute.post('/:id/join-requests', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const space = await getActiveSpace(db, orgId, c.req.param('id'));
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

spaceJoinRequestsRoute.delete('/:id/join-requests/mine', async (c) => {
  const orgId = c.get('orgId');
  const withdrawn = await withdrawRequest(getDb(), orgId, c.req.param('id'), c.get('userId'));
  if (!withdrawn) return c.json({ error: 'No waiting request found' }, 404);
  return c.json({ ok: true });
});

spaceJoinRequestsRoute.get('/:id/join-requests', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const spaceId = c.req.param('id');
  const space = await getSpace(db, spaceId, orgId);
  if (!space || !(await canManageSpace(db, c.get('userId'), c.get('orgRole'), spaceId))) {
    return c.json(NOT_FOUND, 404);
  }
  return c.json({ requests: await listPendingRequests(db, orgId, [spaceId]) });
});

for (const approve of [true, false]) {
  spaceJoinRequestsRoute.post(
    `/:id/join-requests/:requestId/${approve ? 'approve' : 'decline'}`,
    zValidator('json', decisionSchema),
    async (c) => {
      const orgId = c.get('orgId');
      const db = getDb();
      const space = await getSpace(db, c.req.param('id'), orgId);
      if (!space || !(await canManageSpace(db, c.get('userId'), c.get('orgRole'), space.id))) {
        return c.json(NOT_FOUND, 404);
      }
      const request = await getRequestInSpace(db, orgId, space.id, c.req.param('requestId'));
      if (!request) return c.json({ error: 'Request not found' }, 404);
      const outcome = await decideRequest(db, orgId, space, request, {
        approve,
        decidedBy: c.get('userId'),
        role: c.req.valid('json').role ?? 'space_viewer',
      });
      if (outcome === 'gone') return c.json({ error: 'This request was already closed.' }, 409);
      return c.json({ ok: true });
    },
  );
}
