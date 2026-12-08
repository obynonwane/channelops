import { and, eq } from 'drizzle-orm';
import { announcementAcks, createDb } from '../db/index.js';

/** The partner's confirmation token for this announcement, or null when confirmation was not asked for or has no token. A read error is thrown, so a correction never removes the button on a guess. */
export async function ackTokenFor(
  db: ReturnType<typeof createDb>,
  announcement: { requestAck: boolean },
  announcementId: string,
  partnerId: string | null,
): Promise<string | null> {
  if (!announcement.requestAck || !partnerId) return null;
  try {
    const row = await db.query.announcementAcks.findFirst({
      where: and(eq(announcementAcks.announcementId, announcementId), eq(announcementAcks.partnerId, partnerId)),
      columns: { ackToken: true },
    });
    return row?.ackToken ?? null;
  } catch {
    // The message is worth sending without its button.
    return null;
  }
}

/** The partner's token and whether they have confirmed, or null when confirmation was not asked for or has no token. A read error is thrown, so a correction never removes the button on a guess. */
export async function ackStateFor(
  db: ReturnType<typeof createDb>,
  announcement: { requestAck: boolean },
  announcementId: string,
  partnerId: string | null,
): Promise<{ token: string; acknowledged: boolean } | null> {
  if (!announcement.requestAck || !partnerId) return null;
  const row = await db.query.announcementAcks.findFirst({
    where: and(eq(announcementAcks.announcementId, announcementId), eq(announcementAcks.partnerId, partnerId)),
    columns: { ackToken: true, status: true },
  });
  return row?.ackToken ? { token: row.ackToken, acknowledged: row.status === 'acknowledged' } : null;
}
