import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, sql, count } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, channelSpaceAssignments, channelHealth, platformConnections, orgs, deliveryLog, announcementAcks } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { checkChannelLimit } from '../middleware/plan-limits.js';
import {
  getChannelsByOrg,
  getChannelsBySpace,
  assignChannelToSpace,
} from '../repositories/channels.js';
import type { HonoEnv } from '../hono-types.js';

export const channelsRoute = new Hono<HonoEnv>();

channelsRoute.use(orgContext);

// List all channels in the org (optionally filtered by space).
channelsRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.query() as { spaceId?: string };
  const db = getDb();

  const rows = spaceId
    ? await getChannelsBySpace(db, spaceId, orgId)
    : await getChannelsByOrg(db, orgId);

  return c.json({ channels: rows });
});

const assignSchema = z.object({
  spaceId: z.string().uuid(),
  isPrimary: z.boolean().default(true),
});

// Assign a channel to a space (counts against channel cap).
channelsRoute.post('/:channelId/assign', zValidator('json', assignSchema), async c => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const channelId = c.req.param('channelId');
  const { spaceId, isPrimary } = c.req.valid('json');
  const db = getDb();

  try {
    await checkChannelLimit(db, orgId);
  } catch (err) {
    return c.json({ error: String(err) }, 402);
  }

  const assignment = await assignChannelToSpace(
    db,
    channelId,
    spaceId,
    userId,
    isPrimary
  );
  return c.json({ assignment }, 201);
});

const patchChannelSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  env: z.enum(['live', 'test']).optional(),
  monitor: z.boolean().optional(),
  sendOnly: z.boolean().optional(),
  noiseThreshold: z.enum(['strict', 'balanced', 'permissive']).optional(),
  partnerId: z.string().uuid().nullable().optional(),
});

// Update channel settings.
channelsRoute.patch('/:channelId', zValidator('json', patchChannelSchema), async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Channel not found' }, 404);

  const [updated] = await db
    .update(channels)
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.env !== undefined && { env: body.env }),
      ...(body.monitor !== undefined && { monitor: body.monitor }),
      ...(body.sendOnly !== undefined && { sendOnly: body.sendOnly }),
      ...(body.noiseThreshold !== undefined && { noiseThreshold: body.noiseThreshold }),
      ...(body.partnerId !== undefined && { partnerId: body.partnerId }),
    })
    .where(and(eq(channels.id, channelId), eq(channels.orgId, orgId)))
    .returning();

  return c.json({ channel: updated });
});

// Delete a channel.
channelsRoute.delete('/:channelId', async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const db = getDb();

  const existing = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Channel not found' }, 404);

  await db.delete(channels).where(and(eq(channels.id, channelId), eq(channels.orgId, orgId)));
  return c.json({ deleted: true });
});

// ── Channel-space assignment ──────────────────────────────────────────────────

const channelSpaceSchema = z.object({
  spaceId: z.string().uuid(),
  isPrimary: z.boolean().default(false),
  shareMode: z.enum(['send_enabled', 'view_only']).optional(),
});

// POST /channels/:id/spaces — assign channel to an additional space
channelsRoute.post('/:channelId/spaces', zValidator('json', channelSpaceSchema), async c => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const channelId = c.req.param('channelId');
  const { spaceId, isPrimary, shareMode } = c.req.valid('json');
  const db = getDb();

  const channel = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  const existing = await db.query.channelSpaceAssignments.findFirst({
    where: and(
      eq(channelSpaceAssignments.channelId, channelId),
      eq(channelSpaceAssignments.spaceId, spaceId),
    ),
  });
  if (existing) return c.json({ error: 'Channel already assigned to this space' }, 409);

  const [assignment] = await db.insert(channelSpaceAssignments).values({
    channelId,
    spaceId,
    isPrimary,
    ...(shareMode !== undefined && { shareMode }),
    assignedBy: userId,
  }).returning();

  return c.json({ assignment }, 201);
});

// DELETE /channels/:id/spaces/:spaceId — remove assignment
channelsRoute.delete('/:channelId/spaces/:spaceId', async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const spaceId = c.req.param('spaceId');
  const db = getDb();

  const channel = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  const existing = await db.query.channelSpaceAssignments.findFirst({
    where: and(
      eq(channelSpaceAssignments.channelId, channelId),
      eq(channelSpaceAssignments.spaceId, spaceId),
    ),
  });
  if (!existing) return c.json({ error: 'Assignment not found' }, 404);

  await db
    .delete(channelSpaceAssignments)
    .where(and(
      eq(channelSpaceAssignments.channelId, channelId),
      eq(channelSpaceAssignments.spaceId, spaceId),
    ));

  return c.json({ deleted: true });
});

// GET /channels/:channelId/onboarding-kit — partner onboarding instructions (§5.15)
channelsRoute.get('/:channelId/onboarding-kit', async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const db = getDb();

  const channel = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  const conn = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, channel.platformConnectionId),
  });
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { name: true, displayName: true },
  });
  const orgName = org?.displayName ?? org?.name ?? 'Your partner';
  const connMeta = conn?.meta as Record<string, string> | null;

  const subject = `Updates from ${orgName} — how to receive them`;
  let body = '';
  let deeplink: string | undefined;

  switch (channel.platform) {
    case 'slack':
      body = `Hi,\n\nWe've connected a bot to your Slack workspace. You'll receive announcements from ${orgName} in the #${channel.name} channel.\n\nNo action required — just watch for our messages.`;
      break;
    case 'telegram':
      body = `Hi,\n\nWe've connected to your "${channel.name}" Telegram group. ${orgName} will send you important updates here.\n\nWhen you receive a message, react with ✅ to confirm you've seen it.`;
      break;
    case 'whatsapp': {
      const waNumber = (connMeta?.['fromNumber'] ?? '').replace(/\D/g, '');
      deeplink = waNumber ? `https://wa.me/${waNumber}?text=Hello` : undefined;
      body = `Hi,\n\nTo receive updates from ${orgName} on WhatsApp:\n\n1. Save this number as "${orgName}" in your contacts.\n2. Send us a message to start the conversation${deeplink ? `: ${deeplink}` : '.'}\n\nIf you don't save the contact, our messages may not arrive.`;
      break;
    }
    case 'email': {
      const fromEmail = connMeta?.['fromEmail'] as string | undefined;
      body = `Hi,\n\nYou'll receive announcements from ${orgName}.${fromEmail ? `\n\nSender: ${fromEmail}\n\nAdd this address to your contacts to ensure our messages reach your inbox.` : ''}`;
      break;
    }
    case 'sms': {
      const fromNumber = connMeta?.['fromNumber'] ?? '';
      body = `Hi,\n\nYou'll receive text messages from ${orgName}${fromNumber ? ` (${fromNumber})` : ''}.\n\nReply STOP at any time to unsubscribe.`;
      break;
    }
    case 'discord':
      body = `Hi,\n\nWe've connected a bot to your "${channel.name}" Discord server. ${orgName} will post announcements there.\n\nNo action required.`;
      break;
    case 'teams':
      body = `Hi,\n\nWe've connected to your Teams channel "${channel.name}". ${orgName} will post announcements there.\n\nNo action required.`;
      break;
    case 'line': {
      const lineOfficialAccountId = connMeta?.['officialAccountId'] ?? '';
      deeplink = lineOfficialAccountId ? `https://line.me/R/ti/p/${lineOfficialAccountId}` : undefined;
      body = `Hi,\n\nTo receive updates from ${orgName} on LINE:\n\n` +
        `1. Add our Official Account as a friend${deeplink ? `: ${deeplink}` : '.'}\n` +
        `2. If you're a group admin, add the account to the group by tapping the ＋ icon inside the group and searching for "${orgName}".\n\n` +
        `Once added, you'll receive announcements directly in your group or DMs.`;
      break;
    }
    case 'viber': {
      const viberUri = connMeta?.['botUri'] ?? '';
      deeplink = viberUri ? `viber://pa?chatURI=${viberUri}` : undefined;
      body = `Hi,\n\nTo receive updates from ${orgName} on Viber:\n\n` +
        `1. Open Viber and search for "${channel.name}".\n` +
        (deeplink ? `   Or tap this link to add us directly: ${deeplink}\n` : '') +
        `2. Tap Subscribe or Send Message to start the connection.\n\n` +
        `You'll receive announcements directly in Viber.`;
      break;
    }
    case 'mattermost':
      body = `Hi,\n\nWe've connected to your "${channel.name}" Mattermost channel. ${orgName} will post announcements there.\n\nNo action required.`;
      break;
    case 'rocketchat':
      body = `Hi,\n\nWe've connected to your "${channel.name}" Rocket.Chat channel. ${orgName} will post announcements there.\n\nNo action required.`;
      break;
    default:
      body = `Hi,\n\nYou'll receive messages from ${orgName} via ${channel.platform} in "${channel.name}".\n\nNo action required.`;
  }

  return c.json({
    platform: channel.platform,
    channelName: channel.name,
    subject,
    body,
    ...(deeplink !== undefined && { deeplink }),
  });
});


// GET /channels/:id/effectiveness — effectiveness score (0–100) based on delivery + confirmation + response time
channelsRoute.get('/:id/effectiveness', async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('id');
  const db = getDb();

  const channel = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
    columns: { id: true },
  });
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  try {
    const [stats] = await db
      .select({
        total: count(deliveryLog.id),
        delivered: sql<number>`sum(case when ${deliveryLog.status} = 'sent' then 1 else 0 end)`,
        failed: sql<number>`sum(case when ${deliveryLog.status} in ('failed','permanently_failed') then 1 else 0 end)`,
      })
      .from(deliveryLog)
      .where(eq(deliveryLog.channelId, channelId));

    const total = Number(stats?.total ?? 0);
    const delivered = Number(stats?.delivered ?? 0);
    const deliveredRate = total > 0 ? delivered / total : 1;

    const [ackStats] = await db
      .select({ confirmed: count(announcementAcks.id) })
      .from(announcementAcks)
      .where(and(eq(announcementAcks.channelId, channelId), sql`${announcementAcks.status} = 'acknowledged'`));

    const confirmed = Number(ackStats?.confirmed ?? 0);
    const confirmationRate = delivered > 0 ? Math.min(confirmed / delivered, 1) : 0;

    const score = Math.round(deliveredRate * 60 + confirmationRate * 40);

    return c.json({ score, deliveredRate, confirmationRate, total, delivered, confirmed });
  } catch {
    return c.json({ error: 'Failed to compute effectiveness' }, 500);
  }
});

// POST /channels/:id/reset-circuit — reset a circuit-broken channel so sends resume
channelsRoute.post('/:id/reset-circuit', async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('id');
  const db = getDb();

  const channel = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
    columns: { id: true },
  });
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  await db
    .update(channelHealth)
    .set({
      circuitOpen: false,
      circuitOpenAt: null,
      circuitOpenReason: null,
      failureCount24h: 0,
      status: 'connected',
    })
    .where(eq(channelHealth.channelId, channelId));

  return c.json({ reset: true });
});
