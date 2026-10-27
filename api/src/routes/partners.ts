import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { partners, channels } from '../db/schema.js';
import type { HonoEnv } from '../hono-types.js';

export const partnersRoute = new Hono<HonoEnv>();

partnersRoute.use(orgContext);

const createSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  contactName: z.string().max(200).optional(),
  contactEmail: z.string().email().optional(),
  website: z.string().url().optional(),
  tags: z.array(z.string()).optional(),
});

const updateSchema = createSchema.partial();

// List partners for the org with channel count.
partnersRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const rows = await db
    .select({
      id: partners.id,
      name: partners.name,
      meta: partners.meta,
      createdAt: partners.createdAt,
      channelCount: sql<number>`count(${channels.id})::int`,
    })
    .from(partners)
    .leftJoin(channels, eq(channels.partnerId, partners.id))
    .where(eq(partners.orgId, orgId))
    .groupBy(partners.id)
    .orderBy(partners.name);

  const result = rows.map(r => {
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
      createdAt: r.createdAt,
    };
  });

  return c.json({ partners: result });
});

// Get a single partner with its channels.
partnersRoute.get('/:id', async c => {
  const orgId = c.get('orgId');
  const partnerId = c.req.param('id');
  const db = getDb();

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
      channels: partnerChannels.map(ch => ({
        id: ch.id,
        name: ch.name,
        platform: ch.platform,
        env: ch.env,
      })),
    },
  });
});

// Create a partner.
partnersRoute.post('/', zValidator('json', createSchema), async c => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const [created] = await db
    .insert(partners)
    .values({
      orgId,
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

  return c.json({ partner: created }, 201);
});

// Update a partner.
partnersRoute.patch('/:id', zValidator('json', updateSchema), async c => {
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

  const [updated] = await db
    .update(partners)
    .set({
      ...(body.name && { name: body.name }),
      meta: newMeta,
    })
    .where(and(eq(partners.id, partnerId), eq(partners.orgId, orgId)))
    .returning();

  return c.json({ partner: updated });
});

// Delete a partner (only if they have no channels).
partnersRoute.delete('/:id', async c => {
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
    return c.json(
      { error: 'Remove all channels from this partner before deleting.' },
      400
    );
  }

  await db.delete(partners).where(
    and(eq(partners.id, partnerId), eq(partners.orgId, orgId))
  );

  return c.json({ ok: true });
});
