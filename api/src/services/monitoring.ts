/**
 * Monitoring service — ingests inbound partner messages, classifies them with
 * Claude Haiku, and stores them in monitored_messages for the ops inbox.
 */

import Anthropic from '@anthropic-ai/sdk';
import { eq, and, isNull } from 'drizzle-orm';
import { channels } from '../db/index.js';
import { isChannelDisconnected } from '../repositories/channels.js';
import {
  claimMonitoredMessage,
  dropMonitoredMessage,
  finishMonitoredMessage,
} from '../repositories/monitored-messages.js';
import type { Db } from '../db/index.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';
import { withAiCredits } from './ai-credits.js';

type Classification = 'question' | 'incident' | 'status' | 'ack' | 'noise';
type Priority = 'urgent' | 'normal' | 'low';

const CLASSIFY_PROMPT = `You are classifying partner messages for an ops team inbox.
Classify the message into exactly one of these categories:
- question: the partner is asking a question or requesting information
- incident: the partner is reporting a problem, outage, or broken service
- status: the partner is sharing a routine status update or progress report
- ack: the partner is confirming receipt or acknowledging an announcement
- noise: automated alerts, spam, or messages that need no action

Also set a priority:
- urgent: time-sensitive, potential incident or SLA impact
- normal: standard business communication
- low: FYI, no action needed soon

Respond with valid JSON only, no explanation:
{"classification": "<category>", "confidence": <0-100>, "priority": "<urgent|normal|low>"}`;

type Classified = { classification: Classification; confidence: number; priority: Priority; unpaid: boolean };

/**
 * Sorts a partner message with the model, paid from the team's shared AI credits. When those cannot pay,
 * the message is kept unsorted (`unpaid`) so a person still sees it.
 */
async function classify(db: Db, orgId: string, body: string): Promise<Classified> {
  const result: Classified = { classification: 'noise', confidence: 50, priority: 'normal', unpaid: false };
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey || !body.trim()) return result;
  // A failure before the model was called (credits short, or the credit tables unreadable) keeps the message
  // unsorted; only the model's own failure or an unusable answer falls back to the default sort.
  let called = false;
  try {
    const parsed = await withAiCredits(db, { orgId, userId: null }, 'monitor', async () => {
      called = true;
      const client = new Anthropic({ apiKey });
      const resp = await client.messages.create({
        model: aiModel('monitor'),
        max_tokens: aiMaxTokens('monitor'),
        system: CLASSIFY_PROMPT,
        messages: [{ role: 'user', content: body.slice(0, 1000) }],
      });
      const text = resp.content[0]?.type === 'text' ? resp.content[0].text : '';
      return JSON.parse(text) as { classification?: string; confidence?: number; priority?: string };
    });
    if (parsed.classification) result.classification = parsed.classification as Classification;
    if (typeof parsed.confidence === 'number') result.confidence = parsed.confidence;
    if (parsed.priority) result.priority = parsed.priority as Priority;
  } catch {
    if (!called) Object.assign(result, { confidence: 0, unpaid: true });
  }
  return result;
}

export async function ingestMessage(
  db: Db,
  opts: {
    orgId: string;
    platform: string;
    externalChannelId: string;
    externalMsgId?: string;
    senderId?: string;
    senderName?: string;
    body: string;
  },
): Promise<{
  stored: boolean;
  id?: string;
  skipped?: 'unknown_channel' | 'not_monitored' | 'disconnected' | 'noise' | 'duplicate';
}> {
  // Find the ChannelOps channel record for this incoming message
  const channel = await db.query.channels.findFirst({
    where: and(
      eq(channels.orgId, opts.orgId),
      eq(channels.platform, opts.platform),
      eq(channels.externalId, opts.externalChannelId),
      isNull(channels.removedAt),
    ),
  });

  if (!channel) return { stored: false, skipped: 'unknown_channel' };
  if (!channel.monitor) return { stored: false, skipped: 'not_monitored' };

  if (await isChannelDisconnected(db, channel.id)) return { stored: false, skipped: 'disconnected' };

  return storeAndSort(db, channel, opts);
}

type StoredMessage = {
  externalMsgId?: string | undefined;
  senderId?: string | undefined;
  senderName?: string | undefined;
  body: string;
  /** An automatic message is stored as handled, with no model call. */
  automatic?: boolean;
};

function newMessage(channel: { id: string; orgId: string }, opts: StoredMessage) {
  return {
    orgId: channel.orgId,
    channelId: channel.id,
    ...(opts.externalMsgId && { externalMsgId: opts.externalMsgId }),
    ...(opts.senderId && { senderId: opts.senderId }),
    ...(opts.senderName && { senderName: opts.senderName }),
    body: opts.body,
  };
}

/** Claims the message, sorts it (unless it is automatic) and stores the result. */
export async function storeAndSort(
  db: Db,
  channel: { id: string; orgId: string; noiseThreshold: string | null },
  opts: StoredMessage,
): Promise<{ stored: boolean; id?: string; skipped?: 'noise' | 'duplicate' }> {
  const orgId = channel.orgId;
  // The message is claimed before it is sorted, so a second delivery of it stops here and does not spend credits.
  const claimed = await claimMonitoredMessage(db, newMessage(channel, opts));
  if (!claimed) return { stored: false, skipped: 'duplicate' };

  const sorted: Classified = opts.automatic
    ? { classification: 'noise', confidence: 100, priority: 'low', unpaid: false }
    : await classify(db, orgId, opts.body);
  const { classification, confidence, priority, unpaid } = sorted;

  if (!unpaid && classification === 'noise' && channel.noiseThreshold === 'strict') {
    await dropMonitoredMessage(db, orgId, claimed.id);
    return { stored: false, skipped: 'noise' };
  }

  const status = classification === 'noise' && !unpaid ? 'ignored' : 'pending';
  await finishMonitoredMessage(db, orgId, claimed.id, { classification, confidence, priority, status });
  return { stored: true, id: claimed.id };
}
