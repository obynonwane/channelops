import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { logActivity } from '../services/activity.js';
import { announcementsWithoutCampaignPage, campaignsPage } from '../services/small-lists.js';
import { CAMPAIGN_OTHER_SPACE } from '../services/campaign-links.js';
import type { HonoEnv } from '../hono-types.js';
import { getAnnouncement } from '../repositories/announcements.js';
import {
  campaignTotals,
  createCampaign,
  deleteCampaign,
  getCampaign,
  listCampaignAnnouncements,
  moveCampaignAnnouncement,
  removeCampaignAnnouncement,
  updateCampaign,
} from '../repositories/campaigns.js';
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
campaignsRoute.get('/', zValidator('query', pageQuery.extend({ spaceId: z.string().uuid().optional() })), async (c) => {
  const { spaceId, ...paging } = c.req.valid('query');
  const page = await campaignsPage(getDb(), c.get('orgId'), spaceId, paging);
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ campaigns: items, ...rest });
});

// POST /api/campaigns
campaignsRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const { name, description, spaceId } = c.req.valid('json');
  const db = getDb();

  const campaign = await createCampaign(db, {
    orgId,
    spaceId,
    name,
    ...(description && { description }),
    createdBy: userId,
  });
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

  const campaign = await getCampaign(db, orgId, id);
  if (!campaign) return c.json({ error: 'Not found' }, 404);

  const [items, totals] = await Promise.all([listCampaignAnnouncements(db, orgId, id), campaignTotals(db, orgId, id)]);
  return c.json({ campaign, announcements: items, totals });
});

// GET /api/campaigns/:id/available-announcements — drafts and sent announcements in the campaign's Space that are in no campaign.
campaignsRoute.get('/:id/available-announcements', zValidator('query', pageQuery), async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const campaign = await getCampaign(db, orgId, c.req.param('id'));
  if (!campaign) return c.json({ error: 'Not found' }, 404);
  const page = await announcementsWithoutCampaignPage(db, orgId, campaign.spaceId, c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ announcements: items, ...rest });
});

// PUT /api/campaigns/:id
campaignsRoute.put('/:id', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await getCampaign(db, orgId, id);
  if (!existing) return c.json({ error: 'Not found' }, 404);

  const updated = await updateCampaign(db, orgId, id, body);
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

  const existing = await getCampaign(db, orgId, id);
  if (!existing) return c.json({ error: 'Not found' }, 404);

  await deleteCampaign(db, orgId, id);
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

  const campaign = await getCampaign(db, orgId, campaignId);
  if (!campaign) return c.json({ error: 'Not found' }, 404);

  const ann = await getAnnouncement(db, announcementId, orgId);
  if (!ann) return c.json({ error: 'Announcement not found' }, 404);

  if (ann.spaceId !== campaign.spaceId) return c.json({ error: CAMPAIGN_OTHER_SPACE }, 400);

  const item = await moveCampaignAnnouncement(db, orgId, campaignId, announcementId, sendOrder);
  return c.json({ item }, 201);
});

// DELETE /api/campaigns/:id/announcements/:annId
campaignsRoute.delete('/:id/announcements/:annId', async (c) => {
  const orgId = c.get('orgId');
  const campaignId = c.req.param('id');
  const annId = c.req.param('annId');
  const db = getDb();

  const campaign = await getCampaign(db, orgId, campaignId);
  if (!campaign) return c.json({ error: 'Not found' }, 404);

  await removeCampaignAnnouncement(db, campaignId, annId);
  return c.json({ ok: true });
});
