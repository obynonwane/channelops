/**
 * Claude-powered message formatter.
 * Converts operator-authored Markdown to platform-native formats.
 *
 * Models come from the `classify` and `compose` tiers in `lib/ai-models.ts`, which the admin system settings override.
 */

import type { Db } from '../db/index.js';
import { withAiCredits } from './ai-credits.js';
import Anthropic from '@anthropic-ai/sdk';
import type { Platform } from '../types/index.js';
import { getSystemSetting } from '../db/index.js';

function getClient(): Anthropic {
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not configured');
  return new Anthropic({ apiKey });
}

const PLATFORM_RULES: Record<string, string> = {
  slack: `
Format for Slack (mrkdwn):
- Bold: *text*
- Italic: _text_
- Inline code: \`code\`
- Code block: \`\`\`code\`\`\`
- Link: <URL|label>
- Bullet list: start lines with •
- Do NOT use # headings — use *bold* instead
- Preserve paragraph breaks with blank lines`,

  telegram: `
Format for Telegram (HTML parse_mode):
- Bold: <b>text</b>
- Italic: <i>text</i>
- Code: <code>text</code>
- Pre: <pre>text</pre>
- Link: <a href="URL">label</a>
- Bullet list: start lines with •
- Do NOT include raw Markdown syntax`,

  discord: `
Format for Discord (Markdown):
- Bold: **text**
- Italic: *text*
- Inline code: \`code\`
- Code block: \`\`\`code\`\`\`
- Link: [label](URL)
- Bullet list: start lines with -
- Headings: ## or ###`,

  email: `
Format for email (plain text with light structure):
- Use ALL CAPS for section headings
- Bullet lists with -
- Links as plain URLs
- Separate sections with blank lines`,

  teams: `
Format for Microsoft Teams (Markdown subset):
- Bold: **text**
- Italic: *text*
- Code: \`code\`
- Bullet: -`,

  whatsapp: `
Format for WhatsApp:
- Bold: *text*
- Italic: _text_
- Strikethrough: ~text~
- Monospace: \`\`\`text\`\`\`
- No markdown links — paste URLs as plain text`,
};

const FALLBACK_RULES = `
Format for the target platform using conservative plain text.
Preserve the meaning and structure of the original message.`;

export type FormatResult = {
  platform: Platform;
  text: string;
  payload: { title: string; text: string };
  /** Set when the model could not be used and the text is the original. */
  fellBack?: true;
};

export type FormatPayer = { db: Db; orgId: string; userId: string };

export async function formatForPlatform(source: string, platform: Platform, title: string): Promise<FormatResult> {
  const rules = PLATFORM_RULES[platform] ?? FALLBACK_RULES;

  const [formatModel, formatMaxTokensStr] = await Promise.all([
    getSystemSetting('ai_format_model'),
    getSystemSetting('ai_format_max_tokens'),
  ]);
  const formatMaxTokens = parseInt(formatMaxTokensStr, 10) || 2048;

  let text = source;
  let fellBack = true;
  try {
    const client = getClient();
    const call = () =>
      client.messages.create({
        model: formatModel,
        max_tokens: formatMaxTokens,
        system: `You are a professional B2B messaging formatter.
Your task is to reformat a message for a specific messaging platform.
${rules}
- Keep every {{field}} and {{field|fallback}} placeholder exactly as written: do not fill, translate, reword or remove it

Output ONLY the reformatted message text — no explanations, no code fences, no preamble.`,
        messages: [
          {
            role: 'user',
            content: `Format this message for ${platform}:\n\n${source}`,
          },
        ],
      });
    const message = await call();
    const textBlock = message.content.find((b) => b.type === 'text');
    if (textBlock?.type === 'text') {
      text = textBlock.text.trim();
      fellBack = false;
    }
  } catch (err) {
    // AI formatting failed — fall back to plain source text rather than crashing.
    console.error(`[formatter] AI format failed for ${platform}:`, err instanceof Error ? err.message : err);
  }

  return { platform, text, payload: { title, text }, ...(fellBack && { fellBack: true as const }) };
}

class NothingFormatted extends Error {
  constructor(readonly results: FormatResult[]) {
    super('The model formatted nothing');
  }
}

/**
 * Format a message for all requested platforms in parallel. With a payer, the whole batch costs one price, which is
 * given back when the model formatted nothing. A payer who cannot pay gets an error, not unformatted text.
 */
export async function formatForPlatforms(
  source: string,
  title: string,
  platforms: Platform[],
  payer?: FormatPayer,
): Promise<FormatResult[]> {
  const run = () => Promise.all(platforms.map((p) => formatForPlatform(source, p, title)));
  if (!payer) return run();
  try {
    return await withAiCredits(payer.db, payer, 'compose', async () => {
      const results = await run();
      if (results.every((r) => r.fellBack)) throw new NothingFormatted(results);
      return results;
    });
  } catch (err) {
    if (err instanceof NothingFormatted) return err.results;
    throw err;
  }
}

/**
 * Classify the tone and urgency of a message using Haiku (fast + cheap).
 * Returns: { tone: 'informational'|'urgent'|'action_required', summary: string }
 */
export async function classifyMessage(source: string): Promise<{
  tone: string;
  summary: string;
}> {
  const [classifyModel, classifyMaxTokensStr] = await Promise.all([
    getSystemSetting('ai_classify_model'),
    getSystemSetting('ai_classify_max_tokens'),
  ]);
  const classifyMaxTokens = parseInt(classifyMaxTokensStr, 10) || 256;

  try {
    const client = getClient();
    const msg = await client.messages.create({
      model: classifyModel,
      max_tokens: classifyMaxTokens,
      system:
        'Classify the message tone and write a one-sentence summary. ' +
        'Respond with JSON: { "tone": "informational"|"urgent"|"action_required", "summary": "..." }',
      messages: [{ role: 'user', content: source }],
    });

    const textBlock = msg.content.find((b) => b.type === 'text');
    const raw = textBlock?.type === 'text' ? textBlock.text.trim() : '{}';
    return JSON.parse(raw) as { tone: string; summary: string };
  } catch {
    return { tone: 'informational', summary: source.slice(0, 100) };
  }
}
