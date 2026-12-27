import type { Db } from '../db/index.js';
import { writeSettingValues } from '../repositories/admin/credit-settings.js';
import { readSettingValues } from '../repositories/credit-settings.js';
import { emailProviderNames, getEmailProvider } from './email-providers/registry.js';
import { recordAudit, type StaffActor } from './staff-settings.js';

export const ACTIVE_EMAIL_PROVIDER_KEY = 'active_email_provider';
const FIRST_PROVIDER = 'resend';

/** A staff change that cannot go ahead. */
export class EmailProviderChangeError extends Error {}

export type EmailProviderStanding = { name: string; active: boolean; configured: boolean };

export async function readActiveEmailProvider(db: Db): Promise<string> {
  const values = await readSettingValues(db, [ACTIVE_EMAIL_PROVIDER_KEY]);
  return values[ACTIVE_EMAIL_PROVIDER_KEY] || FIRST_PROVIDER;
}

/** The providers that can hold sending domains: the ones a new domain can be registered with. */
const domainProviders = (): string[] => emailProviderNames().filter((name) => getEmailProvider(name).domains);

export async function getEmailProviderOverview(db: Db): Promise<EmailProviderStanding[]> {
  const active = await readActiveEmailProvider(db);
  return domainProviders().map((name) => ({
    name,
    active: name === active,
    configured: getEmailProvider(name).configured?.() ?? true,
  }));
}

export async function setActiveEmailProvider(db: Db, actor: StaffActor, input: { provider: string; reason: string }) {
  const { provider, reason } = input;
  if (!domainProviders().includes(provider)) {
    throw new EmailProviderChangeError('That email provider is not one this server can register sending domains with.');
  }
  if (getEmailProvider(provider).configured?.() === false) {
    throw new EmailProviderChangeError('That email provider is not set up on this server yet. Add its key first.');
  }
  const before = await readActiveEmailProvider(db);
  await db.transaction(async (tx) => {
    await writeSettingValues(tx, { [ACTIVE_EMAIL_PROVIDER_KEY]: provider }, actor.email ?? actor.role);
    await recordAudit(tx, {
      actor,
      action: 'email_provider.active',
      targetType: 'email_provider',
      targetId: provider,
      before: { active: before },
      after: { active: provider },
      reason,
    });
  });
}
