import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { announcements, announcementLangVariants, partners } from '../db/index.js';
import { getDb } from '../database.js';
import type { HonoEnv } from '../hono-types.js';
import Anthropic from '@anthropic-ai/sdk';

const router = new Hono<HonoEnv>();

router.get('/:id/lang-variants', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, c.req.param('id')), eq(announcements.orgId, orgId)),
  });
  if (!ann) return c.json({ error: 'Not found' }, 404);

  const variantList = await db.query.announcementLangVariants.findMany({
    where: eq(announcementLangVariants.announcementId, ann.id),
  });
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
    const ann = await db.query.announcements.findFirst({
      where: and(eq(announcements.id, c.req.param('id')), eq(announcements.orgId, orgId)),
    });
    if (!ann) return c.json({ error: 'Not found' }, 404);

    const [variant] = await db
      .insert(announcementLangVariants)
      .values({
        announcementId: ann.id,
        language,
        source,
        status: 'draft',
        translatedBy: 'manual',
      })
      .onConflictDoUpdate({
        target: [announcementLangVariants.announcementId, announcementLangVariants.language],
        set: { source, updatedAt: new Date() },
      })
      .returning();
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
    const ann = await db.query.announcements.findFirst({
      where: and(eq(announcements.id, c.req.param('id')), eq(announcements.orgId, orgId)),
    });
    if (!ann) return c.json({ error: 'Not found' }, 404);

    const anthropicKey = process.env['ANTHROPIC_API_KEY'];
    if (!anthropicKey) return c.json({ error: 'Translation not configured' }, 503);

    const client = new Anthropic({ apiKey: anthropicKey });
    const msg = await client.messages.create({
      model: 'claude-haiku-4-5',
      max_tokens: 2048,
      messages: [
        {
          role: 'user',
          content: `Translate the following announcement text to ${targetLanguage}. Preserve all markdown formatting and {{variable}} placeholders exactly as-is. Return only the translated text, no preamble.\n\n${ann.source}`,
        },
      ],
    });

    const translated = msg.content[0]?.type === 'text' ? msg.content[0].text : '';

    const [variant] = await db
      .insert(announcementLangVariants)
      .values({
        announcementId: ann.id,
        language: targetLanguage,
        source: translated,
        status: 'draft',
        translatedBy: 'ai',
      })
      .onConflictDoUpdate({
        target: [announcementLangVariants.announcementId, announcementLangVariants.language],
        set: { source: translated, translatedBy: 'ai', updatedAt: new Date() },
      })
      .returning();

    return c.json({ variant });
  },
);

router.delete('/:id/lang-variants/:language', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, c.req.param('id')), eq(announcements.orgId, orgId)),
  });
  if (!ann) return c.json({ error: 'Not found' }, 404);

  await db
    .delete(announcementLangVariants)
    .where(
      and(
        eq(announcementLangVariants.announcementId, ann.id),
        eq(announcementLangVariants.language, c.req.param('language')),
      ),
    );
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
    const [updated] = await db
      .update(partners)
      .set({ preferredLanguage })
      .where(and(eq(partners.id, c.req.param('id')), eq(partners.orgId, orgId)))
      .returning({ id: partners.id });
    if (!updated) return c.json({ error: 'Not found' }, 404);
    return c.json({ ok: true });
  },
);

export { router as langVariantsRouter };
