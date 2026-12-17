/**
 * The Confirm button on a Teams announcement card. A tap carries the partner's confirmation token and confirms the
 * partner only when it comes from one of that partner's own Teams channels, so a token copied elsewhere does nothing.
 */
import { z } from 'zod';
import { getAckByTokenAcrossOrgs, markAckAcknowledgedByToken } from '../repositories/ack.js';
import { listChannelsOnPlatformAcrossOrgs } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const ConfirmTap = z.object({
  action: z.enum(['confirm', 'done']),
  token: z.string().regex(/^[0-9a-f]{32}$/),
});

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

/** The ids a Teams channel can be stored under: its own id, or the team and channel together. */
function channelIds(activity: Record<string, unknown>): string[] {
  const data = record(activity['channelData']);
  const channelId = text(data['teamsChannelId']) || text(record(data['channel'])['id']);
  const teamId = text(data['teamsTeamId']) || text(record(data['team'])['id']);
  return [channelId, channelId && teamId ? `${teamId}:${channelId}` : ''].filter(Boolean);
}

async function belongsToChannel(db: Db, partnerId: string, ids: string[]): Promise<boolean> {
  for (const id of ids) {
    const channels = await listChannelsOnPlatformAcrossOrgs(db, 'teams', id);
    if (channels.some((channel) => channel.partnerId === partnerId)) return true;
  }
  return false;
}

/** Handles an `invoke` activity from a card button. Anything that is not a valid tap from the partner's channel is ignored. */
export async function handleTeamsInvoke(db: Db, activity: Record<string, unknown>): Promise<void> {
  const tap = ConfirmTap.safeParse(record(activity['value']));
  if (!tap.success) return;
  const ack = await getAckByTokenAcrossOrgs(db, tap.data.token);
  if (!ack || ack.status === 'acknowledged') return;
  if (!(await belongsToChannel(db, ack.partnerId, channelIds(activity)))) return;
  await markAckAcknowledgedByToken(db, tap.data.token, 'teams');
}
