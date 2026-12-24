import { audiencesOfChannels } from '../repositories/audiences.js';
import { audiencesOfConnection } from '../repositories/connection-audiences.js';
import { findActiveConnectionsByIds, findChannelsByIds } from '../repositories/connections.js';
import { RecipientError } from './can-send.js';
import { linksOfPairs } from '../repositories/channel-connections.js';
import { checkPresence } from './bot-presence.js';
import { connectionAllowedFor } from './connection-look.js';
import { platformName } from './announcement-recipients.js';
import type { Db } from '../db/index.js';

export type Via = Record<string, string>;

type SendChannel = { id: string; name: string; platform: string; platformConnectionId: string };

export const NO_BOT_HERE = 'No bot or app can send here';

const list = (names: string[]) => names.join(', ');

/** The chosen bot or app of each platform must be this organisation's, active and of that platform. Returns a plain refusal or null. */
export async function checkViaChoice(db: Db, orgId: string, via: Via | undefined): Promise<string | null> {
  const entries = Object.entries(via ?? {});
  if (entries.length === 0) return null;
  const found = await findActiveConnectionsByIds(
    db,
    orgId,
    entries.map(([, id]) => id),
  );
  const byId = new Map(found.map((c) => [c.id, c]));
  const wrong = entries.find(([platform, id]) => byId.get(id)?.platform !== platform);
  return wrong ? `That ${platformName(wrong[0])} bot or app is not available.` : null;
}

export const connectionOf = (channel: Pick<SendChannel, 'platform' | 'platformConnectionId'>, via: Via) =>
  via[channel.platform] ?? channel.platformConnectionId;

async function limitedOut(db: Db, orgId: string, channelList: SendChannel[], via: Via) {
  const connectionIds = [...new Set(channelList.map((ch) => connectionOf(ch, via)))];
  const [limits, audiencesByChannel] = await Promise.all([
    Promise.all(
      connectionIds.map(async (id) => [id, (await audiencesOfConnection(db, orgId, id)).map((a) => a.id)] as const),
    ),
    audiencesOfChannels(
      db,
      orgId,
      channelList.map((ch) => ch.id),
    ),
  ]);
  const limitOf = new Map(limits);
  return channelList.filter(
    (ch) =>
      !connectionAllowedFor(
        limitOf.get(connectionOf(ch, via)) ?? [],
        (audiencesByChannel.get(ch.id) ?? []).map((a) => a.id),
      ),
  );
}

/**
 * Plain refusal for the channels the chosen bots or apps cannot send to: those their audience limit keeps out, and
 * those they are not in (asked of the platform now). A check that could not be made is not a refusal.
 */
export async function viaRefusal(db: Db, orgId: string, channelList: SendChannel[], via: Via): Promise<string | null> {
  if (channelList.length === 0) return null;
  const kept = await limitedOut(db, orgId, channelList, via);
  if (kept.length > 0) return `${NO_BOT_HERE}: ${list(kept.map((ch) => ch.name))}.`;
  const chosen = channelList.filter((ch) => via[ch.platform] !== undefined);
  if (chosen.length === 0) return null;
  const unlinked = await unlinkedOffTelegram(db, orgId, chosen, via);
  if (unlinked.length > 0) return `${NO_BOT_HERE}: ${list(unlinked.map((ch) => ch.name))}.`;
  const results = await checkPresence(
    db,
    orgId,
    chosen.map((ch) => ({ channelId: ch.id, connectionId: connectionOf(ch, via) })),
    { fresh: true },
  );
  const absent = new Set(results.filter((r) => r.presence === 'absent').map((r) => r.channelId));
  const missing = chosen.filter((ch) => absent.has(ch.id));
  if (missing.length === 0) return null;
  return `The bot is not in these groups: ${list(missing.map((ch) => ch.name))}. Add it there, then try again.`;
}

async function unlinkedOffTelegram(db: Db, orgId: string, chosen: SendChannel[], via: Via) {
  const others = chosen.filter((ch) => ch.platform !== 'telegram' && connectionOf(ch, via) !== ch.platformConnectionId);
  if (others.length === 0) return [];
  const links = await linksOfPairs(
    db,
    orgId,
    others.map((ch) => ch.id),
    [...new Set(others.map((ch) => connectionOf(ch, via)))],
  );
  const ok = new Set(links.filter((l) => l.presence !== 'absent').map((l) => `${l.channelId}:${l.connectionId}`));
  return others.filter((ch) => !ok.has(`${ch.id}:${connectionOf(ch, via)}`));
}

export async function assertViaReady(db: Db, orgId: string, channelIds: string[], via: Via): Promise<void> {
  const refusal = await viaRefusal(db, orgId, await findChannelsByIds(db, orgId, channelIds), via);
  if (refusal) throw new RecipientError(refusal);
}

/** The same check as assertViaReady, as a plain refusal (or null) for callers that return it as an answer. */
export async function viaRefusalFor(db: Db, orgId: string, channelIds: string[], via: Via): Promise<string | null> {
  return viaRefusal(db, orgId, await findChannelsByIds(db, orgId, channelIds), via);
}
