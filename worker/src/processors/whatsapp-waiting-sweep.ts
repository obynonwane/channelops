import { and, eq, inArray, lt } from 'drizzle-orm';
import { announcements, createDb, deliveryLog } from '../db/index.js';
import { completeIfDone } from './channel-dispatch.js';

export const WAITING_FOR_DAYS = 7;

const NO_REPLY = `No reply within ${WAITING_FOR_DAYS} days, so the full message was not sent.`;

/**
 * A partner who never answers the notice never opens the 24 hour window. After a week the delivery is failed with a
 * plain reason, and an announcement that was only waiting on them can finish.
 */
export async function expireWaitingWhatsApp(now: Date = new Date()): Promise<number> {
  const db = createDb(process.env['DATABASE_URL']!);
  const cutoff = new Date(now.getTime() - WAITING_FOR_DAYS * 24 * 3600 * 1000);
  const expired = await db
    .update(deliveryLog)
    .set({ status: 'failed', error: NO_REPLY })
    .where(and(eq(deliveryLog.status, 'waiting'), lt(deliveryLog.sentAt, cutoff)))
    .returning({ announcementId: deliveryLog.announcementId });
  const ids = [...new Set(expired.map((r) => r.announcementId))];
  if (ids.length === 0) return 0;
  const open = await db.query.announcements.findMany({
    where: and(inArray(announcements.id, ids), eq(announcements.status, 'sending')),
  });
  for (const announcement of open) {
    await completeIfDone(db, { announcementId: announcement.id, channelId: '', env: 'live' }, announcement);
  }
  return expired.length;
}
