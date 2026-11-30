import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { orgByokCredentials } from '../db/index.js';
import { getDb } from '../database.js';
import { encryptSecret, makeKeyHint } from '../lib/encrypt.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

const PROVIDERS = ['anthropic', 'twilio', 'resend', 'slack'] as const;

const router = new Hono<HonoEnv>();

router.use(orgContext);

router.get('/', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const rows = await db.query.orgByokCredentials.findMany({
    where: eq(orgByokCredentials.orgId, orgId),
    columns: { encryptedKey: false },
  });
  return c.json({ credentials: rows });
});

router.put(
  '/:provider',
  zValidator(
    'json',
    z.object({
      key: z.string().min(1),
    }),
  ),
  async (c) => {
    const db = getDb();
    const orgId = c.get('orgId');
    const provider = c.req.param('provider');
    if (!(PROVIDERS as readonly string[]).includes(provider)) {
      return c.json({ error: 'Unknown provider' }, 400);
    }
    const { key } = c.req.valid('json');

    let encryptedKey: string;
    try {
      encryptedKey = encryptSecret(key);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('BYOK_ENCRYPTION_KEY')) {
        return c.json(
          {
            error: 'BYOK encryption is not configured on this server. Add BYOK_ENCRYPTION_KEY to the API environment.',
          },
          503,
        );
      }
      return c.json({ error: 'Failed to encrypt credential. Please try again.' }, 500);
    }
    const keyHint = makeKeyHint(key);

    let verified = false;
    if (provider === 'anthropic') {
      try {
        const r = await fetch('https://api.anthropic.com/v1/models', {
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        });
        verified = r.ok;
      } catch {
        verified = false;
      }
    } else if (provider === 'resend') {
      try {
        const r = await fetch('https://api.resend.com/domains', {
          headers: { Authorization: `Bearer ${key}` },
        });
        verified = r.ok;
      } catch {
        verified = false;
      }
    } else if (provider === 'twilio') {
      const parts = key.split(':');
      const sid = parts[0];
      const token = parts[1];
      if (sid && token) {
        try {
          const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}.json`, {
            headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}` },
          });
          verified = r.ok;
        } catch {
          verified = false;
        }
      }
    } else {
      // Slack tokens verified on first use
      verified = true;
    }

    const [row] = await db
      .insert(orgByokCredentials)
      .values({
        orgId,
        provider,
        encryptedKey,
        keyHint,
        verified,
      })
      .onConflictDoUpdate({
        target: [orgByokCredentials.orgId, orgByokCredentials.provider],
        set: { encryptedKey, keyHint, verified, updatedAt: new Date() },
      })
      .returning({
        id: orgByokCredentials.id,
        provider: orgByokCredentials.provider,
        keyHint: orgByokCredentials.keyHint,
        verified: orgByokCredentials.verified,
      });

    return c.json({ credential: row });
  },
);

router.delete('/:provider', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const provider = c.req.param('provider');
  await db
    .delete(orgByokCredentials)
    .where(and(eq(orgByokCredentials.orgId, orgId), eq(orgByokCredentials.provider, provider)));
  return c.json({ ok: true });
});

export { router as byokRouter };
