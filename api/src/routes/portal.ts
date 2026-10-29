import { Hono } from 'hono';
import { eq, and, gte, desc, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  partnerPortalTokens,
  partners,
  orgs,
  channels,
  announcements,
  deliveryLog,
} from '../db/index.js';

const app = new Hono();

// GET /api/portal/:token — public, no auth
app.get('/:token', async c => {
  const { token } = c.req.param();
  const db = getDb();

  const portalToken = await db.query.partnerPortalTokens.findFirst({
    where: eq(partnerPortalTokens.token, token),
  });
  if (!portalToken) return c.json({ error: 'Portal link not found' }, 404);

  // Update lastAccessedAt
  await db
    .update(partnerPortalTokens)
    .set({ lastAccessedAt: new Date() })
    .where(eq(partnerPortalTokens.id, portalToken.id));

  const partner = await db.query.partners.findFirst({
    where: eq(partners.id, portalToken.partnerId),
  });
  if (!partner) return c.json({ error: 'Partner not found' }, 404);

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, portalToken.orgId),
    columns: { name: true, displayName: true, logoUrl: true },
  });

  // Load partner's channels
  const partnerChannels = await db.query.channels.findMany({
    where: and(eq(channels.orgId, portalToken.orgId), eq(channels.partnerId, partner.id)),
    columns: { id: true },
  });
  const channelIds = partnerChannels.map(ch => ch.id);

  // Load recent sent announcements delivered to these channels (last 30 days)
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  let recentAnnouncements: {
    id: string;
    title: string;
    sentAt: Date | null;
    status: string;
  }[] = [];

  if (channelIds.length > 0) {
    const logs = await db
      .select({
        announcementId: deliveryLog.announcementId,
        channelId: deliveryLog.channelId,
        sentAt: deliveryLog.sentAt,
        status: deliveryLog.status,
      })
      .from(deliveryLog)
      .innerJoin(announcements, eq(deliveryLog.announcementId, announcements.id))
      .where(
        and(
          eq(announcements.orgId, portalToken.orgId),
          inArray(deliveryLog.channelId, channelIds),
          gte(deliveryLog.sentAt, since)
        )
      )
      .orderBy(desc(deliveryLog.sentAt))
      .limit(20);

    // Filter is already applied in the query via inArray — deduplicate by announcement
    const filteredLogs = logs;

    // Fetch announcement titles
    const annIds = [...new Set(filteredLogs.map(l => l.announcementId))];
    for (const annId of annIds) {
      const ann = await db.query.announcements.findFirst({
        where: eq(announcements.id, annId),
        columns: { id: true, title: true, status: true },
      });
      if (ann) {
        const log = filteredLogs.find(l => l.announcementId === annId);
        recentAnnouncements.push({
          id: ann.id,
          title: ann.title,
          sentAt: log?.sentAt ?? null,
          status: ann.status,
        });
      }
    }
  }

  return c.json({
    org: {
      name: org?.displayName ?? org?.name ?? 'Your partner',
      logoUrl: org?.logoUrl ?? null,
    },
    partner: { name: partner.name },
    announcements: recentAnnouncements,
  });
});

// POST /api/portal/:token/ack/:announcementId — partner confirms receipt
app.post('/:token/ack/:announcementId', async c => {
  const { token, announcementId } = c.req.param();
  const db = getDb();

  const portalToken = await db.query.partnerPortalTokens.findFirst({
    where: eq(partnerPortalTokens.token, token),
  });
  if (!portalToken) return c.json({ error: 'Portal link not found' }, 404);

  // Update all delivery_log rows for this partner's channels + this announcement to 'acked'
  const partnerChannels = await db.query.channels.findMany({
    where: and(eq(channels.orgId, portalToken.orgId), eq(channels.partnerId, portalToken.partnerId)),
    columns: { id: true },
  });

  for (const ch of partnerChannels) {
    await db
      .update(deliveryLog)
      .set({ status: 'acked' })
      .where(
        and(
          eq(deliveryLog.announcementId, announcementId),
          eq(deliveryLog.channelId, ch.id)
        )
      );
  }

  return c.json({ ok: true });
});

export { app as portalRoute };
