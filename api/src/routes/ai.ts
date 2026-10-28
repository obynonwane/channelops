import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import Anthropic from '@anthropic-ai/sdk';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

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

aiRoute.post('/chat', zValidator('json', chatSchema), async c => {
  const { message } = c.req.valid('json');

  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) {
    return c.json({ reply: "AI is not configured. Set ANTHROPIC_API_KEY in the environment." });
  }

  try {
    const client = new Anthropic({ apiKey });
    const model = process.env['AI_CHAT_MODEL'] ?? 'claude-haiku-4-5-20251001';
    const response = await client.messages.create({
      model,
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: message }],
    });

    const content = response.content[0];
    const reply = content?.type === 'text' ? content.text : 'No response generated.';
    return c.json({ reply });
  } catch (err) {
    return c.json({ reply: `AI error: ${String(err)}` }, 500);
  }
});
