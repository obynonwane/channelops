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
const fake = new FakeEmailProvider();

/** The in-memory provider is for tests and for walking the screens in development; no other environment accepts it. */
const fakeAllowed = (): boolean => process.env['NODE_ENV'] === 'test' || process.env['NODE_ENV'] === 'development';

export function getEmailProvider(name: string): EmailProvider {
  const found = name === 'fake' && fakeAllowed() ? fake : providers.get(name);
  if (!found) throw new UnknownEmailProviderError(name);
  return found;
}

export function emailProviderNames(): string[] {
  return [...providers.keys(), ...(fakeAllowed() ? ['fake'] : [])].sort();
}

/**
 * The provider that sends platform mail. EMAIL_PROVIDER forces one (mailpit means smtp). Otherwise production uses the
 * active provider, and development uses SMTP or Mailpit, or Mailtrap in tests and when only its token is set.
 */
export function providerNameFor(env: NodeJS.ProcessEnv, activeProvider = 'resend'): string {
  const explicit = env['EMAIL_PROVIDER'];
  if (explicit === 'mailpit') return 'smtp';
  if (explicit && (providers.has(explicit) || (explicit === 'fake' && fakeAllowed()))) return explicit;
  if (env['NODE_ENV'] === 'production') return activeProvider;
  const smtpHost = env['DEV_SMTP_HOST']?.trim();
  if (!smtpHost && (env['NODE_ENV'] === 'test' || env['MAILTRAP_API_TOKEN'])) return 'mailtrap';
  return 'smtp';
}

/**
 * The provider a new sending domain is registered with. EMAIL_PROVIDER forces one that manages domains (the in-memory one, in
 * development); otherwise the first provider, until the platform setting for the active provider is read here.
 */
export function providerNameForNewDomains(env: NodeJS.ProcessEnv, activeProvider = 'resend'): string {
  const explicit = env['EMAIL_PROVIDER'];
  if (explicit && explicit !== 'mailpit') {
    try {
      if (getEmailProvider(explicit).domains) return explicit;
    } catch {
      // An unknown name falls through to the active provider.
    }
  }
  return activeProvider;
}
