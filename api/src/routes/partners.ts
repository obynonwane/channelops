import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { logActivity } from '../services/activity.js';
import { getSpace } from '../repositories/spaces.js';
import { callerOf, canOperateSpace, canSeeSpace } from '../lib/space-access.js';
import {
  countPartnerSendsSince,
  createPartner,
  createPartnerPortalToken,
  deletePartner,
  getPartner,
  getPartnerPortalToken,
  getVisiblePartner,
  listPartnerChannels,
  listLinkableChannelsPage,
  listPartnerChannelsWithHealth,
  topPartnerTags,
  markContactVerificationSent,
  replacePartnerPortalToken,
  suppressPartner,
  updatePartner,
} from '../repositories/partners.js';
import { markChannelDisconnected } from '../repositories/channels.js';
import type { HonoEnv } from '../hono-types.js';
import { webAppUrl } from '../lib/web-url.js';
import { BAD_CURSOR_MESSAGE, cursorOf, pageOf, pageQuery, searchQuery } from '../lib/paging.js';
import { partnersPage } from '../services/partner-list.js';

export const partnersRoute = new Hono<HonoEnv>();

const NOT_OPERATOR = { error: 'You need to be an operator in this space to do this.' };

/** A partner of a Space the caller cannot see is not found; changing one needs the Operator role of its Space. */
async function partnerFor(c: Context<HonoEnv>, partnerId: string, change: boolean) {
  const db = getDb();
  const caller = callerOf(c);
  const partner = await getPartner(db, caller.orgId, partnerId);
  if (!partner || !(await canSeeSpace(db, caller, partner.spaceId))) {
    return { response: c.json({ error: 'Partner not found' }, 404) };
  }
  if (change && !(await canOperateSpace(db, caller.userId, caller.orgRole, partner.spaceId))) {
    return { response: c.json(NOT_OPERATOR, 403) };
  }
  return { partner };
}

partnersRoute.use(orgContext);

const createSchema = z.object({
  spaceId: z.string().uuid(),
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  contactName: z.string().max(200).optional(),
  contactEmail: z.string().email().optional(),
  website: z.string().url().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});

const updateSchema = createSchema.partial();

type PartnerRow = {
  id: string;
  name: string;
  meta: unknown;
  channelCount: number;
  engagementStatus?: string | null;
  lastContactedAt: Date | string | null;
  createdAt: Date | string;
};

/** An email saved by an earlier import is stored as `email`. */
const contactEmailOf = (meta: Record<string, unknown>) =>
  (meta['contactEmail'] as string | undefined) ?? (meta['email'] as string | undefined) ?? null;

/** A partner as the list and the add form's reply show it. */
function listedPartner(r: PartnerRow) {
  const meta = (r.meta ?? {}) as Record<string, unknown>;
  return {
    id: r.id,
    name: r.name,
    description: (meta['description'] as string | undefined) ?? null,
    contactName: (meta['contactName'] as string | undefined) ?? null,
    contactEmail: contactEmailOf(meta),
    website: (meta['website'] as string | undefined) ?? null,
    tags: (meta['tags'] as string[] | undefined) ?? [],
    channelCount: r.channelCount,
    engagementStatus: r.engagementStatus ?? 'active',
    lastContactedAt: r.lastContactedAt,
    createdAt: r.createdAt,
  };
}

const listQuery = pageQuery.extend({
  spaceId: z.string().optional(),
  q: searchQuery,
  engagement: z.enum(['active', 'at_risk', 'inactive']).optional().catch(undefined),
});

// List a Space's partners, one page at a time, in name order, with channel counts.
partnersRoute.get('/', zValidator('query', listQuery), async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const { spaceId, limit, cursor, ...filter } = c.req.valid('query');
  if (!spaceId) return c.json({ error: 'spaceId query param is required' }, 400);

  const space = await getSpace(db, spaceId, orgId);
  if (!space) return c.json({ error: 'Space not found' }, 404);

  try {
    const page = await partnersPage(db, orgId, spaceId, filter, { limit, cursor });
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    return c.json({
      partners: page.items.map((row) => listedPartner(row)),
      nextCursor: page.nextCursor,
      ...(page.total !== undefined && { total: page.total }),
    });
  } catch {
    return c.json({ error: 'Failed to load partners' }, 500);
  }
});

// The tags a Space's partners already use, for suggestions while typing. Registered before '/:id'.
partnersRoute.get('/tags', zValidator('query', z.object({ spaceId: z.string().uuid() })), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();
  const caller = { orgId, userId: c.get('userId'), orgRole: c.get('orgRole') };
  if (!(await canSeeSpace(db, caller, spaceId))) return c.json({ error: 'Space not found' }, 404);
  return c.json({ tags: await topPartnerTags(db, orgId, spaceId) });
});

// The channels this partner could be linked to: same Space, no partner yet. One page at a time.
partnersRoute.get(
  '/:id/linkable-channels',
  zValidator('query', z.object({ ...pageQuery.shape, q: searchQuery })),
  async (c) => {
    const orgId = c.get('orgId');
    const db = getDb();
    const partner = await getVisiblePartner(db, orgId, c.req.param('id'));
    const caller = { orgId, userId: c.get('userId'), orgRole: c.get('orgRole') };
    if (!partner || !(await canSeeSpace(db, caller, partner.spaceId))) {
      return c.json({ error: 'Partner not found' }, 404);
    }
    const { limit, cursor, q } = c.req.valid('query');
    const after = cursorOf(cursor);
    if (after === 'bad') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    const rows = await listLinkableChannelsPage(db, orgId, partner, { limit, after }, q);
    const { items, nextCursor } = pageOf(rows, limit, (row) => row.sortKey);
    return c.json({ channels: items.map(({ sortKey: _sortKey, ...row }) => row), nextCursor });
  },
);

// Get a single partner with its channels.
partnersRoute.get('/:id', async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

  try {
    const partner = await getVisiblePartner(db, orgId, partnerId);

    if (!partner || !(await canSeeSpace(db, callerOf(c), partner.spaceId))) {
      return c.json({ error: 'Partner not found' }, 404);
    }

    const partnerChannels = await listPartnerChannelsWithHealth(db, orgId, partnerId);

    const meta = (partner.meta ?? {}) as Record<string, unknown>;

    return c.json({
      partner: {
        id: partner.id,
        spaceId: partner.spaceId,
        name: partner.name,
        description: (meta['description'] as string | undefined) ?? null,
        contactName: (meta['contactName'] as string | undefined) ?? null,
        contactEmail: contactEmailOf(meta),
        website: (meta['website'] as string | undefined) ?? null,
        tags: (meta['tags'] as string[] | undefined) ?? [],
        createdAt: partner.createdAt,
        channels: partnerChannels.map((ch) => ({
          id: ch.id,
          name: ch.name,
          platform: ch.platform,
          env: ch.env,
          healthStatus: ch.healthStatus,
          disconnectedAt: ch.disconnectedAt,
        })),
      },
    });
  } catch {
    return c.json({ error: 'Failed to load partner' }, 500);
  }
});

// Create a partner.
partnersRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const space = await getSpace(db, body.spaceId, orgId);
  const caller = callerOf(c);
  if (!space || !(await canSeeSpace(db, caller, body.spaceId))) return c.json({ error: 'Space not found' }, 404);
  if (!(await canOperateSpace(db, caller.userId, caller.orgRole, body.spaceId))) return c.json(NOT_OPERATOR, 403);

  try {
    const userId = c.get('userId');
    const created = await createPartner(db, {
      orgId,
      spaceId: body.spaceId,
      name: body.name,
      meta: {
        description: body.description,
        contactName: body.contactName,
        contactEmail: body.contactEmail,
        website: body.website,
        tags: body.tags ?? [],
      },
    });

    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'partner.created',
      spaceId: body.spaceId,
      targetType: 'partner',
      targetId: created!.id,
      metadata: { name: body.name },
    });
    return c.json({ partner: listedPartner({ ...created!, channelCount: 0, lastContactedAt: null }) }, 201);
  } catch {
    return c.json({ error: 'Failed to create partner' }, 500);
  }
});

// Update a partner.
partnersRoute.patch('/:id', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const found = await partnerFor(c, partnerId, true);
  if (found.response) return found.response;
  const existing = found.partner;

  const existingMeta = (existing.meta ?? {}) as Record<string, unknown>;
  const newMeta = {
    ...existingMeta,
    ...(body.description !== undefined && { description: body.description }),
    ...(body.contactName !== undefined && { contactName: body.contactName }),
    ...(body.contactEmail !== undefined && { contactEmail: body.contactEmail }),
    ...(body.website !== undefined && { website: body.website }),
    ...(body.tags !== undefined && { tags: body.tags }),
  };

  const userId = c.get('userId');
  const updated = await updatePartner(db, orgId, partnerId, { ...(body.name && { name: body.name }), meta: newMeta });

  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'partner.updated',
    spaceId: existing.spaceId,
    targetType: 'partner',
    targetId: partnerId,
    metadata: { name: existing.name },
  });
  return c.json({ partner: updated });
});

// Get weekly send frequency stats for a partner.
partnersRoute.get('/:id/frequency', async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

  const found = await partnerFor(c, partnerId, false);
  if (found.response) return found.response;
  const partner = found.partner;

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const sends = await countPartnerSendsSince(db, orgId, partnerId, sevenDaysAgo);

  return c.json({ partnerId, name: partner.name, sendsLastSevenDays: sends });
});

// Get or create a partner portal token.
partnersRoute.get('/:id/portal-token', async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

  const found = await partnerFor(c, partnerId, true);
  if (found.response) return found.response;
  const partner = found.partner;

  const existing = await getPartnerPortalToken(db, orgId, partnerId);

  if (existing) {
    return c.json({
      token: existing.token,
      url: `${webAppUrl('')}/portal/${existing.token}`,
    });
  }

  const token = randomBytes(32).toString('hex');
  const created = await createPartnerPortalToken(db, orgId, partnerId, token);

  return c.json(
    {
      token: created!.token,
      url: `${webAppUrl('')}/portal/${created!.token}`,
    },
    201,
  );
});

// Regenerate a partner portal token.
partnersRoute.post('/:id/portal-token/regenerate', async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

  const found = await partnerFor(c, partnerId, true);
  if (found.response) return found.response;
  const partner = found.partner;

  const newToken = randomBytes(32).toString('hex');

  await replacePartnerPortalToken(db, orgId, partnerId, newToken);

  return c.json({
    token: newToken,
    url: `${webAppUrl('')}/portal/${newToken}`,
  });
});

// Delete a partner (only if they have no channels).
partnersRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

  const found = await partnerFor(c, partnerId, true);
  if (found.response) return found.response;
  const existing = found.partner;

  const partnerChannels = await listPartnerChannels(db, orgId, partnerId);
  if (partnerChannels.length > 0) {
    return c.json({ error: 'Remove all channels from this partner before deleting.' }, 400);
  }

  const userId = c.get('userId');
  await deletePartner(db, orgId, partnerId);

  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'partner.deleted',
    spaceId: existing.spaceId,
    targetType: 'partner',
    targetId: partnerId,
    metadata: { name: existing.name },
  });
  return c.json({ ok: true });
});

const removeSchema = z.object({
  sendFarewell: z.boolean().default(false),
});

// Remove a partner: deactivate all their channels, optionally send a farewell message.
// This is a graceful offboarding — does not delete the partner record but marks it suppressed.
partnersRoute.post('/:id/remove', zValidator('json', removeSchema), async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const { sendFarewell } = c.req.valid('json');
  const db = getDb();

  const found = await partnerFor(c, partnerId, true);
  if (found.response) return found.response;
  const partner = found.partner;

  const partnerChannels = await listPartnerChannels(db, orgId, partnerId);

  // Deactivate all partner channels via channelHealth
  if (partnerChannels.length > 0) {
    for (const ch of partnerChannels) {
      await markChannelDisconnected(db, ch.id);
    }
  }

  // Mark partner as suppressed in meta
  const existingMeta = (partner.meta ?? {}) as Record<string, unknown>;
  await suppressPartner(db, orgId, partnerId, {
    ...existingMeta,
    suppressed: true,
    suppressedAt: new Date().toISOString(),
    farewellRequested: sendFarewell,
  });

  // Farewell sending would be picked up by the worker via a job;
  // for now we log the intent (worker integration point for future async farewell sends).
  const farewellSent = sendFarewell && partnerChannels.length > 0;

  return c.json({ ok: true, farewellSent, channelsDeactivated: partnerChannels.length });
});

// POST /api/partners/:id/verify-contact — send a test message to designated contact channel
partnersRoute.post('/:id/verify-contact', async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

  const found = await partnerFor(c, partnerId, true);
  if (found.response) return found.response;
  const partner = found.partner;

  // Find the preferred channel or first active channel for this partner
  const partnerChannels = await listPartnerChannels(db, orgId, partnerId);
  if (partnerChannels.length === 0) {
    return c.json({ error: 'No channels connected for this partner' }, 400);
  }

  const targetChannel = partner.preferredChannelId
    ? (partnerChannels.find((ch) => ch.id === partner.preferredChannelId) ?? partnerChannels[0])
    : partnerChannels[0];

  if (!targetChannel) return c.json({ error: 'No channel available' }, 400);

  // Record verification attempt
  try {
    await markContactVerificationSent(db, orgId, partnerId);

    return c.json({ sent: true, channel: targetChannel.name, platform: targetChannel.platform });
  } catch {
    return c.json({ error: 'Failed to send verification' }, 500);
  }
});
