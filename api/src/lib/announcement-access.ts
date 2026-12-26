import type { Context } from 'hono';
import { getDb } from '../database.js';
import { getAnnouncement } from '../repositories/announcements.js';
import type { HonoEnv } from '../hono-types.js';
import { callerOf, canOperateSpace, canSeeSpace } from './space-access.js';

/** An announcement of a Space the caller cannot see is not found; changing what belongs to it needs the Operator role of its Space. */
export async function announcementFor(c: Context<HonoEnv>, announcementId: string, change: boolean) {
  const db = getDb();
  const caller = callerOf(c);
  const announcement = await getAnnouncement(db, announcementId, caller.orgId);
  if (!announcement || !(await canSeeSpace(db, caller, announcement.spaceId))) {
    return { response: c.json({ error: 'Announcement not found' }, 404) };
  }
  if (change && !(await canOperateSpace(db, caller.userId, caller.orgRole, announcement.spaceId))) {
    return { response: c.json({ error: 'You need to be an operator in this space to do this.' }, 403) };
  }
  return { announcement };
}
