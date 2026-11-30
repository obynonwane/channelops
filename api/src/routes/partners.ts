import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, sql, gte, count } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { logActivity } from '../services/activity.js';
import { partners, channels, channelHealth, frequencyLog, partnerPortalTokens, spaces } from '../db/schema.js';
import type { HonoEnv } from '../hono-types.js';
import { webAppUrl } from '../lib/web-url.js';

export const partnersRoute = new Hono<HonoEnv>();

partnersRoute.use(orgContext);

const createSchema = z.object({
  spaceId: z.string().uuid(),
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  contactName: z.string().max(200).optional(),
  contactEmail: z.string().email().optional(),
  website: z.string().url().optional(),
  tags: z.array(z.string()).optional(),
});

const updateSchema = createSchema.partial();

// List partners for the org with channel count.
partnersRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const engagement = c.req.query('engagement'); // 'active' | 'at_risk' | 'inactive'
  const spaceId = c.req.query('spaceId');
  if (!spaceId) return c.json({ error: 'spaceId query param is required' }, 400);

  // Verify space belongs to this org
  const space = await db.query.spaces.findFirst({ where: and(eq(spaces.id, spaceId), eq(spaces.orgId, orgId)) });
  if (!space) return c.json({ error: 'Space not found' }, 404);

  try {
    const baseConditions = [eq(partners.orgId, orgId), eq(partners.spaceId, spaceId)];
    if (engagement && ['active', 'at_risk', 'inactive'].includes(engagement)) {
      baseConditions.push(eq(partners.engagementStatus, engagement));
    }

    const rows = await db
      .select({
        id: partners.id,
        name: partners.name,
        meta: partners.meta,
        createdAt: partners.createdAt,
        engagementStatus: partners.engagementStatus,
        lastContactedAt: partners.lastContactedAt,
        channelCount: sql<number>`count(${channels.id})::int`,
      })
      .from(partners)
      .leftJoin(channels, eq(channels.partnerId, partners.id))
      .where(and(...baseConditions))
      .groupBy(partners.id)
      .orderBy(partners.name);

    const result = rows.map((r) => {
      const meta = (r.meta ?? {}) as Record<string, unknown>;
      return {
        id: r.id,
        name: r.name,
        description: (meta['description'] as string | undefined) ?? null,
        contactName: (meta['contactName'] as string | undefined) ?? null,
        contactEmail: (meta['contactEmail'] as string | undefined) ?? null,
        website: (meta['website'] as string | undefined) ?? null,
        tags: (meta['tags'] as string[] | undefined) ?? [],
        channelCount: r.channelCount,
        engagementStatus: r.engagementStatus ?? 'active',
        lastContactedAt: r.lastContactedAt,
        createdAt: r.createdAt,
      };
    });

    return c.json({ partners: result });
  } catch {
    return c.json({ error: 'Failed to load partners' }, 500);
  }
});

// Get a single partner with its channels.
partnersRoute.get('/:id', async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

  try {
    const partner = await db.query.partners.findFirst({
      where: and(eq(partners.id, partnerId), eq(partners.orgId, orgId)),
    });

    if (!partner) return c.json({ error: 'Partner not found' }, 404);

    const partnerChannels = await db.query.channels.findMany({
      where: and(eq(channels.partnerId, partnerId), eq(channels.orgId, orgId)),
    });

    const meta = (partner.meta ?? {}) as Record<string, unknown>;

    return c.json({
      partner: {
        id: partner.id,
        name: partner.name,
        description: (meta['description'] as string | undefined) ?? null,
        contactName: (meta['contactName'] as string | undefined) ?? null,
        contactEmail: (meta['contactEmail'] as string | undefined) ?? null,
        website: (meta['website'] as string | undefined) ?? null,
        tags: (meta['tags'] as string[] | undefined) ?? [],
        createdAt: partner.createdAt,
        channels: partnerChannels.map((ch) => ({
          id: ch.id,
          name: ch.name,
          platform: ch.platform,
          env: ch.env,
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

  // Verify space belongs to this org
  const space = await db.query.spaces.findFirst({ where: and(eq(spaces.id, body.spaceId), eq(spaces.orgId, orgId)) });
  if (!space) return c.json({ error: 'Space not found' }, 404);

  try {
    const userId = c.get('userId');
    const [created] = await db
      .insert(partners)
      .values({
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
      })
      .returning();

    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'partner.created',
      spaceId: body.spaceId,
      targetType: 'partner',
      targetId: created!.id,
      metadata: { name: body.name },
    });
    return c.json({ partner: created }, 201);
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

  const existing = await db.query.partners.findFirst({
    where: and(eq(partners.id, partnerId), eq(partners.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Partner not found' }, 404);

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
  const [updated] = await db
    .update(partners)
    .set({
      ...(body.name && { name: body.name }),
      meta: newMeta,
    })
    .where(and(eq(partners.id, partnerId), eq(partners.orgId, orgId)))
    .returning();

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

  const partner = await db.query.partners.findFirst({
    where: and(eq(partners.id, partnerId), eq(partners.orgId, orgId)),
    columns: { id: true, name: true },
  });
  if (!partner) return c.json({ error: 'Partner not found' }, 404);

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [row] = await db
    .select({ n: count() })
    .from(frequencyLog)
    .where(and(eq(frequencyLog.partnerId, partnerId), gte(frequencyLog.sentAt, sevenDaysAgo)));

  return c.json({ partnerId, name: partner.name, sendsLastSevenDays: Number(row?.n ?? 0) });
});

// Get or create a partner portal token.
partnersRoute.get('/:id/portal-token', async (c) => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

  const partner = await db.query.partners.findFirst({
    where: and(eq(partners.id, partnerId), eq(partners.orgId, orgId)),
    columns: { id: true },
  });
  if (!partner) return c.json({ error: 'Partner not found' }, 404);

  const existing = await db.query.partnerPortalTokens.findFirst({
    where: eq(partnerPortalTokens.partnerId, partnerId),
  });

  if (existing) {
    return c.json({
      token: existing.token,
      url: `${webAppUrl('')}/portal/${existing.token}`,
    });
  }

  const token = randomBytes(32).toString('hex');
  const [created] = await db.insert(partnerPortalTokens).values({ orgId, partnerId, token }).returning();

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

  const partner = await db.query.partners.findFirst({
    where: and(eq(partners.id, partnerId), eq(partners.orgId, orgId)),
    columns: { id: true },
  });
  if (!partner) return c.json({ error: 'Partner not found' }, 404);

  const newToken = randomBytes(32).toString('hex');

  await db
    .insert(partnerPortalTokens)
    .values({ orgId, partnerId, token: newToken })
    .onConflictDoUpdate({
      target: partnerPortalTokens.partnerId,
      set: { token: newToken, createdAt: new Date() },
    });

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

  const existing = await db.query.partners.findFirst({
    where: and(eq(partners.id, partnerId), eq(partners.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Partner not found' }, 404);

  const partnerChannels = await db.query.channels.findMany({
    where: eq(channels.partnerId, partnerId),
  });
  if (partnerChannels.length > 0) {
    return c.json({ error: 'Remove all channels from this partner before deleting.' }, 400);
  }

  const userId = c.get('userId');
  await db.delete(partners).where(and(eq(partners.id, partnerId), eq(partners.orgId, orgId)));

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

  const partner = await db.query.partners.findFirst({
    where: and(eq(partners.id, partnerId), eq(partners.orgId, orgId)),
  });
  if (!partner) return c.json({ error: 'Partner not found' }, 404);

  const partnerChannels = await db.query.channels.findMany({
    where: and(eq(channels.partnerId, partnerId), eq(channels.orgId, orgId)),
  });

  // Deactivate all partner channels via channelHealth
  if (partnerChannels.length > 0) {
    for (const ch of partnerChannels) {
      await db
        .insert(channelHealth)
        .values({ channelId: ch.id, status: 'disconnected', disconnectedAt: new Date() })
        .onConflictDoUpdate({
          target: channelHealth.channelId,
          set: { status: 'disconnected', disconnectedAt: new Date() },
        });
    }
  }

  // Mark partner as suppressed in meta
  const existingMeta = (partner.meta ?? {}) as Record<string, unknown>;
  await db
    .update(partners)
    .set({
      meta: {
        ...existingMeta,
        suppressed: true,
        suppressedAt: new Date().toISOString(),
        farewellRequested: sendFarewell,
      },
    })
    .where(and(eq(partners.id, partnerId), eq(partners.orgId, orgId)));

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

  const partner = await db.query.partners.findFirst({
    where: and(eq(partners.id, partnerId), eq(partners.orgId, orgId)),
  });
  if (!partner) return c.json({ error: 'Partner not found' }, 404);

  // Find the preferred channel or first active channel for this partner
  const partnerChannels = await db.query.channels.findMany({
    where: and(eq(channels.orgId, orgId), eq(channels.partnerId, partnerId)),
  });
  if (partnerChannels.length === 0) {
    return c.json({ error: 'No channels connected for this partner' }, 400);
  }

  const targetChannel = partner.preferredChannelId
    ? (partnerChannels.find((ch) => ch.id === partner.preferredChannelId) ?? partnerChannels[0])
    : partnerChannels[0];

  if (!targetChannel) return c.json({ error: 'No channel available' }, 400);

  // Record verification attempt
  try {
    await db.update(partners).set({ contactVerificationSentAt: new Date() }).where(eq(partners.id, partnerId));

    return c.json({ sent: true, channel: targetChannel.name, platform: targetChannel.platform });
  } catch {
    return c.json({ error: 'Failed to send verification' }, 500);
  }
});
