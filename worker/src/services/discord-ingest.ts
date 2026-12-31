import { eq, and } from 'drizzle-orm';
import { createDb, channels, monitoredMessages } from '../db/index.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';
import { withAiCredits } from '../lib/ai-credits.js';

type Classification = 'question' | 'incident' | 'status' | 'ack' | 'noise';
type Priority = 'urgent' | 'normal' | 'low';

const CLASSIFY_PROMPT = `You are classifying partner messages for an ops team inbox.
Classify into exactly one category: question, incident, status, ack, noise.
Set priority: urgent, normal, or low.
Respond with valid JSON only: {"classification":"<cat>","confidence":<0-100>,"priority":"<p>"}`;

export interface DiscordMessage {
  id: string;
  author: { id: string; username: string; bot?: boolean };
  content: string;
}

export type Db = ReturnType<typeof createDb>;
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

export type Channel = typeof channels.$inferSelect;

export async function storeMessages(db: Db, channel: Channel, messages: DiscordMessage[]): Promise<void> {
  for (const msg of messages) {
    if (msg.author.bot || !msg.content) continue;

    const existing = await db.query.monitoredMessages.findFirst({
      where: and(eq(monitoredMessages.channelId, channel.id), eq(monitoredMessages.externalMsgId, msg.id)),
    });
    if (existing) continue;

    const { classification, confidence, priority, unpaid } = await classifyMessage(db, channel.orgId, msg.content);

    await db
      .insert(monitoredMessages)
      .values({
        orgId: channel.orgId,
        channelId: channel.id,
        externalMsgId: msg.id,
        senderId: msg.author.id,
        senderName: msg.author.username,
        body: msg.content,
        classification,
        confidence,
        priority,
        // Noise is kept as ignored, also on strict channels, so it is not classified again on the next poll.
        status: classification === 'noise' && !unpaid ? 'ignored' : 'pending',
      })
      .onConflictDoNothing();
  }
}
