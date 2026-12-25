import type { Db } from '../db/index.js';
import { countAudiencesInSpace } from '../repositories/audiences.js';
import { getChannelsBySpace } from '../repositories/channels.js';
import { getAnnouncement } from '../repositories/announcements.js';
import { listSentChannelIds } from '../repositories/delivery.js';
import { RecipientError } from './can-send.js';
import { CHOOSE_RECIPIENTS } from './announcement-recipients.js';

type Input = {
  spaceId: string;
  announcementId?: string | undefined;
  audienceIds?: string[] | undefined;
  channelIds?: string[] | undefined;
};

type SpaceChannel = { id: string; env: string; audiences: { id: string }[] };

export const MIXED_ENV = 'A reminder goes to live channels or to test channels, not both.';

function channelsOfAudience(spaceChannels: SpaceChannel[], audienceId: string, reached: Set<string> | null) {
  const members = spaceChannels.filter((ch) => ch.audiences.some((a) => a.id === audienceId));
  const ids = (reached ? members.filter((ch) => reached.has(ch.id)) : members).map((ch) => ch.id);
  if (reached && ids.length === 0) throw new RecipientError('That audience did not receive the first message.');
  return ids;
}

function checkedChannelIds(channelIds: string[], inSpace: Set<string>, reached: Set<string> | null) {
  for (const id of channelIds) {
    if (!inSpace.has(id)) throw new RecipientError('One of those channels is not in this Space.');
    if (reached && !reached.has(id)) throw new RecipientError('That channel did not receive the first message.');
  }
  return channelIds;
}

/**
 * The channels a reminder is sent to. Without an announcement any channel or audience of the Space will do; with one,
 * only channels that received it (ADR 0027 keeps that list as delivery rows).
 */
export async function resolveReminderChannels(
  db: Db,
  orgId: string,
  input: Input,
): Promise<{ channelIds: string[]; env: 'live' | 'test' }> {
  const audienceIds = [...new Set(input.audienceIds ?? [])];
  if (
    audienceIds.length > 0 &&
    (await countAudiencesInSpace(db, { orgId, spaceId: input.spaceId }, audienceIds)) !== audienceIds.length
  ) {
    throw new RecipientError('That audience is not in this Space.');
  }
  const spaceChannels = await getChannelsBySpace(db, input.spaceId, orgId);
  const reached = input.announcementId ? new Set(await listSentChannelIds(db, orgId, input.announcementId)) : null;

  const fromChannels = checkedChannelIds(input.channelIds ?? [], new Set(spaceChannels.map((ch) => ch.id)), reached);
  const fromAudiences = audienceIds.flatMap((id) => channelsOfAudience(spaceChannels, id, reached));
  const all = [...new Set([...fromChannels, ...fromAudiences])];
  if (all.length === 0) throw new RecipientError(CHOOSE_RECIPIENTS);
  const envs = new Set(spaceChannels.filter((ch) => all.includes(ch.id)).map((ch) => ch.env));
  if (envs.size > 1) throw new RecipientError(MIXED_ENV);
  return { channelIds: all, env: envs.has('test') ? 'test' : 'live' };
}

type Prepared =
  { ok: true; channelIds: string[]; env: 'live' | 'test' } | { ok: false; status: 400 | 404; error: string };

/** The reminder's channels, or the plain-language reason it cannot be created. */
export async function prepareReminderTargets(db: Db, orgId: string, input: Input): Promise<Prepared> {
  if (input.announcementId) {
    const first = await getAnnouncement(db, input.announcementId, orgId);
    if (!first) return { ok: false, status: 404, error: 'We could not find that announcement.' };
    if (first.spaceId !== input.spaceId) {
      return { ok: false, status: 400, error: 'That announcement is in another Space.' };
    }
  }
  try {
    return { ok: true, ...(await resolveReminderChannels(db, orgId, input)) };
  } catch (err) {
    if (err instanceof RecipientError) return { ok: false, status: 400, error: err.message };
    throw err;
  }
}
