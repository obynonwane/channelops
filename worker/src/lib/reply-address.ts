import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { createDb } from '../db/index.js';
import { emailThreads, orgEmailDomains } from '../db/index.js';

type Db = ReturnType<typeof createDb>;

export const REPLY_LOCAL_PREFIX = 'r+';

/** Our shared domain replies come to, or null while replies are switched off. */
export function replyDomain(): string | null {
  const domain = process.env['INBOUND_EMAIL_DOMAIN']?.trim().toLowerCase();
  return domain || null;
}

/**
 * The domain a reply to an email from `fromEmail` comes to: the customer's own verified reply subdomain when the sending
 * domain has one, else our shared domain (ADR 0037).
 */
export async function replyDomainFor(db: Db, orgId: string, fromEmail: string): Promise<string | null> {
  const shared = replyDomain();
  const sender = fromEmail.split('@')[1]?.trim().toLowerCase();
  if (!sender) return shared;
  const own = await db.query.orgEmailDomains.findFirst({
    where: and(eq(orgEmailDomains.orgId, orgId), eq(orgEmailDomains.domain, sender)),
  });
  return own?.receivingStatus === 'verified' && own.replySubdomain ? own.replySubdomain : shared;
}

export function newReplyToken(): string {
  return randomBytes(16).toString('base64url');
}

/**
 * The address a partner's reply goes to, for one email to one recipient. The same announcement to the same recipient on
 * the same channel gets the same address (a unique index settles two sends racing), so a retried send keeps the conversation.
 * Null when replies are off, the channel is not set to see partner replies, or the address could not be made: the email is
 * sent without a reply address then.
 */
export async function replyAddressFor(
  db: Db,
  input: {
    orgId: string;
    spaceId: string | null;
    announcementId: string;
    channelId: string;
    recipient: string;
    monitor: boolean;
    fromEmail: string;
  },
): Promise<string | null> {
  if (!input.monitor) return null;
  const recipient = input.recipient.trim().toLowerCase();
  try {
    const domain = await replyDomainFor(db, input.orgId, input.fromEmail);
    if (!domain) return null;
    const found = await findThread(db, input, recipient);
    if (found) return addressOf(found);
    await db
      .insert(emailThreads)
      .values({
        orgId: input.orgId,
        spaceId: input.spaceId,
        token: newReplyToken(),
        recipientAddress: recipient,
        replyDomain: domain,
        announcementId: input.announcementId,
        channelId: input.channelId,
      })
      .onConflictDoNothing();
    const made = await findThread(db, input, recipient);
    return made ? addressOf(made) : null;
  } catch (err) {
    console.warn('[email] reply address not made:', err instanceof Error ? err.message : err);
    return null;
  }
}

const addressOf = (thread: { token: string; replyDomain: string }): string =>
  `${REPLY_LOCAL_PREFIX}${thread.token}@${thread.replyDomain}`;

function findThread(db: Db, input: { orgId: string; announcementId: string; channelId: string }, recipient: string) {
  return db.query.emailThreads.findFirst({
    where: and(
      eq(emailThreads.orgId, input.orgId),
      eq(emailThreads.announcementId, input.announcementId),
      eq(emailThreads.channelId, input.channelId),
      eq(emailThreads.recipientAddress, recipient),
    ),
  });
}
