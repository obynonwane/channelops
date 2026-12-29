import { and, asc, eq, gt, isNull, lt, ne, or } from 'drizzle-orm';
import { announcements, channels, createDb, deliveryLog } from '../db/index.js';
import { HELD_FOR_DAYS, tellPayerAndAdmins } from '../lib/held-sends.js';
import { EMAIL_LIMIT_NOTE } from '../lib/email-limit.js';
import { READ_ONLY_REASON } from '../lib/read-only.js';
import { processChannelDispatch } from './channel-dispatch.js';

type Db = ReturnType<typeof createDb>;

const BATCH = 200;

function heldRows(db: Db, where: ReturnType<typeof and>) {
  return db
    .select({
      id: deliveryLog.id,
      announcementId: deliveryLog.announcementId,
      channelId: deliveryLog.channelId,
      env: channels.env,
      orgId: announcements.orgId,
      payerUserId: announcements.payerUserId,
      createdBy: announcements.createdBy,
      title: announcements.title,
      error: deliveryLog.error,
    })
    .from(deliveryLog)
    .innerJoin(announcements, eq(announcements.id, deliveryLog.announcementId))
    .innerJoin(channels, eq(channels.id, deliveryLog.channelId))
    .where(and(eq(deliveryLog.status, 'held'), where))
    .orderBy(asc(deliveryLog.id))
    .limit(BATCH);
}

/**
 * Tries every held send again. A send still short of credits stays held; one held for more than a week is given up on,
 * and the payer and admins are told.
 */
export async function processHeldSends(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const cutoff = new Date(Date.now() - HELD_FOR_DAYS * 24 * 3600 * 1000);
  await giveUpOnOldOnes(db, cutoff);
  let after: string | null = null;
  for (;;) {
    const rows = await heldRows(
      db,
      and(
        or(gt(announcements.sendAt, cutoff), eq(deliveryLog.error, EMAIL_LIMIT_NOTE)),
        after ? gt(deliveryLog.id, after) : undefined,
      ),
    );
    for (const row of rows) {
      await processChannelDispatch({
        announcementId: row.announcementId,
        channelId: row.channelId,
        env: row.env,
      }).catch((err) => console.error('[held-sends] could not send a held message:', err));
    }
    if (rows.length < BATCH) return;
    after = rows[rows.length - 1]!.id;
  }
}

const heldForPayment = (error: string | null) => error === READ_ONLY_REASON;

const giveUpReason = (error: string | null) =>
  `Not sent: ${heldForPayment(error) ? 'a payment stayed overdue' : 'the payer stayed short of credits'} for ${HELD_FOR_DAYS} days.`;

async function giveUpOnOldOnes(db: Db, cutoff: Date): Promise<void> {
  const told = new Set<string>();
  for (;;) {
    const rows = await heldRows(
      db,
      and(lt(announcements.sendAt, cutoff), or(isNull(deliveryLog.error), ne(deliveryLog.error, EMAIL_LIMIT_NOTE))),
    );
    for (const row of rows) {
      await db
        .update(deliveryLog)
        .set({ status: 'failed', error: giveUpReason(row.error) })
        .where(and(eq(deliveryLog.announcementId, row.announcementId), eq(deliveryLog.channelId, row.channelId)));
      if (told.has(row.announcementId)) continue;
      told.add(row.announcementId);
      await tellPayerAndAdmins(
        { orgId: row.orgId, payerUserId: row.payerUserId ?? row.createdBy },
        {
          subject: `A scheduled message was not sent: ${heldForPayment(row.error) ? 'payment overdue' : 'not enough credits'}`,
          body: `A scheduled message was not sent\n\n"${row.title}" stayed on hold for ${HELD_FOR_DAYS} days because ${heldForPayment(row.error) ? 'a payment was overdue' : 'there were not enough credits'}, so it will not be sent.`,
        },
      );
    }
    if (rows.length < BATCH) return;
  }
}
