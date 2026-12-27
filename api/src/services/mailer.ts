/**
 * Unified email sender. The provider that sends comes from services/email-providers/registry.ts: EMAIL_PROVIDER forces one;
 * otherwise production uses the active provider, development uses SMTP (DEV_SMTP_*) or Mailpit on localhost:1025, and tests
 * use Mailtrap (stdout when it has no token). Each provider's own variables are documented in .env.example.
 */

import { getAppName } from '../db/lib/system-settings.js';
import { withBrandedLayout } from './email-layout.js';
import { getDb } from '../database.js';
import { readActiveEmailProvider } from './email-provider-setting.js';
import { getEmailProvider, providerNameFor } from './email-providers/registry.js';

export interface EmailPayload {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  /** Send the text as a plain message with no branded layout, for a person-to-person reply. */
  plain?: boolean;
  from?: string;
  fromName?: string;
}

/** In production with nothing forcing a provider, the staff setting decides. */
async function sendingProvider() {
  const staffChoice =
    process.env['NODE_ENV'] === 'production' && !process.env['EMAIL_PROVIDER']
      ? await readActiveEmailProvider(getDb())
      : undefined;
  return getEmailProvider(providerNameFor(process.env, staffChoice));
}

/** False only when the provider that would send the mail needs a key that is not set. */
export function emailConfigured(): boolean {
  return getEmailProvider(providerNameFor(process.env)).configured?.() ?? true;
}

export async function sendEmail(payload: EmailPayload): Promise<string> {
  // Default fromName to the DB-driven platform name so renaming the platform
  // is reflected in the sender field without changing every call site.
  const named: EmailPayload = payload.fromName ? payload : { ...payload, fromName: await getAppName() };
  const html = named.plain ? undefined : withBrandedLayout(named);
  const resolved: EmailPayload = html ? { ...named, html } : named;
  const { messageId } = await (
    await sendingProvider()
  ).send({
    to: resolved.to,
    from: resolved.from ?? process.env['EMAIL_FROM'] ?? 'noreply@channelops.io',
    ...(resolved.fromName && { fromName: resolved.fromName }),
    subject: resolved.subject,
    ...(resolved.html && { html: resolved.html }),
    ...(resolved.text && { text: resolved.text }),
  });
  return messageId;
}
