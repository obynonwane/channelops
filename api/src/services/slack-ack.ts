/**
 * The Confirm button on a Slack message. A tap carries the recipient's confirmation token and confirms only when it comes
 * from a Slack channel that belongs to that confirmation, so a token copied into another channel does nothing.
 */
import { z } from 'zod';
import { getAckByTokenAcrossOrgs, markAckAcknowledgedByToken } from '../repositories/ack.js';
import { listChannelsOnPlatformAcrossOrgs } from '../repositories/channels.js';
import { channelOwnsAck } from './ack-channel.js';
import type { Db } from '../db/index.js';

export const SLACK_CONFIRM_ACTION = 'confirm_ack';

const Click = z.object({
  type: z.literal('block_actions'),
  response_url: z.string().url(),
  channel: z.object({ id: z.string().min(1) }),
  actions: z.array(z.object({ action_id: z.string(), value: z.string().optional() })).min(1),
  message: z
    .object({ text: z.string().optional(), blocks: z.array(z.record(z.string(), z.unknown())).optional() })
    .optional(),
});

const TOKEN = /^[0-9a-f]{32}$/;

const confirmedBlock = { type: 'context', elements: [{ type: 'mrkdwn', text: '✓ Confirmed' }] };

function isSlackUrl(value: string): boolean {
  const url = new URL(value);
  return url.protocol === 'https:' && (url.hostname === 'slack.com' || url.hostname.endsWith('.slack.com'));
}

/** Swaps the button for "Confirmed" and keeps the rest of the message as it was. */
async function showConfirmed(click: z.infer<typeof Click>): Promise<void> {
  if (!isSlackUrl(click.response_url)) return;
  const blocks = (click.message?.blocks ?? []).map((block) => (block['type'] === 'actions' ? confirmedBlock : block));
  try {
    await fetch(click.response_url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        replace_original: true,
        text: click.message?.text ?? 'Confirmed',
        blocks: blocks.length > 0 ? blocks : [confirmedBlock],
      }),
    });
  } catch {
    // The confirmation is recorded; a message that keeps its button is only untidy.
  }
}

/** The tap, when it is a Confirm tap with a well-formed token. */
function parseTap(rawPayload: string | null) {
  let payload: unknown;
  try {
    payload = JSON.parse(rawPayload ?? '');
  } catch {
    return null;
  }
  const parsed = Click.safeParse(payload);
  if (!parsed.success) return null;
  const token = parsed.data.actions.find((a) => a.action_id === SLACK_CONFIRM_ACTION)?.value ?? '';
  return TOKEN.test(token) ? { click: parsed.data, token } : null;
}

/**
 * Records a confirmation from a button tap. Anything that is not a valid tap from the right channel records nothing.
 * A tap that came through one organisation's own app passes its organisation, so it can only confirm that organisation's channels.
 */
export async function handleSlackConfirm(db: Db, rawPayload: string | null, orgId?: string): Promise<void> {
  const tap = parseTap(rawPayload);
  if (!tap) return;
  try {
    const ack = await getAckByTokenAcrossOrgs(db, tap.token);
    if (!ack) return;
    const channels = await listChannelsOnPlatformAcrossOrgs(db, 'slack', tap.click.channel.id);
    const ownChannels = orgId ? channels.filter((channel) => channel.orgId === orgId) : channels;
    if (!ownChannels.some((channel) => channelOwnsAck(ack, channel))) return;
    if (ack.status !== 'acknowledged') await markAckAcknowledgedByToken(db, tap.token, 'slack');
    void showConfirmed(tap.click);
  } catch (err) {
    console.error('[slack-ack] could not record the tap:', err instanceof Error ? err.message : err);
  }
}
