import { AiCreditsError, withAiCredits } from '../services/ai-credits.js';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { announcementFor } from '../lib/announcement-access.js';
import {
  deleteLangVariant,
  listLangVariants,
  upsertAiLangVariant,
  upsertManualLangVariant,
} from '../repositories/lang-variants.js';
import { setPartnerLanguage } from '../repositories/partners.js';
import { getDb } from '../database.js';
import { assertLanguageVersionFits } from '../services/announcement-design.js';
import { RecipientError } from '../services/can-send.js';
import type { HonoEnv } from '../hono-types.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';
import Anthropic from '@anthropic-ai/sdk';

const router = new Hono<HonoEnv>();

router.get('/:id/lang-variants', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const seen = await announcementFor(c, c.req.param('id'), false);
  if ('response' in seen) return seen.response;
  const ann = seen.announcement;

  const variantList = await listLangVariants(db, ann.id);
  return c.json({ variants: variantList });
});

router.post(
  '/:id/lang-variants',
  zValidator(
    'json',
    z.object({
      language: z.string().min(2).max(10),
      source: z.string().min(1),
    }),
  ),
  async (c) => {
    const db = getDb();
    const orgId = c.get('orgId');
    const { language, source } = c.req.valid('json');
    const seen = await announcementFor(c, c.req.param('id'), false);
    if ('response' in seen) return seen.response;
    const ann = seen.announcement;

    try {
      await assertLanguageVersionFits(ann, source);
    } catch (err) {
      if (err instanceof RecipientError) return c.json({ error: err.message }, 400);
      throw err;
    }
    const variant = await upsertManualLangVariant(db, ann.id, language, source);
    return c.json({ variant });
  },
);

router.post(
  '/:id/lang-variants/translate',
  zValidator(
    'json',
    z.object({
      targetLanguage: z.string().min(2).max(10),
    }),
  ),
  async (c) => {
    const db = getDb();
    const orgId = c.get('orgId');
    const { targetLanguage } = c.req.valid('json');
    const seen = await announcementFor(c, c.req.param('id'), false);
    if ('response' in seen) return seen.response;
    const ann = seen.announcement;

    const anthropicKey = process.env['ANTHROPIC_API_KEY'];
    if (!anthropicKey) return c.json({ error: 'Translation not configured' }, 503);

    const client = new Anthropic({ apiKey: anthropicKey });
    let msg;
    try {
      msg = await withAiCredits(db, { orgId, userId: c.get('userId') }, 'translate', () =>
        client.messages.create({
          model: aiModel('translate'),
          max_tokens: aiMaxTokens('translate'),
          messages: [
            {
              role: 'user',
              content: `Translate the following announcement text to ${targetLanguage}. Preserve all markdown formatting and {{variable}} placeholders exactly as-is. Return only the translated text, no preamble.\n\n${ann.source}`,
            },
          ],
        }),
      );
    } catch (err) {
      if (err instanceof AiCreditsError) return c.json({ error: err.message }, 402);
      throw err;
    }

    const translated = msg.content[0]?.type === 'text' ? msg.content[0].text : '';

    try {
      await assertLanguageVersionFits(ann, translated);
    } catch (err) {
      if (err instanceof RecipientError) return c.json({ error: err.message }, 400);
      throw err;
    }
    const variant = await upsertAiLangVariant(db, ann.id, targetLanguage, translated);

    return c.json({ variant });
  },
);

router.delete('/:id/lang-variants/:language', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const seen = await announcementFor(c, c.req.param('id'), false);
  if ('response' in seen) return seen.response;
  const ann = seen.announcement;

  await deleteLangVariant(db, ann.id, c.req.param('language'));
  return c.json({ ok: true });
});

export const partnerLanguageRouter = new Hono<HonoEnv>();
partnerLanguageRouter.put(
  '/:id/language',
  zValidator(
    'json',
    z.object({
      preferredLanguage: z.string().min(2).max(10),
    }),
  ),
  async (c) => {
    const db = getDb();
    const orgId = c.get('orgId');
    const { preferredLanguage } = c.req.valid('json');
    const updated = await setPartnerLanguage(db, orgId, c.req.param('id'), preferredLanguage);
    if (!updated) return c.json({ error: 'Not found' }, 404);
    return c.json({ ok: true });
  },
);

export { router as langVariantsRouter };
