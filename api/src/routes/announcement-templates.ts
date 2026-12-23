import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import {
  createAnnouncementTemplate,
  deleteAnnouncementTemplate,
  getAnnouncementTemplate,
  getVisibleAnnouncementTemplate,
  updateAnnouncementTemplate,
} from '../repositories/announcement-templates.js';
import type { AnnouncementTemplateChanges } from '../repositories/announcement-templates.js';
import { BAD_CURSOR_MESSAGE, pageQuery } from '../lib/paging.js';
import { templatesPage } from '../services/small-lists.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const announcementTemplatesRoute = new Hono<HonoEnv>();

announcementTemplatesRoute.use(orgContext);

// ── GET /api/announcement-templates ─────────────────────────────────────────

announcementTemplatesRoute.get('/', zValidator('query', pageQuery), async (c) => {
  const page = await templatesPage(getDb(), c.get('orgId'), c.get('userId'), c.req.valid('query'));
  if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
  const { items, ...rest } = page;
  return c.json({ templates: items, ...rest });
});

// ── GET /api/announcement-templates/:id ─────────────────────────────────────

announcementTemplatesRoute.get('/:id', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  const template = await getVisibleAnnouncementTemplate(db, orgId, userId, id);
  if (!template) return c.json({ error: 'Not found' }, 404);
  return c.json({ template });
});

// ── POST /api/announcement-templates ────────────────────────────────────────

const createSchema = z.object({
  name: z.string().min(1).max(200),
  source: z.string().min(1),
  category: z.string().max(80).optional(),
  description: z.string().max(500).optional(),
  visibility: z.enum(['personal', 'org']).optional().default('org'),
});

announcementTemplatesRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const body = c.req.valid('json');
  const db = getDb();

  const template = await createAnnouncementTemplate(db, orgId, userId, {
    name: body.name,
    source: body.source,
    ...(body.category !== undefined && { category: body.category }),
    ...(body.description !== undefined && { description: body.description }),
    visibility: body.visibility,
  });
  return c.json({ template }, 201);
});

// ── PATCH /api/announcement-templates/:id ────────────────────────────────────

const patchSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  source: z.string().min(1).optional(),
  category: z.string().max(80).nullable().optional(),
  description: z.string().max(500).nullable().optional(),
  visibility: z.enum(['personal', 'org']).optional(),
});

announcementTemplatesRoute.patch('/:id', zValidator('json', patchSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const template = await getAnnouncementTemplate(db, orgId, id);
  if (!template) return c.json({ error: 'Not found' }, 404);
  // Only the creator can edit personal templates; org admins can edit org templates too
  if (template.createdBy !== userId && template.visibility === 'personal') {
    return c.json({ error: 'Not authorised' }, 403);
  }

  const updates: AnnouncementTemplateChanges = {};
  if (body.name !== undefined) updates.name = body.name;
  if (body.source !== undefined) updates.source = body.source;
  if (body.category !== undefined) updates.category = body.category;
  if (body.description !== undefined) updates.description = body.description;
  if (body.visibility !== undefined) updates.visibility = body.visibility;
  updates.updatedAt = new Date();

  const updated = await updateAnnouncementTemplate(db, orgId, id, updates);
  return c.json({ template: updated });
});

// ── DELETE /api/announcement-templates/:id ───────────────────────────────────

announcementTemplatesRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  const template = await getAnnouncementTemplate(db, orgId, id);
  if (!template) return c.json({ error: 'Not found' }, 404);
  // Only the creator can delete; org-visible templates also deleteable by their creator
  if (template.createdBy !== userId) {
    return c.json({ error: 'Not authorised' }, 403);
  }

  await deleteAnnouncementTemplate(db, orgId, id);
  return c.json({ ok: true });
});
