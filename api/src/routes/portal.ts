import { Hono } from 'hono';
import { getDb } from '../database.js';
import { getAnnouncement } from '../repositories/announcements.js';
import { getChannel } from '../repositories/channels.js';
import { getOrg } from '../repositories/orgs.js';
import {
  findPortalTokenAcrossOrgs,
  listPartnerChannelPauses,
  listRecentDeliveriesToChannels,
  markDeliveryAcked,
  pausePartnerChannel,
  setSessionOrgContext,
  touchPortalToken,
  unpausePartnerChannel,
} from '../repositories/partner-portal.js';
import { getPartner, listPartnerChannels, updatePartnerPreferences } from '../repositories/partners.js';

const app = new Hono();

// GET /api/portal/:token — public, no auth
app.get('/:token', async (c) => {
  const { token } = c.req.param();
  const db = getDb();

  const portalToken = await findPortalTokenAcrossOrgs(db, token);
  if (!portalToken) return c.json({ error: 'Portal link not found' }, 404);

  // Set RLS context from token's org
  try {
    await setSessionOrgContext(db, portalToken.orgId);
  } catch {
    /* non-fatal */
  }

  // Update lastAccessedAt
  await touchPortalToken(db, portalToken.orgId, portalToken.id);

  const partner = await getPartner(db, portalToken.orgId, portalToken.partnerId);
  if (!partner) return c.json({ error: 'Partner not found' }, 404);

  const org = await getOrg(db, portalToken.orgId);

  // Load partner's channels with platform info
  const partnerChannels = await listPartnerChannels(db, portalToken.orgId, partner.id);
  const channelIds = partnerChannels.map((ch) => ch.id);

  // Load channel pauses for this partner
  const pauses = channelIds.length > 0 ? await listPartnerChannelPauses(db, partner.id, channelIds) : [];
  const pauseMap = new Map(pauses.map((p) => [p.channelId, p.pausedAt]));

  // Load recent sent announcements delivered to these channels (last 30 days)
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  let recentAnnouncements: {
    id: string;
    title: string;
    sentAt: Date | null;
    status: string;
  }[] = [];

  if (channelIds.length > 0) {
    const logs = await listRecentDeliveriesToChannels(db, portalToken.orgId, channelIds, since);

    // Filter is already applied in the query via inArray — deduplicate by announcement
    const filteredLogs = logs;

    // Fetch announcement titles
    const annIds = [...new Set(filteredLogs.map((l) => l.announcementId))];
    for (const annId of annIds) {
      const ann = await getAnnouncement(db, annId, portalToken.orgId);
      if (ann) {
        const log = filteredLogs.find((l) => l.announcementId === annId);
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
    partner: {
      name: partner.name,
      preferredLanguage: partner.preferredLanguage ?? 'en',
      preferredChannelId: partner.preferredChannelId ?? null,
    },
    channels: partnerChannels.map((ch) => ({
      id: ch.id,
      platform: ch.platform,
      name: ch.name,
      pausedAt: pauseMap.get(ch.id)?.toISOString() ?? null,
    })),
    announcements: recentAnnouncements,
  });
});

// POST /api/portal/:token/ack/:announcementId — partner confirms receipt
app.post('/:token/ack/:announcementId', async (c) => {
  const { token, announcementId } = c.req.param();
  const db = getDb();

  const portalToken = await findPortalTokenAcrossOrgs(db, token);
  if (!portalToken) return c.json({ error: 'Portal link not found' }, 404);

  // Update all delivery_log rows for this partner's channels + this announcement to 'acked'
  const announcement = await getAnnouncement(db, announcementId, portalToken.orgId);
  if (!announcement) return c.json({ error: 'Announcement not found' }, 404);

  const partnerChannels = await listPartnerChannels(db, portalToken.orgId, portalToken.partnerId);

  for (const ch of partnerChannels) {
    await markDeliveryAcked(db, announcementId, ch.id);
  }

  return c.json({ ok: true });
});

// PATCH /api/portal/:token/preferences — partner updates preferred channel + language
app.patch('/:token/preferences', async (c) => {
  const { token } = c.req.param();
  const db = getDb();

  const portalToken = await findPortalTokenAcrossOrgs(db, token);
  if (!portalToken) return c.json({ error: 'Portal link not found' }, 404);

  let body: {
    preferredChannelId?: string;
    preferredLanguage?: string;
    pauseChannelId?: string;
    unpauseChannelId?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400);
  }

  const partnerId = portalToken.partnerId;
  const orgId = portalToken.orgId;

  // Handle channel pause
  if (body.pauseChannelId && typeof body.pauseChannelId === 'string') {
    const ch = await getChannel(db, orgId, body.pauseChannelId);
    if (!ch || ch.partnerId !== partnerId) return c.json({ error: 'Channel not found for this partner' }, 400);

    await pausePartnerChannel(db, partnerId, body.pauseChannelId);
    return c.json({ ok: true });
  }

  // Handle channel unpause
  if (body.unpauseChannelId && typeof body.unpauseChannelId === 'string') {
    const ch = await getChannel(db, orgId, body.unpauseChannelId);
    if (!ch || ch.partnerId !== partnerId) return c.json({ error: 'Channel not found for this partner' }, 400);

    await unpausePartnerChannel(db, partnerId, body.unpauseChannelId);
    return c.json({ ok: true });
  }

  const updates: Record<string, unknown> = {};
  if (body.preferredLanguage && typeof body.preferredLanguage === 'string') {
    updates['preferredLanguage'] = body.preferredLanguage;
  }
  if (body.preferredChannelId && typeof body.preferredChannelId === 'string') {
    const ch = await getChannel(db, orgId, body.preferredChannelId);
    if (!ch || ch.partnerId !== partnerId) return c.json({ error: 'Channel not found for this partner' }, 400);
    updates['preferredChannelId'] = body.preferredChannelId;
  }

  if (Object.keys(updates).length === 0) return c.json({ error: 'Nothing to update' }, 400);

  try {
    await updatePartnerPreferences(db, orgId, partnerId, updates);
    return c.json({ ok: true });
  } catch {
    return c.json({ error: 'Failed to save preferences' }, 500);
  }
});

export { app as portalRoute };
