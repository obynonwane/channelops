import type { Db } from '../db/index.js';
import { channelHasAudience, setChannelAudiences } from '../repositories/audiences.js';
import { updateChannel } from '../repositories/channels.js';
import { resolveAudiences } from './audiences.js';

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
export async function updateChannelSettings(db: Db, { orgId, userId, channel, changes, audiences }: Settings) {
  const makesLive = changes.env === 'live' && channel.env === 'test';
  if (makesLive && !(await channelHasAudience(db, channel.id)) && !audiences?.length) {
    return { ok: false as const, error: LIVE_NEEDS_AUDIENCE };
  }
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
