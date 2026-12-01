import { eq } from 'drizzle-orm';
import { announcementAcks } from '../db/index.js';
import type { Db } from '../db/index.js';

/** Cross-organisation: the confirmation link carries only its token, and the token is the credential. */
export async function getAckByTokenAcrossOrgs(db: Db, token: string) {
  return db.query.announcementAcks.findFirst({ where: eq(announcementAcks.ackToken, token) });
}

export async function markAckAcknowledgedByToken(db: Db, token: string) {
  await db
    .update(announcementAcks)
    .set({ status: 'acknowledged', acknowledgedAt: new Date(), platform: 'email' })
    .where(eq(announcementAcks.ackToken, token));
}

export async function markAckExtendedByToken(db: Db, token: string, note: string | null) {
  await db
    .update(announcementAcks)
    .set({ status: 'extended', extensionNote: note })
    .where(eq(announcementAcks.ackToken, token));
}
