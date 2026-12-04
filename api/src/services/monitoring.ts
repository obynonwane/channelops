/**
 * Monitoring service — ingests inbound partner messages, classifies them with
 * Claude Haiku, and stores them in monitored_messages for the ops inbox.
 */

import Anthropic from '@anthropic-ai/sdk';
import { eq, and } from 'drizzle-orm';
import { channels, monitoredMessages } from '../db/index.js';
import { isChannelDisconnected } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';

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
): Promise<{ stored: boolean; id?: string; skipped?: 'unknown_channel' | 'not_monitored' | 'disconnected' | 'noise' }> {
  // Find the ChannelOps channel record for this incoming message
  const channel = await db.query.channels.findFirst({
    where: and(
      eq(channels.orgId, opts.orgId),
      eq(channels.platform, opts.platform),
      eq(channels.externalId, opts.externalChannelId),
    ),
  });

  if (!channel) return { stored: false, skipped: 'unknown_channel' };
  if (!channel.monitor) return { stored: false, skipped: 'not_monitored' };

  if (await isChannelDisconnected(db, channel.id)) return { stored: false, skipped: 'disconnected' };

  // Classify with Claude Haiku
  let classification: Classification = 'noise';
  let confidence = 50;
  let priority: Priority = 'normal';

  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (apiKey && opts.body.trim()) {
    try {
      const client = new Anthropic({ apiKey });
      const resp = await client.messages.create({
        model: aiModel('monitor'),
        max_tokens: aiMaxTokens('monitor'),
        system: CLASSIFY_PROMPT,
        messages: [{ role: 'user', content: opts.body.slice(0, 1000) }],
      });
      const text = resp.content[0]?.type === 'text' ? resp.content[0].text : '';
      const parsed = JSON.parse(text) as {
        classification?: string;
        confidence?: number;
        priority?: string;
      };
      if (parsed.classification) classification = parsed.classification as Classification;
      if (typeof parsed.confidence === 'number') confidence = parsed.confidence;
      if (parsed.priority) priority = parsed.priority as Priority;
    } catch {
      // Classification failed — keep defaults; still store the message
    }
  }

  // Drop noise on strict-threshold channels
  if (classification === 'noise' && channel.noiseThreshold === 'strict') {
    return { stored: false, skipped: 'noise' };
  }

  const [row] = await db
    .insert(monitoredMessages)
    .values({
      orgId: opts.orgId,
      channelId: channel.id,
      ...(opts.externalMsgId && { externalMsgId: opts.externalMsgId }),
      ...(opts.senderId && { senderId: opts.senderId }),
      ...(opts.senderName && { senderName: opts.senderName }),
      body: opts.body,
      classification,
      confidence,
      priority,
      status: classification === 'noise' ? 'ignored' : 'pending',
    })
    .returning();

  return { stored: true, ...(row?.id && { id: row.id }) };
}
