import {
  bareAddress,
  type EmailProvider,
  type InboundMessage,
  type InboundNotice,
} from './email-providers/provider.js';
import { isAutomatic, plainTextOf, splitReply } from './inbound-email/reply-text.js';
import { tokensIn } from './inbound-email/reply-address.js';
import { storeAndSort } from './monitoring.js';
import { getChannel } from '../repositories/channels.js';
import { findThreadByTokenAcrossOrgs } from '../repositories/email-threads.js';
import {
  claimInboundEmail,
  finishInboundEmail,
  findInboundEmail,
  recordInboundRejection,
} from '../repositories/inbound-emails.js';
import type { Db } from '../db/index.js';

export type InboundOutcome = 'stored' | 'duplicate' | 'rejected';

type Thread = NonNullable<Awaited<ReturnType<typeof findThreadByTokenAcrossOrgs>>>;

/** The one thread the recipients name, or null when none does or more than one does. */
async function soleThread(db: Db, recipients: string[]): Promise<Thread | null> {
  const found: Thread[] = [];
  for (const { token, domain } of tokensIn(recipients)) {
    const thread = await findThreadByTokenAcrossOrgs(db, token);
    if (thread && thread.replyDomain.toLowerCase() === domain) found.push(thread);
  }
  return found.length === 1 ? found[0]! : null;
}

/**
 * Takes in one received message: finds the conversation its reply address names, and stores the reply there. Only an
 * address that names exactly one thread is attributed; anything else is kept as a rejection with no body. A failure to fetch
 * the message is thrown, so the provider's webhook retry delivers it again.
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

  const message = await inbound.fetch(notice.providerMessageId);
  if (message.authentication?.dmarc === 'fail') return reject('spam');

  return (await storeReply(db, { provider: provider.name, notice, message, thread })) ? 'stored' : 'duplicate';
}

/** Writes the reply and its conversation. False when the same message was already taken in. */
async function storeReply(
  db: Db,
  given: { provider: string; notice: InboundNotice; message: InboundMessage; thread: Thread },
): Promise<boolean> {
  const { provider, notice, message, thread } = given;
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
    subject: message.subject,
    bodyText: visible,
    quotedText: quoted,
    receivedAt: new Date(notice.receivedAt),
  });
  if (!claimed) return false;

  const channel = thread.channelId ? await getChannel(db, thread.orgId, thread.channelId) : null;
  const conversation = channel
    ? await storeAndSort(db, channel, {
        externalMsgId: notice.providerMessageId,
        senderId: from,
        senderName: from,
        body: visible,
        automatic,
      })
    : null;
  await finishInboundEmail(db, thread.orgId, claimed.row.id, conversation?.id ?? null);
  return true;
}
