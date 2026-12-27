import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { createDb } from '../db/index.js';
import { emailThreads } from '../db/index.js';

type Db = ReturnType<typeof createDb>;

export const REPLY_LOCAL_PREFIX = 'r+';

/** The domain replies come to, or null while replies are switched off. */
export function replyDomain(): string | null {
  const domain = process.env['INBOUND_EMAIL_DOMAIN']?.trim().toLowerCase();
  return domain || null;
}

export function newReplyToken(): string {
  return randomBytes(16).toString('base64url');
}

/**
 * The address a partner's reply goes to, for one email to one recipient. The same announcement to the same recipient on
 * the same channel always gets the same address, so a retried send keeps the conversation. Null when replies are off or
 * the address could not be made: the email is sent without a reply address then.
 */
export async function replyAddressFor(
  db: Db,
  input: { orgId: string; spaceId: string | null; announcementId: string; channelId: string; recipient: string },
): Promise<string | null> {
  const domain = replyDomain();
  if (!domain) return null;
  const recipient = input.recipient.trim().toLowerCase();
  try {
    const existing = await db.query.emailThreads.findFirst({
      where: and(
        eq(emailThreads.orgId, input.orgId),
        eq(emailThreads.announcementId, input.announcementId),
        eq(emailThreads.channelId, input.channelId),
        eq(emailThreads.recipientAddress, recipient),
      ),
    });
    if (existing) return `${REPLY_LOCAL_PREFIX}${existing.token}@${existing.replyDomain}`;
    const token = newReplyToken();
    await db.insert(emailThreads).values({
      orgId: input.orgId,
      spaceId: input.spaceId,
      token,
      recipientAddress: recipient,
      replyDomain: domain,
      announcementId: input.announcementId,
      channelId: input.channelId,
    });
    return `${REPLY_LOCAL_PREFIX}${token}@${domain}`;
  } catch (err) {
    console.warn('[email] reply address not made:', err instanceof Error ? err.message : err);
    return null;
  }
}
