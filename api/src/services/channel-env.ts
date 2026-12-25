import type { Db, DbOrTx } from '../db/index.js';
import { channelHasAudience, setChannelAudiences } from '../repositories/audiences.js';
import { assignLooseChannelsToOnlySpace, listChannelSpaceIds, updateChannel } from '../repositories/channels.js';
import { onlyActiveSpaceId } from '../repositories/spaces.js';
import { canSeeSpace, type Caller } from '../lib/space-access.js';
import { resolveAudiences } from './audiences.js';

export const AUDIENCES_ONLY_FOR_LIVE = 'Audiences can only be given when making a test channel live.';
export const LIVE_NEEDS_AUDIENCE = 'Pick an audience before making this channel live.';
export const PLACE_FIRST = 'Put this channel in a Space before making it live.';
export const SPACE_NOT_VISIBLE =
  'This channel is also in a Space you cannot see. Ask an Org Admin, or someone in that Space, to make it live.';

type Changes = Parameters<typeof updateChannel>[3];
type Settings = {
  caller: Caller;
  channel: { id: string; env: string };
  changes: Changes;
  audiences: string[] | undefined;
};

async function spacesWithoutAudience(db: DbOrTx, orgId: string, channelId: string): Promise<string[]> {
  const spaceIds = await listChannelSpaceIds(db, channelId);
  const missing: string[] = [];
  for (const spaceId of spaceIds) if (!(await channelHasAudience(db, orgId, channelId, spaceId))) missing.push(spaceId);
  return missing;
}

async function unplacedRefusal(db: Db, orgId: string, channelId: string, audiences: string[] | undefined) {
  if (await channelHasAudience(db, orgId, channelId)) return undefined;
  return audiences?.length ? PLACE_FIRST : LIVE_NEEDS_AUDIENCE;
}

async function placedRefusal(db: Db, caller: Caller, channelId: string, audiences: string[] | undefined) {
  const missing = await spacesWithoutAudience(db, caller.orgId, channelId);
  if (missing.length > 0 && !audiences?.length) return LIVE_NEEDS_AUDIENCE;
  for (const spaceId of missing) if (!(await canSeeSpace(db, caller, spaceId))) return SPACE_NOT_VISIBLE;
  return undefined;
}

/** A test channel goes live only with an audience in each Space it is in, given in the same request (ADR 0032). */
async function refusal(db: Db, { caller, channel, audiences }: Settings, makesLive: boolean) {
  if (!makesLive) return audiences?.length ? AUDIENCES_ONLY_FOR_LIVE : undefined;
  const placed = (await listChannelSpaceIds(db, channel.id)).length > 0;
  return placed
    ? placedRefusal(db, caller, channel.id, audiences)
    : unplacedRefusal(db, caller.orgId, channel.id, audiences);
}

export async function updateChannelSettings(db: Db, settings: Settings) {
  const { caller, channel, changes, audiences } = settings;
  const makesLive = changes.env === 'live' && channel.env === 'test';
  if (makesLive) {
    const only = await onlyActiveSpaceId(db, caller.orgId);
    if (only) await assignLooseChannelsToOnlySpace(db, caller.orgId, only);
  }
  const error = await refusal(db, settings, makesLive);
  if (error) return { ok: false as const, error };
  if (!makesLive || !audiences?.length) {
    return { ok: true as const, channel: await updateChannel(db, caller.orgId, channel.id, changes) };
  }
  return db.transaction(async (tx) => {
    for (const spaceId of await spacesWithoutAudience(tx, caller.orgId, channel.id)) {
      const where = { orgId: caller.orgId, spaceId };
      const ids = (await resolveAudiences(tx, where, caller.userId, audiences)).map((a) => a.id);
      await setChannelAudiences(tx, where, channel.id, ids);
    }
    return { ok: true as const, channel: await updateChannel(tx, caller.orgId, channel.id, changes) };
  });
}
