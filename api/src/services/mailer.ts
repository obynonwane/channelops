/**
 * Unified email sender. The provider that sends comes from services/email-providers/registry.ts: EMAIL_PROVIDER forces one;
 * otherwise production uses the active provider, development uses SMTP (DEV_SMTP_*) or Mailpit on localhost:1025, and tests
 * use Mailtrap (stdout when it has no token). Each provider's own variables are documented in .env.example.
 */

import { getAppName } from '../db/lib/system-settings.js';
import { withBrandedLayout } from './email-layout.js';
import { getDb } from '../database.js';
import { readActiveEmailProvider } from './active-email-provider.js';
import { getEmailProvider, productionProviderNames, providerNameFor } from './email-providers/registry.js';

export interface EmailPayload {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  /** Send the text as a plain message with no branded layout, for a person-to-person reply. */
  plain?: boolean;
  from?: string;
  fromName?: string;
  replyTo?: string;
  headers?: Record<string, string>;
}

export interface SendOptions {
  /** The provider that holds the sending domain. */
  provider?: string | undefined;
  /** The organisation the mail is sent for; a provider that keeps reputation apart per organisation uses it. */
  tenant?: string | undefined;
}

const stillOnTheFirstProvider = async (): Promise<string | undefined> =>
  readActiveEmailProvider(getDb()).catch(() => undefined);

/** In production with nothing forcing a provider: the provider that holds the domain, else the staff setting. */
async function sendingProvider(options: SendOptions) {
  const production = process.env['NODE_ENV'] === 'production' && !process.env['EMAIL_PROVIDER'];
  const chosen = production ? (options.provider ?? (await stillOnTheFirstProvider())) : undefined;
  return getEmailProvider(providerNameFor(process.env, chosen));
}

/**
 * False only when nothing that would send the mail has its key set. In production the provider is chosen by staff, so mail
 * counts as set up when any provider that can send there is.
 */
export function emailConfigured(): boolean {
  const providers =
    process.env['NODE_ENV'] === 'production' && !process.env['EMAIL_PROVIDER']
      ? productionProviderNames()
      : [providerNameFor(process.env)];
  return providers.some((name) => getEmailProvider(name).configured?.() ?? true);
}

export async function sendEmail(payload: EmailPayload, options: SendOptions = {}): Promise<string> {
  // Default fromName to the DB-driven platform name so renaming the platform
  // is reflected in the sender field without changing every call site.
  const named: EmailPayload = payload.fromName ? payload : { ...payload, fromName: await getAppName() };
  const html = named.plain ? undefined : withBrandedLayout(named);
  const resolved: EmailPayload = html ? { ...named, html } : named;
  const { messageId } = await (
    await sendingProvider(options)
  ).send(
    {
      to: resolved.to,
      from: resolved.from ?? process.env['EMAIL_FROM'] ?? 'noreply@channelops.io',
      ...(resolved.fromName && { fromName: resolved.fromName }),
      subject: resolved.subject,
      ...(resolved.html && { html: resolved.html }),
      ...(resolved.text && { text: resolved.text }),
      ...(resolved.replyTo && { replyTo: resolved.replyTo }),
      ...(resolved.headers && { headers: resolved.headers }),
    },
    options.tenant ? { tenant: options.tenant } : undefined,
  );
  return messageId;
}
