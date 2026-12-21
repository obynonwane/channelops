import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';
import { searchOrg } from '../repositories/search.js';
import { callerOf, resolveSpaceScope } from '../lib/space-access.js';
export const searchRoute = new Hono<HonoEnv>();
searchRoute.use(orgContext);

const searchSchema = z.object({
  q: z.string().min(1).max(200),
  spaceId: z.string().uuid().optional(),
});

searchRoute.get('/', zValidator('query', searchSchema), async (c) => {
  const orgId = c.get('orgId');
  const { q, spaceId } = c.req.valid('query');
  const db = getDb();

  try {
    const scope = await resolveSpaceScope(db, { orgId, userId: c.get('userId'), orgRole: c.get('orgRole') }, spaceId);
    if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
    const { announcementResults, partnerResults, channelResults, conversationResults } = await searchOrg(
      db,
      orgId,
      q,
      scope,
    );

    return c.json({
      announcements: announcementResults,
      partners: partnerResults,
      channels: channelResults,
      conversations: conversationResults.map((m) => ({
        id: m.id,
        subject: m.body.slice(0, 100),
        status: m.status,
        classification: m.classification,
      })),
    });
  } catch {
    return c.json({ error: 'Search failed' }, 500);
  }
});
