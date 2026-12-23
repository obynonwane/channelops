/**
 * The Confirm button on a Teams announcement card. A tap carries the partner's confirmation token and confirms the
 * partner only when it comes from one of that partner's own Teams channels, so a token copied elsewhere does nothing.
 */
import { z } from 'zod';
import { getAckByTokenAcrossOrgs, markAckAcknowledgedByToken } from '../repositories/ack.js';
import { listChannelsOnPlatformAcrossOrgs } from '../repositories/channels.js';
import { channelOwnsAck } from './ack-channel.js';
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
  const team = record(data['team']);
  const teamIds = [text(data['teamsTeamId']), text(team['aadGroupId']), text(team['id'])].filter(Boolean);
  return [channelId, ...teamIds.map((teamId) => `${teamId}:${channelId}`)].filter((id) => channelId && id);
}

async function belongsToChannel(db: Db, ack: Parameters<typeof channelOwnsAck>[0], ids: string[]): Promise<boolean> {
  for (const id of ids) {
    const channels = await listChannelsOnPlatformAcrossOrgs(db, 'teams', id);
    if (channels.some((channel) => channelOwnsAck(ack, channel))) return true;
  }
  return false;
}

/** What the partner is told after a tap. */
export const TEAMS_ACK_MESSAGES = {
  confirmed: 'Thank you, confirmed.',
  already: 'Already confirmed. Thank you.',
  invalid: 'This confirmation is no longer valid.',
  failed: 'Something went wrong. Please try again.',
} as const;

/** Handles a signed `invoke` activity from a card button. A tap that is not valid, or not from the partner's channel, records nothing. */
export async function handleTeamsInvoke(db: Db, activity: Record<string, unknown>): Promise<string> {
  const tap = ConfirmTap.safeParse(record(activity['value']));
  if (!tap.success) return TEAMS_ACK_MESSAGES.invalid;
  try {
    const ack = await getAckByTokenAcrossOrgs(db, tap.data.token);
    if (!ack || !(await belongsToChannel(db, ack, channelIds(activity)))) return TEAMS_ACK_MESSAGES.invalid;
    if (ack.status === 'acknowledged') return TEAMS_ACK_MESSAGES.already;
    await markAckAcknowledgedByToken(db, tap.data.token, 'teams');
    return TEAMS_ACK_MESSAGES.confirmed;
  } catch (err) {
    console.error('[teams-ack] could not record the tap:', err instanceof Error ? err.message : err);
    return TEAMS_ACK_MESSAGES.failed;
  }
}
