import { Hono } from 'hono';
import { getDb } from '../database.js';
import { announcementFor } from '../lib/announcement-access.js';
import { describeFields } from '../services/announcement-fields.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const announcementFieldsRoute = new Hono<HonoEnv>();
announcementFieldsRoute.use(orgContext);

// The fields this announcement's message uses, where each gets its value, and who would have no value.
announcementFieldsRoute.get('/:id/fields', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const seen = await announcementFor(c, c.req.param('id'), false);
  if ('response' in seen) return seen.response;
  return c.json(await describeFields(db, orgId, seen.announcement));
});
