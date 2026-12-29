import {
  bareAddress,
  MessageTooLargeError,
  UnreadableMessageError,
  type EmailProvider,
  type InboundMessage,
  type InboundNotice,
} from './email-providers/provider.js';
import { isAutomatic, plainTextOf, splitReply } from './inbound-email/reply-text.js';
import { tokensIn } from './inbound-email/reply-address.js';
import { keepAttachments } from './inbound-email/attachments.js';
import { chargeForReply } from './inbound-email/credits.js';
import { storeAndSort } from './monitoring.js';
import { getChannel, isChannelDisconnected } from '../repositories/channels.js';
import { findMonitoredMessageByExternalId } from '../repositories/monitored-messages.js';
import { findThreadByTokenAcrossOrgs } from '../repositories/email-threads.js';
import {
  claimInboundEmail,
  finishInboundEmail,
  findInboundEmail,
  recordInboundRejection,
} from '../repositories/inbound-emails.js';
import type { Db } from '../db/index.js';

export type InboundOutcome = 'stored' | 'duplicate' | 'rejected';

const MAX_REPLY_ADDRESSES = 5;

type Thread = NonNullable<Awaited<ReturnType<typeof findThreadByTokenAcrossOrgs>>>;

/** The one thread the recipients name, or null when none does or more than one does. */
async function soleThread(db: Db, recipients: string[]): Promise<Thread | null> {
  const found = new Map<string, Thread>();
  for (const { token, domain } of tokensIn(recipients).slice(0, MAX_REPLY_ADDRESSES)) {
    const thread = await findThreadByTokenAcrossOrgs(db, token);
    if (thread && thread.replyDomain.toLowerCase() === domain) found.set(thread.id, thread);
  }
  return found.size === 1 ? [...found.values()][0]! : null;
}

/**
 * Takes in one received message: finds the conversation its reply address names, and stores the reply there. Only an
 * address that names exactly one thread is attributed; anything else is kept as a rejection with no body, including a message
 * too large to read or one that can never be read. Any other failure to fetch the message is thrown, so the provider's webhook
 * retry delivers it again.
 */
export async function takeInInboundEmail(
  db: Db,
  provider: EmailProvider,
  notice: InboundNotice,
): Promise<InboundOutcome> {
  const inbound = provider.inbound;
  if (!inbound) throw new Error(`${provider.name} does not receive email`);
  const reject = async (reason: string): Promise<InboundOutcome> => {
    await recordInboundRejection(db, { provider: provider.name, providerMessageId: notice.providerMessageId, reason });
    return 'rejected';
  };

  const thread = await soleThread(db, notice.to.map(bareAddress));
  if (!thread) return reject('unknown_address');

  const already = await findInboundEmail(db, thread.orgId, provider.name, notice.providerMessageId);
  if (already?.status === 'received') return 'duplicate';

  const read = await readOrReason(inbound, notice);
  if ('reason' in read) return reject(read.reason);
  const message = read.message;

  return (await storeReply(db, { provider: provider.name, inbound, notice, message, thread })) ? 'stored' : 'duplicate';
}

/** The message, or the reason to keep it as a rejection. Any failure to fetch it other than a permanent one is thrown. */
async function readOrReason(
  inbound: NonNullable<EmailProvider['inbound']>,
  notice: InboundNotice,
): Promise<{ message: InboundMessage } | { reason: string }> {
  if (notice.rejectAs) return { reason: notice.rejectAs };
  try {
    const message = await inbound.fetch(notice.providerMessageId);
    return message.authentication?.dmarc === 'fail' && !notice.senderUnverified ? { reason: 'spam' } : { message };
  } catch (err) {
    if (err instanceof MessageTooLargeError) return { reason: 'too_large' };
    if (err instanceof UnreadableMessageError) return { reason: 'unreadable' };
    throw err;
  }
}

/** Writes the reply and its conversation. False when the same message was already taken in. */
async function storeReply(
  db: Db,
  given: {
    provider: string;
    inbound: NonNullable<EmailProvider['inbound']>;
    notice: InboundNotice;
    message: InboundMessage;
    thread: Thread;
  },
): Promise<boolean> {
  const { provider, inbound, notice, message, thread } = given;
  const from = bareAddress(message.from);
  const { visible, quoted } = splitReply(plainTextOf(message));
  const automatic = isAutomatic(message.headers);
  const claimed = await claimInboundEmail(db, thread.orgId, {
    spaceId: thread.spaceId,
    threadId: thread.id,
    provider,
    providerMessageId: notice.providerMessageId,
    messageId: message.messageId,
    fromAddress: from,
    fromMatchesRecipient: from === thread.recipientAddress,
    automatic,
    senderUnverified: notice.senderUnverified === true,
    subject: message.subject,
    bodyText: visible,
    quotedText: quoted,
    receivedAt: new Date(notice.receivedAt),
  });
  if (!claimed) return false;

  await keepAttachments(
    db,
    inbound,
    { orgId: thread.orgId, inboundEmailId: claimed.row.id, providerMessageId: notice.providerMessageId },
    message.attachments,
  );
  const conversationId = await conversationFor(db, thread, {
    externalMsgId: notice.providerMessageId,
    senderId: from,
    senderName: from,
    body: visible,
    automatic,
  });
  await chargeForReply(db, thread, { inboundEmailId: claimed.row.id, conversationId, automatic }).catch(
    (err: unknown) => {
      console.error('[inbound-email] credits not charged:', err instanceof Error ? err.message : err);
    },
  );
  await finishInboundEmail(db, thread.orgId, claimed.row.id, conversationId);
  return true;
}

/**
 * The conversation a reply is shown in, only for a channel that is set to see partner replies and is connected: a reply on
 * any other channel is kept as an inbound email and costs nothing. A retry after a half-finished attempt finds the
 * conversation the first attempt made.
 */
async function conversationFor(
  db: Db,
  thread: Thread,
  message: Parameters<typeof storeAndSort>[2],
): Promise<string | null> {
  const channel = thread.channelId ? await getChannel(db, thread.orgId, thread.channelId) : null;
  if (!channel || !channel.monitor || (await isChannelDisconnected(db, channel.id))) return null;
  const stored = await storeAndSort(db, channel, message);
  if (stored.id) return stored.id;
  if (stored.skipped !== 'duplicate' || !message.externalMsgId) return null;
  return (await findMonitoredMessageByExternalId(db, thread.orgId, channel.id, message.externalMsgId))?.id ?? null;
}
