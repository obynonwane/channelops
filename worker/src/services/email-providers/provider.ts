/** What every email company adapter implements (ADR 0036). The worker only sends; domains and webhooks live in the api. */

export type OutgoingEmail = {
  to: string | string[];
  from: string;
  fromName?: string;
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: { filename: string; content: string; contentType?: string }[];
};

/** `{ attachments }` in the shape one provider wants, or nothing when the message has none, to spread into a request. */
export function attachmentsFor<T>(
  message: OutgoingEmail,
  shape: (a: NonNullable<OutgoingEmail['attachments']>[number]) => T,
): { attachments?: T[] } {
  return message.attachments && message.attachments.length > 0 ? { attachments: message.attachments.map(shape) } : {};
}

export interface EmailProvider {
  readonly name: string;
  /** False when the provider needs a key or setting that is not there. */
  configured?(): boolean;
  /** `tenant` names who the mail is sent for, so a provider that keeps reputation apart can do so; others ignore it. */
  send(message: OutgoingEmail, options?: { apiKey?: string; tenant?: string }): Promise<{ messageId: string }>;
}

/** The provider needs a key or secret that is not set. */
export class NotConfiguredError extends Error {}
