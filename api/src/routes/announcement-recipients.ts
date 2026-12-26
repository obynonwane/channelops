import { Hono } from 'hono';
import { getDb } from '../database.js';
import { announcementFor } from '../lib/announcement-access.js';
import { describeRecipients } from '../services/announcement-recipients.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const announcementRecipientsRoute = new Hono<HonoEnv>();
announcementRecipientsRoute.use(orgContext);

// Who this announcement goes to now: the live channels its "Send to" choice resolves to.
announcementRecipientsRoute.get('/:id/recipients', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const seen = await announcementFor(c, c.req.param('id'), false);
  if ('response' in seen) return seen.response;
  return c.json(await describeRecipients(db, orgId, seen.announcement));
});
