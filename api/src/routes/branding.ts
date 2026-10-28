import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgs } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { checkFeature } from '../middleware/plan-limits.js';
import type { HonoEnv } from '../hono-types.js';

export const brandingRoute = new Hono<HonoEnv>();

brandingRoute.use(orgContext);

brandingRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { displayName: true, logoUrl: true, emailFromName: true, plan: true },
  });

  if (!org) return c.json({ error: 'Organisation not found' }, 404);

  return c.json({
    branding: {
      displayName: org.displayName,
      logoUrl: org.logoUrl,
      emailFromName: org.emailFromName,
    },
  });
});

const patchSchema = z.object({
  displayName: z.string().max(80).nullable().optional(),
  logoUrl: z.string().url().max(2048).nullable().optional(),
  emailFromName: z.string().max(80).nullable().optional(),
});

brandingRoute.patch('/', zValidator('json', patchSchema), async c => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  try {
    await checkFeature(db, orgId, 'branding');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Plan limit exceeded' }, 402);
  }

  const updates: Record<string, string | null> = {};
  if (body.displayName !== undefined)  updates['displayName'] = body.displayName;
  if (body.logoUrl !== undefined)       updates['logoUrl'] = body.logoUrl;
  if (body.emailFromName !== undefined) updates['emailFromName'] = body.emailFromName;

  if (Object.keys(updates).length === 0) {
    return c.json({ error: 'No fields to update' }, 400);
  }

  const [updated] = await db
    .update(orgs)
    .set(updates)
    .where(eq(orgs.id, orgId))
    .returning({
      displayName: orgs.displayName,
      logoUrl: orgs.logoUrl,
      emailFromName: orgs.emailFromName,
    });

  return c.json({ branding: updated });
});
