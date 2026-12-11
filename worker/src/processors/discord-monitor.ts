/**
 * Discord monitoring via REST polling.
 *
 * Discord does not support HTTP webhooks for regular channel messages — those
 * require a persistent Gateway WebSocket connection. As a pragmatic alternative
 * this job polls each monitored Discord channel every 30 seconds using Discord's
 * REST API (GET /channels/{id}/messages?after={lastId}), classifying and storing
 * any new messages in monitored_messages.
 *
 * Latency: up to 30 s. Requires the bot token to have MESSAGE_CONTENT intent
 * enabled in the Discord Developer Portal.
 */

import { eq, and, desc } from 'drizzle-orm';
import { createDb, channels, platformConnections, monitoredMessages, decryptSecret } from '../db/index.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';
import { withAiCredits } from '../lib/ai-credits.js';

type Classification = 'question' | 'incident' | 'status' | 'ack' | 'noise';
type Priority = 'urgent' | 'normal' | 'low';

const CLASSIFY_PROMPT = `You are classifying partner messages for an ops team inbox.
Classify into exactly one category: question, incident, status, ack, noise.
Set priority: urgent, normal, or low.
Respond with valid JSON only: {"classification":"<cat>","confidence":<0-100>,"priority":"<p>"}`;

interface DiscordMessage {
  id: string;
  author: { id: string; username: string; bot?: boolean };
  content: string;
}

type Db = ReturnType<typeof createDb>;
type Classified = { classification: Classification; confidence: number; priority: Priority; unpaid?: boolean };

/** Paid from the team's shared AI credits. When those cannot pay, the message is kept unsorted (`unpaid`) so a person still sees it. */
async function classifyMessage(db: Db, orgId: string, body: string): Promise<Classified> {
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey || !body.trim()) {
    return { classification: 'noise', confidence: 50, priority: 'normal' };
  }
  // A failure before the model was called (credits short, or the credit tables unreadable) keeps the message
  // unsorted; only the model's own failure falls back to the default sort.
  let called = false;
  try {
    return await withAiCredits(db, orgId, 'monitor', () => {
      called = true;
      return callModel(apiKey, body);
    });
  } catch {
    const base: Classified = { classification: 'noise', confidence: 50, priority: 'normal' };
    return called ? base : { ...base, confidence: 0, unpaid: true };
  }
}

async function callModel(apiKey: string, body: string): Promise<Classified> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: aiModel('monitor'),
      max_tokens: aiMaxTokens('monitor'),
      system: CLASSIFY_PROMPT,
      messages: [{ role: 'user', content: body.slice(0, 1000) }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic returned ${res.status}`);
  const data = (await res.json()) as { content?: Array<{ type: string; text: string }> };
  const text = data.content?.[0]?.type === 'text' ? (data.content[0]?.text ?? '') : '';
  const parsed = JSON.parse(text) as {
    classification?: string;
    confidence?: number;
    priority?: string;
  };
  return {
    classification: (parsed.classification as Classification) ?? 'noise',
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 50,
    priority: (parsed.priority as Priority) ?? 'normal',
  };
}

export async function pollDiscordChannels(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  // Find all monitored Discord channels
  const discordChannels = await db.query.channels.findMany({
    where: and(eq(channels.platform, 'discord'), eq(channels.monitor, true)),
  });

  if (discordChannels.length === 0) return;

  for (const channel of discordChannels) {
    try {
      // Get the bot token for this channel's connection
      const conn = await db.query.platformConnections.findFirst({
        where: eq(platformConnections.id, channel.platformConnectionId),
      });
      if (!conn) continue;

      const meta = conn.meta as Record<string, string> | null;
      if (!meta?.['token']) continue;
      const botToken = decryptSecret(meta['token']);

      // Find the last message we already stored for this channel (use as cursor)
      const lastStored = await db.query.monitoredMessages.findFirst({
        where: and(eq(monitoredMessages.channelId, channel.id), eq(monitoredMessages.orgId, channel.orgId)),
        orderBy: [desc(monitoredMessages.receivedAt)],
      });

      // Build the Discord REST request
      const url = new URL(`https://discord.com/api/v10/channels/${channel.externalId}/messages`);
      url.searchParams.set('limit', '20');
      if (lastStored?.externalMsgId) {
        url.searchParams.set('after', lastStored.externalMsgId);
      }

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bot ${botToken}` },
      });

      if (!res.ok) {
        console.warn(`[discord-monitor] channel ${channel.id} fetch failed: ${res.status}`);
        continue;
      }

      const messages = (await res.json()) as DiscordMessage[];
      if (!Array.isArray(messages) || messages.length === 0) continue;

      // Discord returns messages oldest-first when using `after` (ascending snowflake order)
      for (const msg of messages) {
        // Skip bot messages
        if (msg.author.bot) continue;
        if (!msg.content) continue;

        // Deduplicate — skip if already stored
        const existing = await db.query.monitoredMessages.findFirst({
          where: and(eq(monitoredMessages.channelId, channel.id), eq(monitoredMessages.externalMsgId, msg.id)),
        });
        if (existing) continue;

        const { classification, confidence, priority, unpaid } = await classifyMessage(db, channel.orgId, msg.content);

        // Drop noise on strict-threshold channels
        if (!unpaid && classification === 'noise' && channel.noiseThreshold === 'strict') continue;

        await db.insert(monitoredMessages).values({
          orgId: channel.orgId,
          channelId: channel.id,
          externalMsgId: msg.id,
          senderId: msg.author.id,
          senderName: msg.author.username,
          body: msg.content,
          classification,
          confidence,
          priority,
          status: classification === 'noise' && !unpaid ? 'ignored' : 'pending',
        });
      }
    } catch (err) {
      console.error(`[discord-monitor] error on channel ${channel.id}:`, err);
    }
  }
}
