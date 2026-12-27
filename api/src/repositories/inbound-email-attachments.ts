import { and, eq } from 'drizzle-orm';
import { inboundEmailAttachments } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewInboundAttachment = Omit<typeof inboundEmailAttachments.$inferInsert, 'orgId' | 'inboundEmailId'>;

export async function recordInboundAttachment(
  db: Db,
  orgId: string,
  inboundEmailId: string,
  values: NewInboundAttachment,
) {
  await db.insert(inboundEmailAttachments).values({ ...values, orgId, inboundEmailId });
}

export async function readInboundAttachments(db: Db, orgId: string, inboundEmailId: string) {
  return db.query.inboundEmailAttachments.findMany({
    where: and(eq(inboundEmailAttachments.orgId, orgId), eq(inboundEmailAttachments.inboundEmailId, inboundEmailId)),
    limit: 50,
  });
}
