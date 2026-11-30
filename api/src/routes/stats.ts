import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, count, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { announcements, channels, channelSpaceAssignments, reminderConfigs } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const statsRoute = new Hono<HonoEnv>();

statsRoute.use(orgContext);

statsRoute.get('/', zValidator('query', z.object({ spaceId: z.string().uuid().optional() })), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();

  const channelSubquery = spaceId
    ? db
        .select({ id: channelSpaceAssignments.channelId })
        .from(channelSpaceAssignments)
        .where(eq(channelSpaceAssignments.spaceId, spaceId))
    : null;

  try {
    const [[announcementRow], [channelRow], [reminderRow]] = await Promise.all([
      db
        .select({ n: count() })
        .from(announcements)
        .where(
          and(
            eq(announcements.orgId, orgId),
            eq(announcements.status, 'sent'),
            ...(spaceId ? [eq(announcements.spaceId, spaceId)] : []),
          ),
        ),
      db
        .select({ n: count() })
        .from(channels)
        .where(and(eq(channels.orgId, orgId), ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : []))),
      db
        .select({ n: count() })
        .from(reminderConfigs)
        .where(
          and(
            eq(reminderConfigs.orgId, orgId),
            eq(reminderConfigs.status, 'active'),
            ...(spaceId ? [eq(reminderConfigs.spaceId, spaceId)] : []),
          ),
        ),
    ]);

    return c.json({
      announcementsSent: Number(announcementRow?.n ?? 0),
      channelsConnected: Number(channelRow?.n ?? 0),
      activeReminders: Number(reminderRow?.n ?? 0),
    });
  } catch {
    return c.json({ error: 'Failed to load stats' }, 500);
  }
});
