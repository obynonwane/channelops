import type { Db } from '../db/index.js';
import { countAckConfirmations, listAckConfirmations, listAnnouncementAcks } from '../repositories/ack.js';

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
  const names = new Map<string, Array<{ name: string; at: Date }>>();
  for (const { ackId, name, at } of people) names.set(ackId, [...(names.get(ackId) ?? []), { name, at }]);
  return acks.map((ack) => ({
    ...ack,
    confirmedCount: total.get(ack.id) ?? 0,
    confirmedBy: names.get(ack.id) ?? [],
  }));
}
