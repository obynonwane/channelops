import { and, eq } from 'drizzle-orm';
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
  const alreadyHeld = await db.query.deliveryLog.findFirst({
    where: and(eq(deliveryLog.announcementId, hold.announcementId), eq(deliveryLog.status, 'held')),
    columns: { id: true },
  });
  await db
    .update(deliveryLog)
    .set({ status: 'held', error: hold.reason })
    .where(and(eq(deliveryLog.announcementId, hold.announcementId), eq(deliveryLog.channelId, hold.channelId)));
  if (alreadyHeld) return;
  await notifyOrgAdmins(
    hold.orgId,
    'A scheduled message is on hold: not enough credits',
    `A scheduled message is on hold\n\n${hold.reason}\n\nIt will go out as soon as the credits are added. If that does not happen within ${HELD_FOR_DAYS} days it will not be sent.`,
    undefined,
    { mandatory: true, alsoUserIds: hold.payerUserId ? [hold.payerUserId] : [] },
  ).catch((err) => console.error('[held-sends] could not send the notice:', err));
}
