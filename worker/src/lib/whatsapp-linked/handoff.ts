import { and, eq, inArray } from 'drizzle-orm';
import { deliveryLog, whatsappLinkedSessions, type createDb } from '../../db/index.js';
import { walSendQueue } from '../../queues/index.js';
import { LINKED_HOLD_NOTE, type LinkedSendJob } from './job.js';
import { readLinkedSettings } from './settings.js';

type Db = ReturnType<typeof createDb>;

async function holdDelivery(db: Db, job: LinkedSendJob, reason: string): Promise<void> {
  await db
    .update(deliveryLog)
    .set({ status: 'held', error: `${LINKED_HOLD_NOTE}: ${reason}` })
    .where(
      and(
        eq(deliveryLog.announcementId, job.announcementId),
        eq(deliveryLog.channelId, job.channelId),
        inArray(deliveryLog.status, ['pending', 'held']),
      ),
    );
}

/**
 * A message for a linked number is not sent by the dispatcher: the whatsapp-linked process sends it one at a time, with
 * the limits. Here it is held when the method is off or the phone is not linked, and queued otherwise. The delivery row
 * stays pending (or held) until the process reports.
 */
export async function handOffLinkedSend(
  db: Db,
  input: { orgId: string; connectionId: string; job: LinkedSendJob },
): Promise<void> {
  const { orgId, connectionId, job } = input;
  const settings = await readLinkedSettings(db, orgId);
  if (!settings.enabled) return holdDelivery(db, job, 'Sending through a linked phone is switched off.');
  const [session] = await db
    .select({ status: whatsappLinkedSessions.status })
    .from(whatsappLinkedSessions)
    .where(eq(whatsappLinkedSessions.connectionId, connectionId));
  if (session?.status !== 'active') {
    return holdDelivery(db, job, 'The linked phone is not connected. Link it again to send.');
  }
  await walSendQueue.add('send', job, {
    jobId: `wal:${job.announcementId}:${job.channelId}:${job.env}`,
    removeOnComplete: true,
    removeOnFail: 1000,
  });
}

/** Puts a message back on the queue to try later, under its own job id so the queue does not drop it as a repeat. */
export async function requeueLinkedSend(job: LinkedSendJob, delayMs: number): Promise<void> {
  await walSendQueue.add('send', job, {
    jobId: `wal:${job.announcementId}:${job.channelId}:${job.env}:r${job.round ?? 0}`,
    delay: delayMs,
    removeOnComplete: true,
    removeOnFail: 1000,
  });
}
