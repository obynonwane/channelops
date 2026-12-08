/** What a sender reports: the platform's message id, and a plain-language note when the message arrived but part of it did not. */
export interface SendResult {
  messageId: string;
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
  return `Sent, but ${failedNames.length} of ${total} attachments did not arrive: ${failedNames.join(', ')}.`;
}

/** The delivery row for a send that went out. A note rides on it; no note clears an earlier failure message. */
export function sentUpdate(messageId: string, note?: string) {
  return { status: 'sent', sentAt: new Date(), messageId, error: note ?? null };
}
