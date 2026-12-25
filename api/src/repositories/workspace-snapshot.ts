import { and, count, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import {
  announcements,
  askLog,
  channels,
  deliveryLog,
  frequencyLog,
  monitoredMessages,
  partners,
} from '../db/schema.js';
import { getOrg } from './orgs.js';
import type { Db } from '../db/index.js';
import { partnerNotRemoved } from '../lib/partner-visibility.js';
import type { SpaceScope } from '../lib/space-access.js';
import { channelInScope, spaceInScope } from './space-channels.js';

/**
 * What the AI assistant is shown about an organisation: its name and plan, announcements from the last 30 days with
 * delivery counts, and a few totals. Every query is scoped to `orgId` (delivery counts through its announcements).
 */
export async function loadWorkspaceSnapshotData(db: Db, orgId: string, scope: SpaceScope) {
  const org = await getOrg(db, orgId);

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const recentAnnouncements = await db.query.announcements.findMany({
    where: and(
      eq(announcements.orgId, orgId),
      gte(announcements.createdAt, thirtyDaysAgo),
      spaceInScope(announcements.spaceId, scope),
    ),
    columns: { id: true, title: true, emailSubject: true, status: true, createdAt: true, sendAt: true },
    limit: 50,
  });

  const announcementIds = recentAnnouncements.map((a) => a.id);
  const deliveryStats =
    announcementIds.length > 0
      ? await db
          .select({
            announcementId: deliveryLog.announcementId,
            total: count(),
            delivered: sql<number>`cast(count(*) filter (where ${deliveryLog.status} = 'sent' or ${deliveryLog.status} = 'delivered') as int)`,
            failed: sql<number>`cast(count(*) filter (where ${deliveryLog.status} = 'failed' or ${deliveryLog.status} = 'permanently_failed') as int)`,
            pending: sql<number>`cast(count(*) filter (where ${deliveryLog.status} = 'pending' or ${deliveryLog.status} = 'sending') as int)`,
          })
          .from(deliveryLog)
          .where(inArray(deliveryLog.announcementId, announcementIds))
          .groupBy(deliveryLog.announcementId)
      : [];

  const [partnerCount] = await db
    .select({ total: count() })
    .from(partners)
    .where(and(eq(partners.orgId, orgId), partnerNotRemoved(), spaceInScope(partners.spaceId, scope)));
  const [channelCount] = await db
    .select({ total: count() })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), isNull(channels.removedAt), channelInScope(db, channels.id, scope)));
  const [openConvs] = await db
    .select({ total: count() })
    .from(monitoredMessages)
    .where(
      and(
        eq(monitoredMessages.orgId, orgId),
        channelInScope(db, monitoredMessages.channelId, scope),
        eq(monitoredMessages.status, 'pending'),
      ),
    );
  const [resolvedConvs] = await db
    .select({ total: count() })
    .from(monitoredMessages)
    .where(
      and(
        eq(monitoredMessages.orgId, orgId),
        channelInScope(db, monitoredMessages.channelId, scope),
        eq(monitoredMessages.status, 'resolved'),
      ),
    );
  const [freqHits] = await db
    .select({ total: count() })
    .from(frequencyLog)
    .where(
      and(
        eq(frequencyLog.orgId, orgId),
        gte(frequencyLog.sentAt, sevenDaysAgo),
        scope
          ? inArray(
              frequencyLog.partnerId,
              db.select({ id: partners.id }).from(partners).where(spaceInScope(partners.spaceId, scope)),
            )
          : undefined,
      ),
    );

  return { org, recentAnnouncements, deliveryStats, partnerCount, channelCount, openConvs, resolvedConvs, freqHits };
}

export async function recordAsk(
  db: Db,
  data: { orgId: string; spaceId?: string; userId: string; question: string; answer: string },
) {
  await db.insert(askLog).values({
    orgId: data.orgId,
    ...(data.spaceId && { spaceId: data.spaceId }),
    userId: data.userId,
    question: data.question,
    answer: data.answer,
  });
}
