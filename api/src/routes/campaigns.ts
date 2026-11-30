import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { and, eq, asc, count } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { logActivity } from '../services/activity.js';
import type { HonoEnv } from '../hono-types.js';
import { campaigns, campaignAnnouncements, announcements } from '../db/schema.js';

export const campaignsRoute = new Hono<HonoEnv>();
campaignsRoute.use(orgContext);

const createSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  spaceId: z.string().uuid(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  status: z.enum(['draft', 'active', 'completed', 'archived']).optional(),
});

const addAnnouncementSchema = z.object({
  announcementId: z.string().uuid(),
  sendOrder: z.number().int().min(0).optional(),
});

// GET /api/campaigns?spaceId=
campaignsRoute.get('/', zValidator('query', z.object({ spaceId: z.string().uuid().optional() })), async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();

  const conditions = spaceId
    ? and(eq(campaigns.orgId, orgId), eq(campaigns.spaceId, spaceId))
    : eq(campaigns.orgId, orgId);

  const rows = await db
    .select({
      id: campaigns.id,
      name: campaigns.name,
      description: campaigns.description,
      status: campaigns.status,
      spaceId: campaigns.spaceId,
      createdAt: campaigns.createdAt,
      announcementCount: count(campaignAnnouncements.id),
    })
    .from(campaigns)
    .leftJoin(campaignAnnouncements, eq(campaignAnnouncements.campaignId, campaigns.id))
    .where(conditions)
    .groupBy(campaigns.id)
    .orderBy(asc(campaigns.createdAt));

  return c.json({ campaigns: rows });
});

// POST /api/campaigns
campaignsRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const { name, description, spaceId } = c.req.valid('json');
  const db = getDb();

  const [campaign] = await db
    .insert(campaigns)
    .values({
      orgId,
      spaceId,
      name,
      ...(description && { description }),
      createdBy: userId,
    })
    .returning();

  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'campaign.created',
    spaceId,
    targetType: 'campaign',
    targetId: campaign!.id,
    metadata: { name },
  });
  return c.json({ campaign }, 201);
});

// GET /api/campaigns/:id
campaignsRoute.get('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const campaign = await db.query.campaigns.findFirst({
    where: and(eq(campaigns.id, id), eq(campaigns.orgId, orgId)),
  });
  if (!campaign) return c.json({ error: 'Not found' }, 404);

  const items = await db
    .select({
      id: campaignAnnouncements.id,
      announcementId: campaignAnnouncements.announcementId,
      sendOrder: campaignAnnouncements.sendOrder,
      title: announcements.title,
      status: announcements.status,
      createdAt: announcements.createdAt,
    })
    .from(campaignAnnouncements)
    .innerJoin(announcements, eq(campaignAnnouncements.announcementId, announcements.id))
    .where(eq(campaignAnnouncements.campaignId, id))
    .orderBy(asc(campaignAnnouncements.sendOrder));

  return c.json({ campaign, announcements: items });
});

// PUT /api/campaigns/:id
campaignsRoute.put('/:id', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.campaigns.findFirst({
    where: and(eq(campaigns.id, id), eq(campaigns.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  const [updated] = await db
    .update(campaigns)
    .set({ ...body, updatedAt: new Date() })
    .where(and(eq(campaigns.id, id), eq(campaigns.orgId, orgId)))
    .returning();

  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'campaign.updated',
    spaceId: existing.spaceId,
    targetType: 'campaign',
    targetId: id,
    metadata: { name: existing.name },
  });
  return c.json({ campaign: updated });
});

// DELETE /api/campaigns/:id
campaignsRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  const existing = await db.query.campaigns.findFirst({
    where: and(eq(campaigns.id, id), eq(campaigns.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Not found' }, 404);

  await db.delete(campaigns).where(and(eq(campaigns.id, id), eq(campaigns.orgId, orgId)));
  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'campaign.deleted',
    spaceId: existing.spaceId,
    targetType: 'campaign',
    targetId: id,
    metadata: { name: existing.name },
  });
  return c.json({ ok: true });
});

// POST /api/campaigns/:id/announcements
campaignsRoute.post('/:id/announcements', zValidator('json', addAnnouncementSchema), async (c) => {
  const orgId = c.get('orgId');
  const campaignId = c.req.param('id');
  const { announcementId, sendOrder } = c.req.valid('json');
  const db = getDb();

  const campaign = await db.query.campaigns.findFirst({
    where: and(eq(campaigns.id, campaignId), eq(campaigns.orgId, orgId)),
  });
  if (!campaign) return c.json({ error: 'Not found' }, 404);

  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)),
  });
  if (!ann) return c.json({ error: 'Announcement not found' }, 404);

  const [item] = await db
    .insert(campaignAnnouncements)
    .values({ campaignId, announcementId, sendOrder: sendOrder ?? 0 })
    .onConflictDoUpdate({
      target: [campaignAnnouncements.campaignId, campaignAnnouncements.announcementId],
      set: { sendOrder: sendOrder ?? 0 },
    })
    .returning();

  return c.json({ item }, 201);
});

// DELETE /api/campaigns/:id/announcements/:annId
campaignsRoute.delete('/:id/announcements/:annId', async (c) => {
  const orgId = c.get('orgId');
  const campaignId = c.req.param('id');
  const annId = c.req.param('annId');
  const db = getDb();

  const campaign = await db.query.campaigns.findFirst({
    where: and(eq(campaigns.id, campaignId), eq(campaigns.orgId, orgId)),
  });
  if (!campaign) return c.json({ error: 'Not found' }, 404);

  await db
    .delete(campaignAnnouncements)
    .where(and(eq(campaignAnnouncements.campaignId, campaignId), eq(campaignAnnouncements.announcementId, annId)));
  return c.json({ ok: true });
});
