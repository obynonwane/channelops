import { and, desc, sql } from 'drizzle-orm';
import { inboundEmailRejections } from '../../db/index.js';
import type { Db } from '../../db/index.js';
import type { PageCursor } from '../../lib/paging.js';

const receivedText = sql<string>`${inboundEmailRejections.receivedAt}::text`;

/** Refused received mail, newest first, across organisations. A refused message stores no body and no sender (ADR 0037). */
export async function listRejectionsPage(db: Db, page: { limit: number; after?: PageCursor | undefined }) {
  const after = page.after
    ? sql`(${inboundEmailRejections.receivedAt}, ${inboundEmailRejections.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  return db
    .select({
      id: inboundEmailRejections.id,
      provider: inboundEmailRejections.provider,
      providerMessageId: inboundEmailRejections.providerMessageId,
      reason: inboundEmailRejections.reason,
      receivedAt: inboundEmailRejections.receivedAt,
      sortKey: receivedText,
    })
    .from(inboundEmailRejections)
    .where(and(after))
    .orderBy(desc(inboundEmailRejections.receivedAt), desc(inboundEmailRejections.id))
    .limit(page.limit + 1);
}
