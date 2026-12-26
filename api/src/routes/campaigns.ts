import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { callerOf, canOperateSpace, canSeeSpace, resolveSpaceScope } from '../lib/space-access.js';
import { logActivity } from '../services/activity.js';
import { announcementsWithoutCampaignPage, campaignsPage } from '../services/small-lists.js';
import { CAMPAIGN_OTHER_SPACE } from '../services/campaign-links.js';
import type { Context } from 'hono';
import type { HonoEnv } from '../hono-types.js';
import { announcementFor } from '../lib/announcement-access.js';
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

const NOT_OPERATOR = { error: 'You need to be an operator in this space to do this.' };

/**
 * The campaign, once the caller may see its Space (otherwise "not found") and, for a change, may operate it (otherwise
 * "forbidden"). Returns the response to send when they may not.
 */
async function campaignFor(c: Context<HonoEnv>, id: string, change: boolean) {
  const db = getDb();
  const caller = callerOf(c);
  const campaign = await getCampaign(db, caller.orgId, id);
  if (!campaign || !(await canSeeSpace(db, caller, campaign.spaceId))) {
    return { response: c.json({ error: 'Not found' }, 404) };
  }
  if (change && !(await canOperateSpace(db, caller.userId, caller.orgRole, campaign.spaceId))) {
    return { response: c.json(NOT_OPERATOR, 403) };
  }
  return { campaign };
}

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
  const db = getDb();
  const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
  if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
  const page = await campaignsPage(db, c.get('orgId'), scope, paging);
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
  const caller = callerOf(c);
  if (!(await canSeeSpace(db, caller, spaceId))) return c.json({ error: 'Space not found' }, 404);
  if (!(await canOperateSpace(db, userId, caller.orgRole, spaceId))) return c.json(NOT_OPERATOR, 403);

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

  const found = await campaignFor(c, id, false);
  if ('response' in found) return found.response;
  const campaign = found.campaign;

  const [items, totals] = await Promise.all([listCampaignAnnouncements(db, orgId, id), campaignTotals(db, orgId, id)]);
  return c.json({ campaign, announcements: items, totals });
});

// GET /api/campaigns/:id/available-announcements — drafts and sent announcements in the campaign's Space that are in no campaign.
campaignsRoute.get('/:id/available-announcements', zValidator('query', pageQuery), async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const found = await campaignFor(c, c.req.param('id'), false);
  if ('response' in found) return found.response;
  const campaign = found.campaign;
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

  const found = await campaignFor(c, id, true);
  if ('response' in found) return found.response;
  const existing = found.campaign;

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

  const found = await campaignFor(c, id, true);
  if ('response' in found) return found.response;
  const existing = found.campaign;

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

  const found = await campaignFor(c, campaignId, true);
  if ('response' in found) return found.response;
  const campaign = found.campaign;

  const seen = await announcementFor(c, announcementId, false);
  if ('response' in seen) return seen.response;
  const ann = seen.announcement;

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

  const found = await campaignFor(c, campaignId, true);
  if ('response' in found) return found.response;

  await removeCampaignAnnouncement(db, campaignId, annId);
  return c.json({ ok: true });
});
