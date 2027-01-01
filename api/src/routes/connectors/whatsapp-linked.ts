import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../../database.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { audienceRule, envAndAudienceFields, resolveAddRequest } from '../../services/audiences.js';
import { callerOf } from '../../lib/space-access.js';
import {
  NOTICE_VERSION,
  SWITCHED_OFF,
  acceptRisk,
  addTargets,
  linkedEnabled,
  listNumbers,
  pairingView,
  startPairing,
  statusView,
  targetsView,
  unlink,
} from '../../services/whatsapp-linked.js';
import { linkedStore } from '../../services/whatsapp-linked-redis.js';
import type { HonoEnv } from '../../hono-types.js';

export const whatsappLinkedRoute = new Hono<HonoEnv>();

const NOT_FOUND = { error: 'Connection not found' } as const;
const UNAVAILABLE = { error: 'Linking a phone is not available right now. Please try again in a moment.' } as const;
const uuid = z.string().uuid();

function isRedisFailure(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'MaxRetriesPerRequestError' ||
    /^(Connection is closed|Command timed out|connect ECONNREFUSED)/i.test(err.message)
  );
}

/** Redis holds the QR code and the requests to the linking process; when it is down the person is told plainly. */
async function withStore(c: Context<HonoEnv>, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (err) {
    if (isRedisFailure(err)) {
      return c.json(UNAVAILABLE, 503);
    }
    throw err;
  }
}

async function switchedOff(c: Context<HonoEnv>): Promise<Response | null> {
  return (await linkedEnabled(getDb(), c.get('orgId'))) ? null : c.json({ error: SWITCHED_OFF }, 403);
}

whatsappLinkedRoute.get('/availability', orgContext, async (c) => {
  return c.json({ available: await linkedEnabled(getDb(), c.get('orgId')), noticeVersion: NOTICE_VERSION });
});

whatsappLinkedRoute.get('/numbers', orgContext, async (c) => {
  return c.json({ numbers: await listNumbers(getDb(), c.get('orgId')) });
});

whatsappLinkedRoute.post(
  '/risk-acceptance',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', z.object({ noticeVersion: z.string().min(1).max(40) })),
  async (c) => {
    const off = await switchedOff(c);
    if (off) return off;
    if (c.req.valid('json').noticeVersion !== NOTICE_VERSION) {
      return c.json({ error: 'The notice has changed. Please read it again.' }, 400);
    }
    const acceptanceId = await acceptRisk(getDb(), { orgId: c.get('orgId'), userId: c.get('userId') });
    return c.json({ acceptanceId }, 201);
  },
);

const pairSchema = z.object({
  acceptanceId: uuid,
  method: z.enum(['qr', 'code']),
  phoneNumber: z.string().max(40).optional(),
  connectionId: uuid.optional(),
});

whatsappLinkedRoute.post(
  '/pair',
  orgContext,
  requireConnectorAdmin,
  rateLimit(20),
  zValidator('json', pairSchema),
  async (c) => {
    const off = await switchedOff(c);
    if (off) return off;
    return withStore(c, async () => {
      const result = await startPairing(getDb(), linkedStore(), {
        ...c.req.valid('json'),
        orgId: c.get('orgId'),
        userId: c.get('userId'),
      });
      return result.ok
        ? c.json({ connectionId: result.connectionId }, 201)
        : c.json({ error: result.error }, result.status);
    });
  },
);

whatsappLinkedRoute.get('/pair/:connectionId', orgContext, requireConnectorAdmin, async (c) => {
  const id = c.req.param('connectionId');
  if (!uuid.safeParse(id).success) return c.json(NOT_FOUND, 404);
  return withStore(c, async () => {
    const view = await pairingView(getDb(), linkedStore(), c.get('orgId'), id);
    return view ? c.json(view) : c.json(NOT_FOUND, 404);
  });
});

whatsappLinkedRoute.get('/:connectionId/targets', orgContext, requireConnectorAdmin, async (c) => {
  const id = c.req.param('connectionId');
  if (!uuid.safeParse(id).success) return c.json(NOT_FOUND, 404);
  const off = await switchedOff(c);
  if (off) return off;
  return withStore(c, async () => {
    const view = await targetsView(getDb(), linkedStore(), c.get('orgId'), id);
    return view ? c.json(view) : c.json(NOT_FOUND, 404);
  });
});

const targetsSchema = audienceRule(
  z.object({ jids: z.array(z.string().min(3).max(120)).min(1).max(200), ...envAndAudienceFields }),
);

whatsappLinkedRoute.post(
  '/:connectionId/targets',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', targetsSchema),
  async (c) => {
    const id = c.req.param('connectionId');
    if (!uuid.safeParse(id).success) return c.json(NOT_FOUND, 404);
    const off = await switchedOff(c);
    if (off) return off;
    const { jids, env, spaceId, audiences } = c.req.valid('json');
    const db = getDb();
    const add = await resolveAddRequest(db, callerOf(c), { spaceId, audiences });
    if (!add.ok) return c.json({ error: add.error }, add.status);
    return withStore(c, async () => {
      const result = await addTargets(db, linkedStore(), {
        orgId: c.get('orgId'),
        connectionId: id,
        jids,
        env,
        placement: add.placement,
      });
      if (!result.ok) return c.json({ error: result.error }, result.status);
      return c.json({ channelIds: result.channelIds, refused: result.refused }, 201);
    });
  },
);

whatsappLinkedRoute.get('/:connectionId/status', orgContext, async (c) => {
  const id = c.req.param('connectionId');
  if (!uuid.safeParse(id).success) return c.json(NOT_FOUND, 404);
  return withStore(c, async () => {
    const view = await statusView(getDb(), linkedStore(), c.get('orgId'), id);
    return view ? c.json(view) : c.json(NOT_FOUND, 404);
  });
});

whatsappLinkedRoute.delete('/:connectionId', orgContext, requireConnectorAdmin, async (c) => {
  const id = c.req.param('connectionId');
  if (!uuid.safeParse(id).success) return c.json(NOT_FOUND, 404);
  return withStore(c, async () => {
    return (await unlink(getDb(), linkedStore(), c.get('orgId'), id)) === 'ok'
      ? c.json({ ok: true })
      : c.json(NOT_FOUND, 404);
  });
});
