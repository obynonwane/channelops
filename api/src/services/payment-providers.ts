import type { Db } from '../db/index.js';
import { writeSettingValues } from '../repositories/admin/credit-settings.js';
import { countActiveSubscriptionsByProvider } from '../repositories/billing-records.js';
import { readSettingValues } from '../repositories/credit-settings.js';
import { registeredProviderNames } from './payments/registry.js';
import { audited, type StaffActor } from './staff-settings.js';

export const ACTIVE_PROVIDER_KEY = 'active_payment_provider';
export const DISABLED_PROVIDERS_KEY = 'disabled_payment_providers';

/** A staff change that cannot go ahead. `subscriptions` is set when switching off would affect some. */
export class ProviderChangeError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409,
    readonly subscriptions?: number,
  ) {
    super(message);
  }
}

export type ProviderStanding = { name: string; active: boolean; enabled: boolean; subscriptions: number };

const splitList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

async function readStanding(db: Db): Promise<{ active: string; disabled: string[] }> {
  const values = await readSettingValues(db, [ACTIVE_PROVIDER_KEY, DISABLED_PROVIDERS_KEY]);
  return { active: values[ACTIVE_PROVIDER_KEY] ?? '', disabled: splitList(values[DISABLED_PROVIDERS_KEY]) };
}

export async function isProviderEnabled(db: Db, name: string): Promise<boolean> {
  return !(await readStanding(db)).disabled.includes(name);
}

/** Every provider that is set up here or has subscriptions, with whether it is the active one and is switched on. */
export async function getProviderOverview(db: Db): Promise<ProviderStanding[]> {
  const [{ active, disabled }, counts] = await Promise.all([readStanding(db), countActiveSubscriptionsByProvider(db)]);
  const names = [...new Set([...registeredProviderNames(), ...Object.keys(counts)])].sort();
  return names.map((name) => ({
    name,
    active: name === active,
    enabled: !disabled.includes(name),
    subscriptions: counts[name] ?? 0,
  }));
}

export async function setActiveProvider(db: Db, actor: StaffActor, input: { provider: string; reason: string }) {
  const { provider, reason } = input;
  if (!registeredProviderNames().includes(provider)) {
    throw new ProviderChangeError('That payment provider is not set up on this server.', 400);
  }
  const { active, disabled } = await readStanding(db);
  if (disabled.includes(provider)) {
    throw new ProviderChangeError('That payment provider is switched off. Switch it on first.', 400);
  }
  await audited(
    db,
    {
      actor,
      action: 'payment_provider.active',
      targetType: 'payment_provider',
      targetId: provider,
      before: { active },
      after: { active: provider },
      reason,
    },
    (tx) => writeSettingValues(tx, { [ACTIVE_PROVIDER_KEY]: provider }, actor.email ?? actor.role),
  );
}

export async function setProviderEnabled(
  db: Db,
  actor: StaffActor,
  input: { provider: string; enabled: boolean; reason: string; confirmSubscriptions?: number | undefined },
) {
  const { provider, enabled, reason } = input;
  const { active, disabled } = await readStanding(db);
  const counts = await countActiveSubscriptionsByProvider(db);
  if (!enabled) {
    if (provider === active) {
      throw new ProviderChangeError('This is the active provider. Choose another active provider first.', 409);
    }
    const affected = counts[provider] ?? 0;
    if (affected > 0 && input.confirmSubscriptions !== affected) {
      throw new ProviderChangeError(
        `${affected} subscription${affected === 1 ? ' uses' : 's use'} this provider. Their renewals will fail until the customers add a new payment method. Confirm the number to go ahead.`,
        409,
        affected,
      );
    }
  }
  const next = enabled ? disabled.filter((d) => d !== provider) : [...new Set([...disabled, provider])].sort();
  await audited(
    db,
    {
      actor,
      action: 'payment_provider.enabled',
      targetType: 'payment_provider',
      targetId: provider,
      before: { enabled: !disabled.includes(provider) },
      after: { enabled },
      reason,
    },
    (tx) => writeSettingValues(tx, { [DISABLED_PROVIDERS_KEY]: next.join(',') }, actor.email ?? actor.role),
  );
}
