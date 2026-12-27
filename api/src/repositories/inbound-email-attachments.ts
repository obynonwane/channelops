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
  const inserted = await db
    .insert(inboundEmailAttachments)
    .values({ ...values, orgId, inboundEmailId })
    .onConflictDoNothing()
    .returning({ id: inboundEmailAttachments.id });
  return inserted.length > 0;
}

export async function readRecordedAttachmentIds(db: Db, orgId: string, inboundEmailId: string): Promise<Set<string>> {
  const rows = await readInboundAttachments(db, orgId, inboundEmailId);
  return new Set(rows.flatMap((r) => (r.providerAttachmentId ? [r.providerAttachmentId] : [])));
}

export async function readInboundAttachments(db: Db, orgId: string, inboundEmailId: string) {
  return db.query.inboundEmailAttachments.findMany({
    where: and(eq(inboundEmailAttachments.orgId, orgId), eq(inboundEmailAttachments.inboundEmailId, inboundEmailId)),
    limit: 50,
  });
}
