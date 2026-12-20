import { and, count, eq, inArray, isNull } from 'drizzle-orm';
import { announcements, channels, channelSpaceAssignments, reminderConfigs } from '../db/index.js';
import type { Db } from '../db/index.js';

/** Counts for the dashboard header: sent announcements, connected channels and active reminders, optionally for one space. */
export async function getOrgStats(db: Db, orgId: string, spaceId?: string) {
  const channelSubquery = spaceId
    ? db
        .select({ id: channelSpaceAssignments.channelId })
        .from(channelSpaceAssignments)
        .where(eq(channelSpaceAssignments.spaceId, spaceId))
    : null;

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
      .where(
        and(
          eq(channels.orgId, orgId),
          isNull(channels.removedAt),
          ...(channelSubquery ? [inArray(channels.id, channelSubquery)] : []),
        ),
      ),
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

  return {
    announcementsSent: Number(announcementRow?.n ?? 0),
    channelsConnected: Number(channelRow?.n ?? 0),
    activeReminders: Number(reminderRow?.n ?? 0),
  };
}
