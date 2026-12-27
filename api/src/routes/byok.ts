import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { deleteByokCredential, listByokCredentials, upsertByokCredential } from '../repositories/byok.js';
import { getDb } from '../database.js';
import { encryptSecret, makeKeyHint } from '../lib/encrypt.js';
import { getEmailProvider } from '../services/email-providers/registry.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

const PROVIDERS = ['anthropic', 'twilio', 'resend', 'slack'] as const;

async function probe(url: string, headers: Record<string, string>) {
  try {
    return (await fetch(url, { headers })).ok;
  } catch {
    return false;
  }
}

/** Checks the key against the provider where that is cheap; Slack tokens are verified on first use. */
async function verifyProviderKey(provider: string, key: string): Promise<boolean> {
  if (provider === 'anthropic') {
    return probe('https://api.anthropic.com/v1/models', { 'x-api-key': key, 'anthropic-version': '2023-06-01' });
  }
  if (provider === 'resend') return (await getEmailProvider('resend').checkKey?.(key)) ?? false;
  if (provider === 'twilio') {
    const [sid, token] = key.split(':');
    if (!sid || !token) return false;
    return probe(`https://api.twilio.com/2010-04-01/Accounts/${sid}.json`, {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
    });
  }
  return true;
}

const router = new Hono<HonoEnv>();

router.use(orgContext);

router.get('/', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const rows = await listByokCredentials(db, orgId);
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

    const verified = await verifyProviderKey(provider, key);

    const row = await upsertByokCredential(db, { orgId, provider, encryptedKey, keyHint, verified });

    return c.json({ credential: row });
  },
);

router.delete('/:provider', async (c) => {
  const db = getDb();
  const orgId = c.get('orgId');
  const provider = c.req.param('provider');
  await deleteByokCredential(db, orgId, provider);
  return c.json({ ok: true });
});

export { router as byokRouter };
