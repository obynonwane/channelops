import type { Db } from '../db/index.js';
import { countAckConfirmations, listAckConfirmations, listAnnouncementAcks } from '../repositories/ack.js';

const NAMES_SHOWN = 10;

type Ack = Awaited<ReturnType<typeof listAnnouncementAcks>>[number];
export type AckWithPeople = Ack & { confirmedCount: number; confirmedBy: Array<{ name: string; at: Date }> };

/** An announcement's confirmations, each with how many people confirmed and the newest few by name. */
export async function listAcksWithPeople(db: Db, orgId: string, announcementId: string): Promise<AckWithPeople[]> {
  const [acks, counts, people] = await Promise.all([
    listAnnouncementAcks(db, orgId, announcementId),
    countAckConfirmations(db, orgId, announcementId),
    listAckConfirmations(db, orgId, announcementId),
  ]);
  const total = new Map(counts.map((c) => [c.ackId, c.total]));
  return acks.map((ack) => ({
    ...ack,
    confirmedCount: total.get(ack.id) ?? 0,
    confirmedBy: people
      .filter((p) => p.ackId === ack.id)
      .slice(0, NAMES_SHOWN)
      .map(({ name, at }) => ({ name, at })),
  }));
}
