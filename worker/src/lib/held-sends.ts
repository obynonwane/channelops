import { and, eq, sql } from 'drizzle-orm';
import { createDb, deliveryLog } from '../db/index.js';
import { notifyOrgAdmins } from './notify-org.js';

type Db = ReturnType<typeof createDb>;

export const HELD_FOR_DAYS = 7;

export type Hold = {
  orgId: string;
  announcementId: string;
  channelId: string;
  payerUserId: string | null;
  reason: string;
};

/**
 * A scheduled send whose payer is short of credits is held, not failed: it runs when credits arrive (processHeldSends).
 * The payer and every Org Owner and Org Admin are told once per announcement, whatever their notification settings.
 */
export async function holdForCredits(db: Db, hold: Hold): Promise<void> {
  // The lock makes two channels of one announcement that run at the same moment tell the people once, not twice.
  const first = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${hold.announcementId}))`);
    const alreadyHeld = await tx.query.deliveryLog.findFirst({
      where: and(eq(deliveryLog.announcementId, hold.announcementId), eq(deliveryLog.status, 'held')),
      columns: { id: true },
    });
    await tx
      .update(deliveryLog)
      .set({ status: 'held', error: hold.reason })
      .where(and(eq(deliveryLog.announcementId, hold.announcementId), eq(deliveryLog.channelId, hold.channelId)));
    return !alreadyHeld;
  });
  if (!first) return;
  await tellPayerAndAdmins(hold, {
    subject: 'A scheduled message is on hold: not enough credits',
    body: `A scheduled message is on hold\n\n${hold.reason}\n\nIt will go out as soon as the credits are added. If that does not happen within ${HELD_FOR_DAYS} days it will not be sent.`,
  });
}

/** Mandatory: the payer and every Org Owner and Org Admin are told whatever their notification settings. */
export async function tellPayerAndAdmins(
  who: { orgId: string; payerUserId: string | null },
  mail: { subject: string; body: string },
): Promise<void> {
  await notifyOrgAdmins(who.orgId, mail.subject, mail.body, undefined, {
    mandatory: true,
    alsoUserIds: who.payerUserId ? [who.payerUserId] : [],
  }).catch((err) => console.error('[held-sends] could not send the notice:', err));
}
