import { z } from 'zod';
import type { Db } from '../db/index.js';
import { channelHealthQueue } from '../queues.js';
import { listChannelIdsForConnectionsAcrossOrgs, listChannelsOnPlatformAcrossOrgs } from '../repositories/channels.js';
import {
  listSlackConnectionsForTeamAcrossOrgs,
  setConnectionsRevokedAcrossOrgs,
} from '../repositories/platform-connections.js';

const LifecycleBody = z.object({
  team_id: z.string().min(1).optional(),
  event: z.object({
    type: z.string(),
    channel: z.string().min(1).optional(),
    tokens: z.object({ bot: z.array(z.string()).optional() }).optional(),
  }),
});

async function checkChannelsNow(channelIds: string[]): Promise<void> {
  const stamp = Date.now();
  await Promise.all(
    channelIds.map((channelId) =>
      channelHealthQueue.add('check', { channelId }, { jobId: `health-event-${channelId}-${stamp}` }),
    ),
  );
}

async function revokeAndCheck(db: Db, teamId: string, botUsers?: string[]): Promise<void> {
  const connections = await listSlackConnectionsForTeamAcrossOrgs(db, teamId);
  const affected = connections.filter((conn) => {
    if (!botUsers) return true;
    const botUserId = (conn.meta as { botUserId?: unknown } | null)?.botUserId;
    return typeof botUserId === 'string' && botUsers.includes(botUserId);
  });
  const ids = affected.map((conn) => conn.id);
  if (ids.length === 0) return;
  await setConnectionsRevokedAcrossOrgs(db, ids);
  const channels = await listChannelIdsForConnectionsAcrossOrgs(db, ids);
  await checkChannelsNow(channels.map((channel) => channel.id));
}

async function checkSlackChannelNow(db: Db, teamId: string, externalId: string): Promise<void> {
  const inWorkspace = new Set((await listSlackConnectionsForTeamAcrossOrgs(db, teamId)).map((conn) => conn.id));
  const channels = await listChannelsOnPlatformAcrossOrgs(db, 'slack', externalId);
  await checkChannelsNow(channels.filter((ch) => inWorkspace.has(ch.platformConnectionId)).map((ch) => ch.id));
}

type LifecycleEvent = z.infer<typeof LifecycleBody>['event'];
type Action = (db: Db, teamId: string | undefined, event: LifecycleEvent) => Promise<void>;

const channelEvent: Action = async (db, teamId, event) => {
  if (teamId && event.channel) await checkSlackChannelNow(db, teamId, event.channel);
};

const ACTIONS: Record<string, Action> = {
  app_uninstalled: async (db, teamId) => {
    if (teamId) await revokeAndCheck(db, teamId);
  },
  tokens_revoked: async (db, teamId, event) => {
    if (teamId) await revokeAndCheck(db, teamId, event.tokens?.bot ?? []);
  },
  channel_archive: channelEvent,
  group_archive: channelEvent,
  channel_deleted: channelEvent,
  group_deleted: channelEvent,
};

/**
 * A Slack event that says we can no longer send somewhere. It only marks a revoked connection and asks for a health
 * check; the check changes the channel's state and tells the organisation once. Never throws: Slack resends an event
 * it did not get a 200 for.
 */
export async function handleSlackLifecycleEvent(db: Db, body: unknown): Promise<void> {
  const parsed = LifecycleBody.safeParse(body);
  const type = parsed.success ? parsed.data.event.type : '';
  const action = Object.hasOwn(ACTIONS, type) ? ACTIONS[type] : undefined;
  if (!parsed.success || !action) return;
  try {
    await action(db, parsed.data.team_id, parsed.data.event);
  } catch (err) {
    console.error('Slack event could not be handled:', err instanceof Error ? err.message : 'unknown error');
  }
}
