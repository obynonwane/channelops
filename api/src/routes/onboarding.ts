import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { sql, eq, and, ne } from 'drizzle-orm';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import { channels, users, orgs } from '../db/schema.js';
import type { HonoEnv } from '../hono-types.js';

export const onboardingRoute = new Hono<HonoEnv>();

onboardingRoute.use(orgContext);

// GET /api/onboarding/status
// Returns whether org setup is complete plus the 3-step channel-connection checklist.
onboardingRoute.get('/status', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { onboardingCompletedAt: true },
  });
  const orgSetupComplete = org?.onboardingCompletedAt != null;

  const [chanRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.env, 'live')));
  const channelConnected = (chanRow?.n ?? 0) > 0;

  const [testRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.env, 'test')));
  const testSent = (testRow?.n ?? 0) > 0;

  const [memberRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.orgId, orgId));
  const teammateInvited = (memberRow?.n ?? 1) > 1;

  const complete = channelConnected && testSent && teammateInvited;

  return c.json({ orgSetupComplete, channelConnected, testSent, teammateInvited, complete });
});

// PATCH /api/onboarding/org-setup
// Sets the org name and sender display name, marks onboarding complete.
const orgSetupSchema = z.object({
  name: z.string().min(1).max(100).trim(),
  displayName: z.string().min(1).max(100).trim(),
});

onboardingRoute.patch('/org-setup', zValidator('json', orgSetupSchema), async (c) => {
  const orgId = c.get('orgId');
  const { name, displayName } = c.req.valid('json');
  const db = getDb();

  const [updated] = await db
    .update(orgs)
    .set({ name, displayName, onboardingCompletedAt: new Date() })
    .where(eq(orgs.id, orgId))
    .returning({ id: orgs.id, name: orgs.name, displayName: orgs.displayName });

  if (!updated) return c.json({ error: 'Organisation not found' }, 404);
  return c.json({ ok: true, org: updated });
});

// GET /api/onboarding/check-domain?email=you@acme.com
// Returns whether another org already has members with this email domain.
onboardingRoute.get('/check-domain', async (c) => {
  const orgId = c.get('orgId');
  const email = c.req.query('email') ?? '';
  const domain = email.includes('@') ? email.split('@')[1]?.toLowerCase() : email.toLowerCase();

  // Personal / shared domains are not useful for org matching
  const PERSONAL_DOMAINS = new Set([
    'gmail.com',
    'yahoo.com',
    'hotmail.com',
    'outlook.com',
    'icloud.com',
    'protonmail.com',
    'me.com',
    'live.com',
  ]);

  if (!domain || PERSONAL_DOMAINS.has(domain)) {
    return c.json({ conflict: false });
  }

  const db = getDb();

  // Find any other org that has at least one user with this email domain
  const [existing] = await db
    .select({ orgId: users.orgId })
    .from(users)
    .where(and(sql`lower(${users.email}) like ${'%@' + domain}`, ne(users.orgId, orgId)))
    .limit(1);

  return c.json({ conflict: !!existing, domain });
});
