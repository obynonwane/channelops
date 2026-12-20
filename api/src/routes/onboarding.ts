import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { orgContext } from '../middleware/org-context.js';
import { getDb, getOwnerDb } from '../database.js';
import { countChannelsByEnv, countChannelsInSpaceByEnv, orgHasChannels } from '../repositories/channels.js';
import { getActiveSpace, getSpaceMember } from '../repositories/spaces.js';
import { completeOrgSetup, getOnboardingCompletedAt } from '../repositories/orgs.js';
import { countUsersInOrg, hasUserWithEmailDomainInOtherOrgsAcrossOrgs } from '../repositories/users.js';
import type { HonoEnv } from '../hono-types.js';

export const onboardingRoute = new Hono<HonoEnv>();

onboardingRoute.use(orgContext);

const statusQuery = z.object({ spaceId: z.string().uuid().optional() });

// GET /api/onboarding/status[?spaceId=]
// The setup checklist. With a spaceId, channelConnected is about that space; the other steps and `complete` stay
// about the whole organisation.
onboardingRoute.get('/status', zValidator('query', statusQuery), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();

  if (spaceId) {
    const space = await getActiveSpace(db, orgId, spaceId);
    const member = space ? await getSpaceMember(db, spaceId, c.get('userId')) : undefined;
    if (!member) return c.json({ error: 'You do not have access to that team' }, 403);
  }

  const orgSetupComplete = (await getOnboardingCompletedAt(db, orgId)) != null;
  const orgLiveChannels = (await countChannelsByEnv(db, orgId, 'live')) > 0;
  const channelConnected = spaceId
    ? (await countChannelsInSpaceByEnv(db, orgId, spaceId, 'live')) > 0
    : orgLiveChannels;
  const hasChannels = await orgHasChannels(db, orgId);
  const testSent = (await countChannelsByEnv(db, orgId, 'test')) > 0;
  const teammateInvited = (await countUsersInOrg(db, orgId)) > 1;

  const complete = orgLiveChannels && testSent && teammateInvited;

  return c.json({ orgSetupComplete, channelConnected, hasChannels, testSent, teammateInvited, complete });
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

  const updated = await completeOrgSetup(db, orgId, { name, displayName });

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
  const conflict = await hasUserWithEmailDomainInOtherOrgsAcrossOrgs(getOwnerDb(), orgId, domain);

  return c.json({ conflict, domain });
});
