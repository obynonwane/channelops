import { Hono } from 'hono';
import { eq, and, count } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { announcements, channels, reminderConfigs } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const statsRoute = new Hono<HonoEnv>();

statsRoute.use(orgContext);

statsRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  try {
    const [[announcementRow], [channelRow], [reminderRow]] = await Promise.all([
      db
        .select({ n: count() })
        .from(announcements)
        .where(and(eq(announcements.orgId, orgId), eq(announcements.status, 'sent'))),
      db
        .select({ n: count() })
        .from(channels)
        .where(eq(channels.orgId, orgId)),
      db
        .select({ n: count() })
        .from(reminderConfigs)
        .where(and(eq(reminderConfigs.orgId, orgId), eq(reminderConfigs.status, 'active'))),
    ]);

    return c.json({
      announcementsSent: Number(announcementRow?.n ?? 0),
      channelsConnected: Number(channelRow?.n ?? 0),
      activeReminders:   Number(reminderRow?.n ?? 0),
    });
  } catch {
    return c.json({ error: 'Failed to load stats' }, 500);
  }
});
