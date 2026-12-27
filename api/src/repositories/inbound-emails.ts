import { and, eq } from 'drizzle-orm';
import { emailThreads, inboundEmailRejections, inboundEmails } from '../db/index.js';
import type { Db } from '../db/index.js';

export type NewInboundEmail = typeof inboundEmails.$inferInsert;

/** Stores the row that marks a message as taken in. A second delivery of the same message gets the first row back. */
export async function claimInboundEmail(db: Db, orgId: string, values: Omit<NewInboundEmail, 'orgId'>) {
  const [created] = await db
    .insert(inboundEmails)
    .values({ ...values, orgId, status: 'failed' })
    .onConflictDoNothing()
    .returning();
  if (created) return { row: created, existed: false };
  const row = await findInboundEmail(db, orgId, values.provider, values.providerMessageId);
  return row ? { row, existed: true } : null;
}

export async function finishInboundEmail(db: Db, orgId: string, id: string, monitoredMessageId: string | null) {
  await db
    .update(inboundEmails)
    .set({ status: 'received', monitoredMessageId })
    .where(and(eq(inboundEmails.orgId, orgId), eq(inboundEmails.id, id)));
}

export async function recordInboundRejection(
  db: Db,
  values: { provider: string; providerMessageId: string; reason: string },
) {
  await db.insert(inboundEmailRejections).values(values).onConflictDoNothing();
}

export async function findInboundEmail(db: Db, orgId: string, provider: string, providerMessageId: string) {
  return (
    (await db.query.inboundEmails.findFirst({
      where: and(
        eq(inboundEmails.orgId, orgId),
        eq(inboundEmails.provider, provider),
        eq(inboundEmails.providerMessageId, providerMessageId),
      ),
    })) ?? null
  );
}

/** What an answer to a conversation needs to land on the partner's email thread, when the conversation is an email reply. */
export async function findReplyContext(db: Db, orgId: string, monitoredMessageId: string) {
  const [row] = await db
    .select({
      messageId: inboundEmails.messageId,
      subject: inboundEmails.subject,
      token: emailThreads.token,
      replyDomain: emailThreads.replyDomain,
    })
    .from(inboundEmails)
    .innerJoin(emailThreads, and(eq(emailThreads.id, inboundEmails.threadId), eq(emailThreads.orgId, orgId)))
    .where(and(eq(inboundEmails.orgId, orgId), eq(inboundEmails.monitoredMessageId, monitoredMessageId)))
    .limit(1);
  return row ?? null;
}
