import { and, eq, ilike, isNull, or } from 'drizzle-orm';
import { partnerNotRemoved } from '../lib/partner-visibility.js';
import { announcements, channels, monitoredMessages, partners } from '../db/schema.js';
import type { Db } from '../db/index.js';
import type { SpaceScope } from '../lib/space-access.js';
import { channelInScope, spaceInScope } from './space-channels.js';

/** Up to five matches each across the organisation's announcements, partners, channels and conversations. */
export async function searchOrg(db: Db, orgId: string, q: string, scope: SpaceScope) {
  const [announcementResults, partnerResults, channelResults, conversationResults] = await Promise.all([
    db
      .select({
        id: announcements.id,
        title: announcements.title,
        status: announcements.status,
        createdAt: announcements.createdAt,
      })
      .from(announcements)
      .where(
        and(
          eq(announcements.orgId, orgId),
          spaceInScope(announcements.spaceId, scope),
          or(ilike(announcements.title, `%${q}%`), ilike(announcements.source, `%${q}%`)),
        ),
      )
      .limit(5),
    db
      .select({ id: partners.id, name: partners.name })
      .from(partners)
      .where(
        and(
          eq(partners.orgId, orgId),
          spaceInScope(partners.spaceId, scope),
          partnerNotRemoved(),
          ilike(partners.name, `%${q}%`),
        ),
      )
      .limit(5),
    db
      .select({ id: channels.id, name: channels.name, platform: channels.platform })
      .from(channels)
      .where(
        and(
          eq(channels.orgId, orgId),
          channelInScope(db, channels.id, scope),
          isNull(channels.removedAt),
          ilike(channels.name, `%${q}%`),
        ),
      )
      .limit(5),
    db
      .select({
        id: monitoredMessages.id,
        body: monitoredMessages.body,
        status: monitoredMessages.status,
        classification: monitoredMessages.classification,
      })
      .from(monitoredMessages)
      .where(
        and(
          eq(monitoredMessages.orgId, orgId),
          channelInScope(db, monitoredMessages.channelId, scope),
          ilike(monitoredMessages.body, `%${q}%`),
        ),
      )
      .limit(5),
  ]);
  return { announcementResults, partnerResults, channelResults, conversationResults };
}
