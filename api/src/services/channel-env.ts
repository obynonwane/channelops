import type { Db } from '../db/index.js';
import { channelHasAudience, setChannelAudiences } from '../repositories/audiences.js';
import { updateChannel } from '../repositories/channels.js';
import { resolveAudiences } from './audiences.js';

export const AUDIENCES_ONLY_FOR_LIVE = 'Audiences can only be given when making a test channel live.';
export const LIVE_NEEDS_AUDIENCE = 'Pick an audience before making this channel live.';

type Changes = Parameters<typeof updateChannel>[3];
type Settings = {
  orgId: string;
  userId: string;
  channel: { id: string; env: string };
  changes: Changes;
  audiences: string[] | undefined;
};

/** A test channel with no audience cannot go live until it is given one in the same request (ADR 0032). */
async function refusal(db: Db, { channel, changes, audiences }: Settings, makesLive: boolean) {
  if (audiences?.length && !makesLive) return AUDIENCES_ONLY_FOR_LIVE;
  if (makesLive && !audiences?.length && !(await channelHasAudience(db, channel.id))) return LIVE_NEEDS_AUDIENCE;
  return undefined;
}

export async function updateChannelSettings(db: Db, settings: Settings) {
  const { orgId, userId, channel, changes, audiences } = settings;
  const makesLive = changes.env === 'live' && channel.env === 'test';
  const error = await refusal(db, settings, makesLive);
  if (error) return { ok: false as const, error };
  if (!makesLive || !audiences?.length) {
    return { ok: true as const, channel: await updateChannel(db, orgId, channel.id, changes) };
  }
  return db.transaction(async (tx) => {
    if (!(await channelHasAudience(tx, channel.id))) {
      const ids = (await resolveAudiences(tx, orgId, userId, audiences)).map((a) => a.id);
      await setChannelAudiences(tx, orgId, channel.id, ids);
    }
    return { ok: true as const, channel: await updateChannel(tx, orgId, channel.id, changes) };
  });
}
