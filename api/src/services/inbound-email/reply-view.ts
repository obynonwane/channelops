import { getObjectBytes } from '../../lib/object-storage.js';
import { findEmailReplyOf } from '../../repositories/inbound-emails.js';
import type { Db } from '../../db/index.js';

type Scan = 'clean' | 'infected' | 'skipped' | 'pending';

export type EmailReplyView = {
  subject: string;
  earlierMessages: string;
  automatic: boolean;
  fromOtherAddress: boolean;
  senderUnverified: boolean;
  attachments: {
    id: string;
    filename: string;
    size: number;
    contentType: string;
    state: 'ready' | 'virus' | 'not_kept';
  }[];
};

const stateOf = (scan: Scan, kept: boolean): 'ready' | 'virus' | 'not_kept' =>
  scan === 'infected' ? 'virus' : scan === 'clean' && kept ? 'ready' : 'not_kept';

/** What the reply view adds for a conversation that is a received email: the earlier messages and the files. No stored key leaves here. */
export async function emailReplyOf(db: Db, orgId: string, conversationId: string): Promise<EmailReplyView | null> {
  const found = await findEmailReplyOf(db, orgId, conversationId);
  if (!found) return null;
  return {
    subject: found.email.subject,
    earlierMessages: found.email.quotedText,
    automatic: found.email.automatic,
    fromOtherAddress: !found.email.fromMatchesRecipient,
    senderUnverified: found.email.senderUnverified,
    attachments: found.attachments.map((a) => ({
      id: a.id,
      filename: a.filename,
      size: a.size,
      contentType: a.contentType,
      state: stateOf(a.scan as Scan, Boolean(a.r2Key)),
    })),
  };
}

const downloadName = (name: string): string => name.replace(/[^a-zA-Z0-9.\-_ ]/g, '_').slice(0, 200) || 'attachment';

/** The bytes of a clean, kept file of this conversation's email, or null for any other file (infected, not kept, another conversation's). */
export async function downloadReplyAttachment(
  db: Db,
  orgId: string,
  conversationId: string,
  attachmentId: string,
): Promise<{ bytes: Buffer; filename: string } | null> {
  const found = await findEmailReplyOf(db, orgId, conversationId);
  const file = found?.attachments.find((a) => a.id === attachmentId);
  if (!file || file.scan !== 'clean' || !file.r2Key) return null;
  return { bytes: await getObjectBytes(file.r2Key), filename: downloadName(file.filename) };
}
