import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import Anthropic from '@anthropic-ai/sdk';
import { AiCreditsError, withAiCredits } from '../services/ai-credits.js';
import { getDb } from '../database.js';
import { getAnnouncement, listRecentAckTimes } from '../repositories/announcements.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';

export const aiRoute = new Hono<HonoEnv>();

aiRoute.use(orgContext);

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
});

const appName = process.env['APP_NAME'] ?? 'ChannelOps';
const SYSTEM_PROMPT = `You are ${appName} AI, an assistant embedded in the ${appName} platform.
${appName} is a B2B communication platform for teams managing partner networks across messaging platforms (Slack, Telegram, Discord, WhatsApp, Teams, Email, SMS, etc.).

You help operators:
- Understand delivery stats, acknowledgment rates, and reminder progress
- Draft announcements and reminders in plain, professional language
- Interpret what metrics mean for their partner relationships
- Troubleshoot channel connections and delivery issues

Keep answers concise and actionable. If asked to draft a message, write it in plain Markdown.
If asked for data you don't have access to, explain what the operator can find and where in the UI.
Do not make up statistics — acknowledge when you'd need to query the database to answer precisely.
Use plain language: say "partners" not "targets", "channels" not "webhooks", "confirmation" not "acknowledgment".`;

// POST /api/ai/announcements/:id/review — composition checks (§43.5)
aiRoute.post('/announcements/:id/review', async (c) => {
  const orgId = c.get('orgId') as string;
  const id = c.req.param('id');
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) return c.json({ suggestions: [], checked: false });

  const db = getDb();
  const ann = await getAnnouncement(db, id, orgId);
  if (!ann) return c.json({ error: 'Not found' }, 404);

  // (ack history used for context — not currently referenced in the prompt but available)

  const client = new Anthropic({ apiKey });
  const model = aiModel('review');

  const prompt = `You are reviewing a B2B announcement for quality. Return a JSON array of suggestions.

ANNOUNCEMENT SOURCE:
${ann.source ?? '(empty)'}

EMAIL SUBJECT (if applicable): ${ann.emailSubject ?? '(none)'}

RULES — check each:
1. Has a clear deadline or date? If not, suggest adding one if context implies urgency.
2. Tone professional but not jargon-heavy?
3. Contains a call to action (what should the partner DO)?
4. Any ambiguous pronouns or references?
5. Missing link where one is implied (e.g. "see the document" with no link)?
6. Is the message too long for a channel announcement (>300 words)?

Return ONLY valid JSON: an array of objects, each with:
- "type": "warning" | "info"
- "field": which aspect ("deadline", "tone", "cta", "clarity", "link", "length")
- "message": plain-language suggestion (max 120 chars)
- "fixable": boolean (can be auto-applied)

If the announcement is good, return [].`;

  try {
    const suggestions = await withAiCredits(db, { orgId, userId: c.get('userId') }, 'review', async () => {
      const resp = await client.messages.create({
        model,
        max_tokens: aiMaxTokens('review'),
        messages: [{ role: 'user', content: prompt }],
      });
      const raw = resp.content[0]?.type === 'text' ? resp.content[0].text : '[]';
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      return jsonMatch ? (JSON.parse(jsonMatch[0]) as unknown[]) : [];
    });
    return c.json({ suggestions, checked: true });
  } catch (err) {
    if (err instanceof AiCreditsError) return c.json({ error: err.message }, 402);
    return c.json({ suggestions: [], checked: false });
  }
});

// GET /api/ai/announcements/:id/smart-schedule — best send-time recommendation (§43.5)
aiRoute.get('/announcements/:id/smart-schedule', async (c) => {
  const orgId = c.get('orgId') as string;
  const id = c.req.param('id');
  const db = getDb();

  const ann = await getAnnouncement(db, id, orgId);
  if (!ann) return c.json({ error: 'Not found' }, 404);

  const recentAcks = await listRecentAckTimes(db, orgId, 500);

  // Bucket acks by hour-of-day (UTC)
  const hourCounts: Record<number, number> = {};
  for (const ack of recentAcks) {
    if (!ack.acknowledgedAt) continue;
    const hour = ack.acknowledgedAt.getUTCHours();
    hourCounts[hour] = (hourCounts[hour] ?? 0) + 1;
  }

  // Find best hour (most acks = partners are most active)
  let bestHour = 9; // default 09:00 UTC
  let bestCount = 0;
  for (const [h, count] of Object.entries(hourCounts)) {
    if (count > bestCount) {
      bestCount = count;
      bestHour = Number(h);
    }
  }

  const hasData = Object.keys(hourCounts).length > 0;
  const confidence = hasData ? (bestCount >= 10 ? 'high' : bestCount >= 3 ? 'medium' : 'low') : 'none';

  return c.json({
    recommendedHourUtc: bestHour,
    recommendedLabel: `${String(bestHour).padStart(2, '0')}:00 UTC`,
    confidence,
    basedOnAcks: bestCount,
    note: hasData
      ? `Based on when your partners typically confirm — ${bestCount} acknowledgments at this hour.`
      : 'Not enough ack history yet. Defaulting to 09:00 UTC.',
  });
});

aiRoute.post('/chat', zValidator('json', chatSchema), async (c) => {
  const { message } = c.req.valid('json');

  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) {
    return c.json({ reply: 'AI is not configured. Set ANTHROPIC_API_KEY in the environment.' });
  }

  try {
    const client = new Anthropic({ apiKey });
    const model = aiModel('chat');
    const response = await withAiCredits(
      getDb(),
      { orgId: c.get('orgId') as string, userId: c.get('userId') },
      'chat',
      () =>
        client.messages.create({
          model,
          max_tokens: aiMaxTokens('chat'),
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: message }],
        }),
    );

    const content = response.content[0];
    const reply = content?.type === 'text' ? content.text : 'No response generated.';
    return c.json({ reply });
  } catch (err) {
    if (err instanceof AiCreditsError) return c.json({ error: err.message, reply: err.message }, 402);
    return c.json({ reply: `AI error: ${String(err)}` }, 500);
  }
});

class EmptyAnswer extends Error {}

// POST /api/ai/compose — draft or improve an announcement
const composeSchema = z.object({
  mode: z.enum(['draft', 'improve']),
  brief: z.string().max(500).optional(),
  existingContent: z.string().max(8000).optional(),
});

aiRoute.post('/compose', zValidator('json', composeSchema), async (c) => {
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) return c.json({ error: 'AI not configured' }, 503);

  const { mode, brief, existingContent } = c.req.valid('json');
  const client = new Anthropic({ apiKey });
  const model = aiModel('assist');

  let prompt: string;

  if (mode === 'draft') {
    if (!brief?.trim()) return c.json({ error: 'brief is required for draft mode' }, 400);
    prompt = `You are a B2B communications writer. Write a clear, professional announcement in Markdown based on this brief.

BRIEF: ${brief}

RULES:
- Use ## for the subject/title line (one line only)
- Write in plain, direct language — no corporate jargon
- Include a specific call to action if implied by the brief
- Keep it under 300 words
- Use Markdown for structure (bold for key terms, bullet lists if there are multiple items)
- Do NOT include an email subject line, greeting like "Hi team", or sign-off — just the body
- Return ONLY the Markdown announcement content, nothing else`;
  } else {
    if (!existingContent?.trim()) return c.json({ error: 'existingContent is required for improve mode' }, 400);
    prompt = `You are a B2B communications editor. Improve the announcement below: make it clearer, more direct, and more professional. Keep the same intent and all key facts.

ORIGINAL:
${existingContent}

RULES:
- Preserve all dates, numbers, URLs, and technical details exactly
- Keep the same Markdown structure (headings, bullets, bold) unless restructuring improves clarity
- Remove filler phrases and passive voice
- Keep it under 300 words if possible
- Return ONLY the improved Markdown content, nothing else`;
  }

  try {
    const content = await withAiCredits(
      getDb(),
      { orgId: c.get('orgId') as string, userId: c.get('userId') },
      'assist',
      async () => {
        const resp = await client.messages.create({
          model,
          max_tokens: aiMaxTokens('assist'),
          messages: [{ role: 'user', content: prompt }],
        });
        const block = resp.content[0];
        const text = block?.type === 'text' ? block.text.trim() : '';
        if (!text) throw new EmptyAnswer();
        return text;
      },
    );
    return c.json({ content });
  } catch (err) {
    if (err instanceof AiCreditsError) return c.json({ error: err.message }, 402);
    if (err instanceof EmptyAnswer) return c.json({ error: 'No content generated' }, 500);
    return c.json({ error: `AI error: ${String(err)}` }, 500);
  }
});
