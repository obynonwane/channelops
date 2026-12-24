import { and, eq, inArray } from 'drizzle-orm';
import { channels, platformConnections } from '../db/index.js';
import { linksOfPairs, setPresence, type Presence } from '../repositories/channel-connections.js';
import { telegramApi, getSharedBotToken, ownBotTokenOf } from './telegram-connector.js';
import type { Db } from '../db/index.js';

export const REUSE_MS = 10 * 60 * 1000;

export type PairResult = { channelId: string; connectionId: string; presence: Presence; reason?: string };

const GONE = /chat not found|kicked|not a member|was blocked|bot is not|have no rights|user not found|forbidden/i;

const IN_GROUP = ['creator', 'administrator', 'member'];

function presenceFromMember(member: Record<string, unknown>): Presence {
  const status = String(member['status'] ?? '');
  if (IN_GROUP.includes(status)) return 'present';
  return status === 'restricted' && member['is_member'] === true ? 'present' : 'absent';
}

function presenceFromError(data: Record<string, unknown>): { presence: Presence; reason?: string } {
  const code = Number(data['error_code']);
  const said = GONE.test(String(data['description'] ?? ''));
  if ((code === 400 || code === 403) && said) return { presence: 'absent' };
  return { presence: 'unknown', reason: 'Telegram could not tell us.' };
}

/** Asks Telegram whether the bot is in the group. Only a definite answer is "absent"; any error that says nothing about membership is "unknown". */
export async function telegramPresence(
  token: string,
  chatId: string,
  ask: typeof telegramApi = telegramApi,
): Promise<{ presence: Presence; reason?: string }> {
  const botId = token.split(':')[0];
  if (!botId || !/^\d+$/.test(botId)) return { presence: 'unknown', reason: 'The bot could not be identified.' };
  let data: Record<string, unknown>;
  try {
    data = await ask('getChatMember', { chat_id: chatId, user_id: Number(botId) }, token);
  } catch {
    return { presence: 'unknown', reason: 'Telegram did not answer.' };
  }
  return data['ok']
    ? { presence: presenceFromMember(data['result'] as Record<string, unknown>) }
    : presenceFromError(data);
}

async function presenceOnPlatform(
  conn: { platform: string; meta: unknown },
  channel: { externalId: string },
): Promise<{ presence: Presence; reason?: string }> {
  if (conn.platform === 'telegram') {
    const own = ownBotTokenOf(conn.meta);
    return telegramPresence(own ?? getSharedBotToken(), channel.externalId);
  }
  return { presence: 'unknown', reason: 'This platform cannot be checked yet.' };
}

type Known = {
  channels: Map<string, { id: string; externalId: string; platform: string }>;
  conns: Map<string, { id: string; platform: string; meta: unknown }>;
  links: Map<string, { presence: string; checkedAt: Date | null }>;
};

async function loadKnown(db: Db, orgId: string, channelIds: string[], connectionIds: string[]): Promise<Known> {
  const [chs, conns, links] = await Promise.all([
    db
      .select({ id: channels.id, externalId: channels.externalId, platform: channels.platform })
      .from(channels)
      .where(and(eq(channels.orgId, orgId), inArray(channels.id, channelIds))),
    db
      .select({ id: platformConnections.id, platform: platformConnections.platform, meta: platformConnections.meta })
      .from(platformConnections)
      .where(and(eq(platformConnections.orgId, orgId), inArray(platformConnections.id, connectionIds))),
    linksOfPairs(db, orgId, channelIds, connectionIds),
  ]);
  return {
    channels: new Map(chs.map((c) => [c.id, c])),
    conns: new Map(conns.map((c) => [c.id, c])),
    links: new Map(links.map((l) => [`${l.channelId}:${l.connectionId}`, l])),
  };
}

function reusable(stored: { presence: string; checkedAt: Date | null } | undefined, fresh: boolean) {
  return (
    !fresh &&
    stored?.checkedAt != null &&
    stored.presence !== 'unknown' &&
    Date.now() - stored.checkedAt.getTime() < REUSE_MS
  );
}

/**
 * Whether each bot or app is in each channel. A stored answer newer than ten minutes is reused unless `fresh`;
 * everything else is asked of the platform and stored. A pair of another organisation is never answered.
 */
export async function checkPresence(
  db: Db,
  orgId: string,
  pairs: Array<{ channelId: string; connectionId: string }>,
  { fresh = false }: { fresh?: boolean } = {},
): Promise<PairResult[]> {
  if (pairs.length === 0) return [];
  const known = await loadKnown(
    db,
    orgId,
    [...new Set(pairs.map((p) => p.channelId))],
    [...new Set(pairs.map((p) => p.connectionId))],
  );
  const results: PairResult[] = [];
  const toStore: PairResult[] = [];
  for (const { channelId, connectionId } of pairs) {
    const channel = known.channels.get(channelId);
    const conn = known.conns.get(connectionId);
    const stored = known.links.get(`${channelId}:${connectionId}`);
    if (!channel || !conn || channel.platform !== conn.platform) {
      results.push({ channelId, connectionId, presence: 'unknown', reason: 'That bot or app cannot send there.' });
    } else if (reusable(stored, fresh)) {
      results.push({ channelId, connectionId, presence: stored!.presence as Presence });
    } else {
      const result = { channelId, connectionId, ...(await presenceOnPlatform(conn, channel)) };
      results.push(result);
      toStore.push(result);
    }
  }
  await setPresence(db, orgId, toStore);
  return results;
}
