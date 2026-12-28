/**
 * Unified email sender (worker copy of api/src/services/mailer.ts). The provider that sends comes from
 * services/email-providers/registry.ts: EMAIL_PROVIDER forces one; otherwise production uses the provider that holds the
 * sending domain, or the staff setting `active_email_provider`; development uses SMTP (DEV_SMTP_*) or Mailpit on
 * localhost:1025, and tests use Mailtrap (stdout when it has no token). Each provider's own variables are documented in
 * .env.example.
 */

import { withBrandedLayout } from './email-layout.js';
import { getEmailProvider, productionProviderNames, providerNameFor } from './email-providers/registry.js';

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
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: EmailAttachment[];
}

export interface SendOptions {
  /** The provider that holds the sending domain. */
  provider?: string | null | undefined;
  /** A customer's own key; it belongs to the first provider, so a send with one goes there. */
  apiKey?: string | undefined;
  /** The organisation the mail is sent for; a provider that keeps reputation apart per organisation uses it. */
  tenant?: string | undefined;
}

const OWN_KEY_PROVIDER = 'resend';

async function activeProvider(): Promise<string> {
  if (process.env['NODE_ENV'] !== 'production' || process.env['EMAIL_PROVIDER']) return OWN_KEY_PROVIDER;
  const { getSystemSetting } = await import('../db/lib/system-settings.js');
  return (await getSystemSetting('active_email_provider')) || OWN_KEY_PROVIDER;
}

/** A customer's key opens only the first provider, so it counts when the sending domain is held there or there is no domain. */
const usesOwnKey = (options: SendOptions): boolean =>
  Boolean(options.apiKey) && (!options.provider || options.provider === OWN_KEY_PROVIDER);

async function chooseProvider(options: SendOptions) {
  const active = usesOwnKey(options) ? OWN_KEY_PROVIDER : (options.provider ?? (await activeProvider()));
  return getEmailProvider(providerNameFor(process.env, active));
}

/**
 * False only when nothing that would send platform mail has its key set. In production the provider is chosen by staff, so
 * mail counts as set up when any provider that can send there is.
 */
export function emailConfigured(): boolean {
  const providers =
    process.env['NODE_ENV'] === 'production' && !process.env['EMAIL_PROVIDER']
      ? productionProviderNames()
      : [providerNameFor(process.env)];
  return providers.some((name) => getEmailProvider(name).configured?.() ?? true);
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
      ...(payload.replyTo && { replyTo: payload.replyTo }),
      ...(payload.headers && { headers: payload.headers }),
      ...(payload.attachments && {
        attachments: payload.attachments.map((a) => ({
          filename: a.filename,
          content: a.content,
          ...(a.content_type && { contentType: a.content_type }),
        })),
      }),
    },
    {
      ...(usesOwnKey(options) && options.apiKey && { apiKey: options.apiKey }),
      ...(options.tenant && { tenant: options.tenant }),
    },
  );
  return messageId;
}
