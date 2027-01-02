/** What a sender reports: the platform's message id, and a plain-language note when the message arrived but part of it did not. */
export interface SendResult {
  messageId: string;
  /** Every message of a send that went out in several, in order. */
  messageIds?: string[];
  note?: string;
}

/** Only the file name: a link can carry a signature, and an operator needs the name, not the address. */
export function fileNameOf(url: string): string {
  try {
    const name = new URL(url).pathname.split('/').pop();
    return name ? decodeURIComponent(name) : 'attachment';
  } catch {
    return 'attachment';
  }
}

export function attachmentNote(failedNames: string[], total: number): string | undefined {
  if (failedNames.length === 0) return undefined;
  const noun = total === 1 ? 'attachment' : 'attachments';
  return `Sent, but ${failedNames.length} of ${total} ${noun} did not arrive: ${failedNames.join(', ')}.`;
}

/** A retried send that succeeds must not keep the failure message of the attempt before it. */
export function sentUpdate(messageId: string, note?: string, messageIds?: string[]) {
  return { status: 'sent', sentAt: new Date(), messageId, messageIds: messageIds ?? null, error: note ?? null };
}

/** A WhatsApp notice went out and the full text waits for the partner's reply. */
export function waitingUpdate(messageId: string) {
  return { status: 'waiting', sentAt: new Date(), messageId, messageIds: null, error: null };
}
