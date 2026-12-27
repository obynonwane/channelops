import type { EmailProvider } from './provider.js';
import { FakeEmailProvider } from './fake.js';
import { mailtrapProvider } from './mailtrap.js';
import { createResendProvider } from './resend.js';
import { smtpProvider } from './smtp.js';

export class UnknownEmailProviderError extends Error {
  constructor(name: string) {
    super(`No email provider is set up under the name "${name}"`);
  }
}

const providers = new Map<string, EmailProvider>();
for (const provider of [createResendProvider(), smtpProvider, mailtrapProvider]) providers.set(provider.name, provider);
if (process.env['NODE_ENV'] !== 'production') providers.set('fake', new FakeEmailProvider());

export function getEmailProvider(name: string): EmailProvider {
  const found = providers.get(name);
  if (!found) throw new UnknownEmailProviderError(name);
  return found;
}

export function emailProviderNames(): string[] {
  return [...providers.keys()].sort();
}

/**
 * The provider that sends platform mail. EMAIL_PROVIDER forces one (mailpit means smtp). Otherwise production uses the
 * active provider, and development uses SMTP or Mailpit, or Mailtrap in tests and when only its token is set.
 */
export function providerNameFor(env: NodeJS.ProcessEnv, activeProvider = 'resend'): string {
  const explicit = env['EMAIL_PROVIDER'];
  if (explicit === 'mailpit') return 'smtp';
  if (explicit && providers.has(explicit)) return explicit;
  if (env['NODE_ENV'] === 'production') return activeProvider;
  const smtpHost = env['DEV_SMTP_HOST']?.trim();
  if (!smtpHost && (env['NODE_ENV'] === 'test' || env['MAILTRAP_API_TOKEN'])) return 'mailtrap';
  return 'smtp';
}
