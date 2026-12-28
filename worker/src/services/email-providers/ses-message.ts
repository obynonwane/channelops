import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import type { OutgoingEmail } from './provider.js';

/** One raw message with our headers and attachments intact; SES sends what it is given. */
export function buildRawMessage(message: OutgoingEmail): Promise<Buffer> {
  const composer = new MailComposer({
    from: message.fromName ? { name: message.fromName, address: message.from } : message.from,
    to: message.to,
    subject: message.subject,
    ...(message.text && { text: message.text }),
    ...(message.html && { html: message.html }),
    ...(message.replyTo && { replyTo: message.replyTo }),
    ...(message.headers && { headers: message.headers }),
    ...(message.attachments && {
      attachments: message.attachments.map((a) => ({
        filename: a.filename,
        content: a.content,
        encoding: 'base64',
        ...(a.contentType && { contentType: a.contentType }),
      })),
    }),
  });
  return new Promise((resolve, reject) => {
    composer.compile().build((err, raw) => (err ? reject(err) : resolve(raw)));
  });
}

const PAUSED = 'Sending is switched off for this organisation right now. Contact support to switch it back on.';
const START_UP =
  'The email service is still in its start-up stage and only sends to addresses that have been approved. Ask your administrator to finish its setup.';
const DOMAIN_NOT_READY = 'The sending domain is not set up yet. Add the DNS records shown for it and check again.';

/** A refused send in plain words; anything else keeps the service's own message. */
export function sendFailure(err: unknown): Error {
  const name = err instanceof Error ? err.name : '';
  const text = err instanceof Error ? err.message : String(err);
  if (name === 'SendingPausedException' || name === 'AccountSuspendedException') return new Error(PAUSED);
  if (name === 'MailFromDomainNotVerifiedException') return new Error(DOMAIN_NOT_READY);
  if (name === 'MessageRejected' && /not verified/i.test(text)) return new Error(START_UP);
  return err instanceof Error ? err : new Error(text);
}
