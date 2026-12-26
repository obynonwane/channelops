import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import {
  canChangeChannelSetting,
  canRemoveChannel,
  canSeeChannel,
  refusePatchChannel,
} from '../services/channel-settings.js';
import { orgContext } from '../middleware/org-context.js';
import {
  BELONGS_ELSEWHERE,
  assignChannelToSpace,
  listChannelSpaceIds,
  createChannelSpaceAssignment,
  deleteChannel,
  getChannel,
  getChannelSpaceAssignment,
  getUnplacedChannels,
  removeChannelSpaceAssignment,
  resetChannelCircuit,
  setMonitorForPlatform,
} from '../repositories/channels.js';
import { countChannelConfirmations, getChannelDeliveryStats } from '../repositories/channel-stats.js';
import { effectivenessScore } from '../lib/effectiveness.js';
import { getOrg } from '../repositories/orgs.js';
import { getPlatformConnection } from '../repositories/platform-connections.js';
import { getSpace, listUserSpaceIds } from '../repositories/spaces.js';
import { callerOf, canOperateSpace, isOrgAdmin, resolveAddSpace, resolveSpaceScope } from '../lib/space-access.js';
import { BAD_CURSOR_MESSAGE, pageQuery, searchQuery } from '../lib/paging.js';
import { channelHealthOf, channelsPage } from '../services/channel-list.js';
import { requireSender } from '../middleware/space-access.js';
import {
  audienceNameSchema,
  changeChannelAudiences,
  giveAudiencesByName,
  needsAudienceIn,
} from '../services/audiences.js';
import { PICK_AUDIENCE } from '../repositories/audiences.js';
import { updateChannelSettings } from '../services/channel-env.js';
import type { HonoEnv } from '../hono-types.js';

export const channelsRoute = new Hono<HonoEnv>();

channelsRoute.use(orgContext);

async function visibleChannel(c: Context<HonoEnv>, channelId: string) {
  const db = getDb();
  const channel = await getChannel(db, c.get('orgId'), channelId);
  return channel && (await canSeeChannel(db, callerOf(c), channelId)) ? channel : undefined;
}

const NO_ACCESS_TO_REMOVE = 'You need to run every Space this channel is in to remove it.';
const NO_ACCESS_TO_CHANGE = 'You do not have access to change this channel.';

const listQuery = pageQuery.extend({
  spaceId: z.string().optional(),
  q: searchQuery,
  audienceId: z.string().uuid().optional(),
  platform: z.string().max(40).optional(),
  connectionId: z.string().uuid().optional(),
  status: z.enum(['connected', 'disconnected']).optional(),
});

// List channels, one page at a time, in name order.
channelsRoute.get('/', zValidator('query', listQuery), async (c) => {
  const { spaceId, limit, cursor, ...filter } = c.req.valid('query');
  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
  if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
  const page = await channelsPage(db, c.get('orgId'), { ...filter, scope }, { limit, cursor, spaceId });
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  return c.json(page);
});

// How many channels each platform has and how many are disconnected.
channelsRoute.get('/health-summary', zValidator('query', z.object({ spaceId: z.string().optional() })), async (c) => {
  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), c.req.valid('query').spaceId);
  if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
  return c.json({ platforms: await channelHealthOf(db, c.get('orgId'), scope) });
});

channelsRoute.put(
  '/:channelId/audiences',
  requireSender('Only people who can send announcements can change audiences.'),
  zValidator('param', z.object({ channelId: z.string().uuid() })),
  zValidator('json', z.object({ audienceIds: z.array(z.string().uuid()), spaceId: z.string().uuid().optional() })),
  async (c) => {
    const { channelId } = c.req.valid('param');
    const db = getDb();
    if (!(await getChannel(db, c.get('orgId'), channelId)))
      return c.json({ error: 'Channel or audience not found' }, 404);
    if (!(await canChangeChannelSetting(db, callerOf(c), channelId))) {
      return c.json({ error: NO_ACCESS_TO_CHANGE }, 403);
    }
    const { audienceIds, spaceId } = c.req.valid('json');
    const space = await resolveAddSpace(db, callerOf(c), spaceId);
    if ('error' in space) return c.json({ error: space.error }, space.status);
    const result = await changeChannelAudiences(
      db,
      { orgId: c.get('orgId'), spaceId: space.spaceId },
      channelId,
      audienceIds,
    );
    if (result === 'not_found') return c.json({ error: 'Channel or audience not found' }, 404);
    if (result === 'needs_audience') return c.json({ error: PICK_AUDIENCE }, 400);
    return c.json({ ok: true });
  },
);

channelsRoute.get('/unplaced', async (c) => {
  const db = getDb();
  const memberships = isOrgAdmin(c.get('orgRole')) ? [] : await listUserSpaceIds(db, c.get('userId'));
  const mayPlace =
    isOrgAdmin(c.get('orgRole')) || memberships.some((m) => m.role === 'space_admin' || m.role === 'space_operator');
  if (!mayPlace) return c.json({ channels: [] });
  return c.json({ channels: await getUnplacedChannels(db, c.get('orgId')) });
});

const assignSchema = z.object({
  spaceId: z.string().uuid(),
  isPrimary: z.boolean().default(true),
  audiences: z.array(audienceNameSchema).max(50).default([]),
});

/** True when the channel already sits in a team the caller does not run: putting it elsewhere would take it from them. */
async function takesOverChannel(
  db: ReturnType<typeof getDb>,
  who: { userId: string; orgRole: string | null | undefined; channelId: string; spaceId: string },
): Promise<boolean> {
  if (isOrgAdmin(who.orgRole)) return false;
  const placed = (await listChannelSpaceIds(db, who.channelId)).filter((id) => id !== who.spaceId);
  for (const other of placed) {
    if (!(await canOperateSpace(db, who.userId, who.orgRole, other))) return true;
  }
  return false;
}

const NO_ACCESS_TO_ADD = 'You do not have access to add channels to that Space.';

/** The refusal for putting a channel into a Space the caller does not run, or taking it from one they do not run. */
async function refusePlacement(
  db: ReturnType<typeof getDb>,
  who: { orgId: string; userId: string; orgRole: string | null | undefined; channelId: string; spaceId: string },
): Promise<{ error: string; status: 403 | 404 } | null> {
  if (!(await getChannel(db, who.orgId, who.channelId))) return { error: 'Channel not found', status: 404 };
  if (!(await getSpace(db, who.spaceId, who.orgId))) return { error: 'Space not found', status: 404 };
  if (!(await canOperateSpace(db, who.userId, who.orgRole, who.spaceId)))
    return { error: NO_ACCESS_TO_ADD, status: 403 };
  if (await takesOverChannel(db, who)) return { error: BELONGS_ELSEWHERE, status: 403 };
  return null;
}

// Assign a channel to a space.
channelsRoute.post('/:channelId/assign', zValidator('json', assignSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const channelId = c.req.param('channelId');
  const { spaceId, isPrimary, audiences } = c.req.valid('json');
  const db = getDb();

  const refusal = await refusePlacement(db, { orgId, userId, orgRole: c.get('orgRole'), channelId, spaceId });
  if (refusal) return c.json({ error: refusal.error }, refusal.status);

  const where = { orgId, spaceId };
  const needsAudience = await needsAudienceIn(db, where, channelId, audiences);
  if (needsAudience === 'refuse') return c.json({ error: PICK_AUDIENCE }, 400);
  const assignment = await assignChannelToSpace(db, channelId, spaceId, userId, isPrimary);
  if (needsAudience === 'give') await giveAudiencesByName(db, where, userId, channelId, audiences);
  return c.json({ assignment }, 201);
});

const patchChannelSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  env: z.enum(['live', 'test']).optional(),
  monitor: z.boolean().optional(),
  sendOnly: z.boolean().optional(),
  noiseThreshold: z.enum(['strict', 'balanced', 'permissive']).optional(),
  partnerId: z.string().uuid().nullable().optional(),
  audiences: z.array(audienceNameSchema).max(50).optional(),
});

const monitorPlatformSchema = z.object({
  platform: z.string().min(1).max(40),
  spaceId: z.string().uuid(),
  monitor: z.boolean(),
});

// Turn "See partner replies" on or off for every channel of one platform in a Space. Registered before '/:channelId'.
channelsRoute.patch('/monitor', zValidator('json', monitorPlatformSchema), async (c) => {
  const orgId = c.get('orgId');
  const { platform, spaceId, monitor } = c.req.valid('json');
  const db = getDb();

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Space not found' }, 404);
  if (!(await canOperateSpace(db, c.get('userId'), c.get('orgRole'), spaceId))) {
    return c.json({ error: 'You do not have access to change channels in that Space.' }, 403);
  }
  return c.json(await setMonitorForPlatform(db, orgId, { spaceId, platform, monitor }));
});

// Update channel settings.
channelsRoute.patch('/:channelId', zValidator('json', patchChannelSchema), async (c) => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await getChannel(db, orgId, channelId);
  if (!existing) return c.json({ error: 'Channel not found' }, 404);

  const caller = callerOf(c);
  const refusal = await refusePatchChannel(db, { orgId, caller, channelId, body });
  if (refusal) return c.json({ error: refusal.error }, refusal.status);

  const result = await updateChannelSettings(db, {
    caller,
    channel: existing,
    audiences: body.audiences,
    changes: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.env !== undefined && { env: body.env }),
      ...(body.monitor !== undefined && { monitor: body.monitor }),
      ...(body.sendOnly !== undefined && { sendOnly: body.sendOnly }),
      ...(body.noiseThreshold !== undefined && { noiseThreshold: body.noiseThreshold }),
      ...(body.partnerId !== undefined && { partnerId: body.partnerId }),
    },
  });
  if (!result.ok) return c.json({ error: result.error }, 400);

  return c.json({ channel: result.channel });
});

// Delete a channel.
channelsRoute.delete('/:channelId', async (c) => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const db = getDb();

  if (!(await visibleChannel(c, channelId))) return c.json({ error: 'Channel not found' }, 404);
  if (!(await canRemoveChannel(db, callerOf(c), channelId))) return c.json({ error: NO_ACCESS_TO_REMOVE }, 403);

  await deleteChannel(db, orgId, channelId);
  return c.json({ deleted: true });
});

// ── Channel-space assignment ──────────────────────────────────────────────────

const channelSpaceSchema = z.object({
  spaceId: z.string().uuid(),
  isPrimary: z.boolean().default(false),
  shareMode: z.enum(['send_enabled', 'view_only']).optional(),
  audiences: z.array(audienceNameSchema).max(50).default([]),
});

// POST /channels/:id/spaces — assign channel to an additional space
channelsRoute.post('/:channelId/spaces', zValidator('json', channelSpaceSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const channelId = c.req.param('channelId');
  const { spaceId, isPrimary, shareMode, audiences } = c.req.valid('json');
  const db = getDb();

  const refusal = await refusePlacement(db, { orgId, userId, orgRole: c.get('orgRole'), channelId, spaceId });
  if (refusal) return c.json({ error: refusal.error }, refusal.status);

  const existing = await getChannelSpaceAssignment(db, channelId, spaceId);
  if (existing) return c.json({ error: 'Channel already assigned to this space' }, 409);

  const where = { orgId, spaceId };
  const needsAudience = await needsAudienceIn(db, where, channelId, audiences);
  if (needsAudience === 'refuse') return c.json({ error: PICK_AUDIENCE }, 400);

  const assignment = await createChannelSpaceAssignment(db, {
    channelId,
    spaceId,
    isPrimary,
    ...(shareMode !== undefined && { shareMode }),
    assignedBy: userId,
  });
  if (needsAudience === 'give') await giveAudiencesByName(db, where, userId, channelId, audiences);

  return c.json({ assignment }, 201);
});

// DELETE /channels/:id/spaces/:spaceId — remove assignment
channelsRoute.delete('/:channelId/spaces/:spaceId', async (c) => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const spaceId = c.req.param('spaceId');
  const db = getDb();

  const channel = await getChannel(db, orgId, channelId);
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  if (!(await canOperateSpace(db, c.get('userId'), c.get('orgRole'), spaceId))) {
    return c.json({ error: 'You do not have access to take channels out of that Space.' }, 403);
  }

  const existing = await getChannelSpaceAssignment(db, channelId, spaceId);
  if (!existing) return c.json({ error: 'Assignment not found' }, 404);

  await removeChannelSpaceAssignment(db, channelId, spaceId);

  return c.json({ deleted: true });
});

// GET /channels/:channelId/onboarding-kit — partner onboarding instructions (§5.15)
channelsRoute.get('/:channelId/onboarding-kit', async (c) => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const db = getDb();

  const channel = await visibleChannel(c, channelId);
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  const conn = await getPlatformConnection(db, channel.platformConnectionId, orgId);
  const org = await getOrg(db, orgId);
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
      body =
        `Hi,\n\nTo receive updates from ${orgName} on LINE:\n\n` +
        `1. Add our Official Account as a friend${deeplink ? `: ${deeplink}` : '.'}\n` +
        `2. If you're a group admin, add the account to the group by tapping the ＋ icon inside the group and searching for "${orgName}".\n\n` +
        `Once added, you'll receive announcements directly in your group or DMs.`;
      break;
    }
    case 'viber': {
      const viberUri = connMeta?.['botUri'] ?? '';
      deeplink = viberUri ? `viber://pa?chatURI=${viberUri}` : undefined;
      body =
        `Hi,\n\nTo receive updates from ${orgName} on Viber:\n\n` +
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
channelsRoute.get('/:id/effectiveness', async (c) => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('id');
  const db = getDb();

  const channel = await visibleChannel(c, channelId);
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  try {
    const stats = await getChannelDeliveryStats(db, channelId);

    const total = Number(stats?.total ?? 0);
    const delivered = Number(stats?.delivered ?? 0);
    const deliveredRate = total > 0 ? delivered / total : 1;

    const confirmed = await countChannelConfirmations(db, channelId);
    const confirmationRate = delivered > 0 ? Math.min(confirmed / delivered, 1) : 0;

    const score = effectivenessScore(total, delivered, confirmed);

    return c.json({ score, deliveredRate, confirmationRate, total, delivered, confirmed });
  } catch {
    return c.json({ error: 'Failed to compute effectiveness' }, 500);
  }
});

// POST /channels/:id/reset-circuit — reset a circuit-broken channel so sends resume
channelsRoute.post('/:id/reset-circuit', async (c) => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('id');
  const db = getDb();

  if (!(await visibleChannel(c, channelId))) return c.json({ error: 'Channel not found' }, 404);
  if (!(await canChangeChannelSetting(db, callerOf(c), channelId))) return c.json({ error: NO_ACCESS_TO_CHANGE }, 403);

  await resetChannelCircuit(db, channelId);

  return c.json({ reset: true });
});
