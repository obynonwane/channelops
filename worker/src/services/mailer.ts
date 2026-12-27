/**
 * Unified email sender (worker copy of api/src/services/mailer.ts). The provider that sends comes from
 * services/email-providers/registry.ts: EMAIL_PROVIDER forces one; otherwise production uses the provider that holds the
 * sending domain, or the staff setting `active_email_provider`; development uses SMTP (DEV_SMTP_*) or Mailpit on
 * localhost:1025, and tests use Mailtrap (stdout when it has no token). Each provider's own variables are documented in
 * .env.example.
 */

import { withBrandedLayout } from './email-layout.js';
import { getEmailProvider, providerNameFor } from './email-providers/registry.js';

export interface EmailAttachment {
  filename: string;
  content: string; // base64
  content_type?: string;
}

export interface EmailPayload {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  /** Send the text as a plain message with no branded layout, for a person-to-person message. */
  plain?: boolean;
  from?: string;
  fromName?: string;
  headers?: Record<string, string>;
  attachments?: EmailAttachment[];
}

export interface SendOptions {
  /** The provider that holds the sending domain. */
  provider?: string | null | undefined;
  /** A customer's own key; it belongs to the first provider, so a send with one goes there. */
  apiKey?: string | undefined;
}

const OWN_KEY_PROVIDER = 'resend';

async function activeProvider(): Promise<string> {
  if (process.env['NODE_ENV'] !== 'production' || process.env['EMAIL_PROVIDER']) return OWN_KEY_PROVIDER;
  const { getSystemSetting } = await import('../db/lib/system-settings.js');
  return (await getSystemSetting('active_email_provider')) || OWN_KEY_PROVIDER;
}

async function chooseProvider(options: SendOptions) {
  const active = options.apiKey ? OWN_KEY_PROVIDER : (options.provider ?? (await activeProvider()));
  return getEmailProvider(providerNameFor(process.env, active));
}

/** False only when the provider that would send platform mail needs a key that is not set. */
export function emailConfigured(): boolean {
  return getEmailProvider(providerNameFor(process.env)).configured?.() ?? true;
}

export async function sendEmail(unbranded: EmailPayload, options: SendOptions = {}): Promise<string> {
  const html = unbranded.plain ? undefined : withBrandedLayout(unbranded);
  const payload: EmailPayload = html ? { ...unbranded, html } : unbranded;
  const { messageId } = await (
    await chooseProvider(options)
  ).send(
    {
      to: payload.to,
      from: payload.from ?? process.env['EMAIL_FROM'] ?? 'noreply@channelops.io',
      ...(payload.fromName && { fromName: payload.fromName }),
      subject: payload.subject,
      ...(payload.html && { html: payload.html }),
      ...(payload.text && { text: payload.text }),
      ...(payload.headers && { headers: payload.headers }),
      ...(payload.attachments && {
        attachments: payload.attachments.map((a) => ({
          filename: a.filename,
          content: a.content,
          ...(a.content_type && { contentType: a.content_type }),
        })),
      }),
    },
    options.apiKey ? { apiKey: options.apiKey } : undefined,
  );
  return messageId;
}
