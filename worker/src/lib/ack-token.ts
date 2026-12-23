import { and, eq, isNull } from 'drizzle-orm';
import { announcementAcks, createDb } from '../db/index.js';

/** A partner's confirmation is found by partner; a channel with no partner has its own, found by channel. */
const rowFor = (announcementId: string, partnerId: string | null, channelId?: string) => {
  if (partnerId)
    return and(eq(announcementAcks.announcementId, announcementId), eq(announcementAcks.partnerId, partnerId));
  if (!channelId) return null;
  return and(
    eq(announcementAcks.announcementId, announcementId),
    eq(announcementAcks.channelId, channelId),
    isNull(announcementAcks.partnerId),
  );
};

/** The recipient's confirmation token for this announcement, or null when confirmation was not asked for or has no token. */
export async function ackTokenFor(
  db: ReturnType<typeof createDb>,
  announcement: { requestAck: boolean },
  announcementId: string,
  partnerId: string | null,
  channelId?: string,
): Promise<string | null> {
  if (!announcement.requestAck) return null;
  const where = rowFor(announcementId, partnerId, channelId);
  if (!where) return null;
  try {
    const row = await db.query.announcementAcks.findFirst({
      where,
      columns: { ackToken: true },
    });
    return row?.ackToken ?? null;
  } catch {
    // The message is worth sending without its button.
    return null;
  }
}

/** The recipient's token and whether they have confirmed, or null when confirmation was not asked for or has no token. A read error is thrown, so a correction never removes the button on a guess. */
export async function ackStateFor(
  db: ReturnType<typeof createDb>,
  announcement: { requestAck: boolean },
  announcementId: string,
  partnerId: string | null,
  channelId?: string,
): Promise<{ token: string; acknowledged: boolean } | null> {
  if (!announcement.requestAck) return null;
  const where = rowFor(announcementId, partnerId, channelId);
  if (!where) return null;
  const row = await db.query.announcementAcks.findFirst({
    where,
    columns: { ackToken: true, status: true },
  });
  return row?.ackToken ? { token: row.ackToken, acknowledged: row.status === 'acknowledged' } : null;
}
