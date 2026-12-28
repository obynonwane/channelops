import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { callerOf } from '../lib/space-access.js';
import { orgContext } from '../middleware/org-context.js';
import { signatureSchema } from '../services/email-design/schema.js';
import { mySignOff, removeSignOff, saveSignOff } from '../services/email-images.js';
import type { HonoEnv } from '../hono-types.js';

export const emailSignatureRoute = new Hono<HonoEnv>();
emailSignatureRoute.use(orgContext);

emailSignatureRoute.get('/', async (c) => c.json({ signature: await mySignOff(getDb(), callerOf(c)) }));

emailSignatureRoute.put(
  '/',
  zValidator('json', z.object({ signature: signatureSchema.pipe(z.string().trim().min(1)) })),
  async (c) => {
    await saveSignOff(getDb(), callerOf(c), c.req.valid('json').signature);
    return c.json({ signature: c.req.valid('json').signature });
  },
);

emailSignatureRoute.delete('/', async (c) => {
  await removeSignOff(getDb(), callerOf(c));
  return c.json({ ok: true });
});
