import { sql } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import { writeSettingValues } from '../repositories/admin/credit-settings.js';
import { countActiveSubscriptionsByProvider } from '../repositories/billing-records.js';
import { readSettingValues } from '../repositories/credit-settings.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { registeredProviderNames } from './payments/registry.js';
import { recordAudit, type StaffActor } from './staff-settings.js';

export const ACTIVE_PROVIDER_KEY = 'active_payment_provider';
export const DISABLED_PROVIDERS_KEY = 'disabled_payment_providers';
/** Settings that only this service may change, so the rules below cannot be bypassed from the generic settings page. */
export const PROVIDER_SETTING_KEYS = [ACTIVE_PROVIDER_KEY, DISABLED_PROVIDERS_KEY];

/** A provider name is a short word: it is stored in a comma-separated setting. */
export const PROVIDER_NAME = /^[a-z0-9_-]{1,40}$/i;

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

type Standing = { active: string; disabled: string[]; counts: Record<string, number> };

const splitList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

export async function readDisabledProviders(db: Db | Tx): Promise<string[]> {
  return splitList((await readSettingValues(db, [DISABLED_PROVIDERS_KEY]))[DISABLED_PROVIDERS_KEY]);
}

async function readStanding(db: Db | Tx): Promise<Standing> {
  const [values, counts] = await Promise.all([
    readSettingValues(db, [ACTIVE_PROVIDER_KEY, DISABLED_PROVIDERS_KEY]),
    countActiveSubscriptionsByProvider(db),
  ]);
  return { active: values[ACTIVE_PROVIDER_KEY] ?? '', disabled: splitList(values[DISABLED_PROVIDERS_KEY]), counts };
}

export async function isProviderEnabled(db: Db, name: string): Promise<boolean> {
  return !(await readDisabledProviders(db)).includes(name);
}

/** A provider is known when it is set up on this server or has subscriptions. */
const isKnown = (standing: Standing, name: string): boolean =>
  registeredProviderNames().includes(name) || name in standing.counts || standing.disabled.includes(name);

/** Every provider that is set up here or has subscriptions, with whether it is the active one and is switched on. */
export async function getProviderOverview(db: Db): Promise<ProviderStanding[]> {
  const { active, disabled, counts } = await readStanding(db);
  const names = [...new Set([...registeredProviderNames(), ...Object.keys(counts)])].sort();
  return names.map((name) => ({
    name,
    active: name === active,
    enabled: !disabled.includes(name),
    subscriptions: counts[name] ?? 0,
  }));
}

/** One change at a time: the checks read the current state, so they and the write happen under one lock. */
async function changeUnderLock<T>(db: Db, run: (tx: Tx, standing: Standing) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('payment-provider-settings'))`);
    return run(tx, await readStanding(tx));
  });
}

export async function setActiveProvider(db: Db, actor: StaffActor, input: { provider: string; reason: string }) {
  const { provider, reason } = input;
  await changeUnderLock(db, async (tx, standing) => {
    if (!registeredProviderNames().includes(provider)) {
      throw new ProviderChangeError('That payment provider is not set up on this server.', 400);
    }
    if (standing.disabled.includes(provider)) {
      throw new ProviderChangeError('That payment provider is switched off. Switch it on first.', 400);
    }
    await writeSettingValues(tx, { [ACTIVE_PROVIDER_KEY]: provider }, actor.email ?? actor.role);
    await recordAudit(tx, {
      actor,
      action: 'payment_provider.active',
      targetType: 'payment_provider',
      targetId: provider,
      before: { active: standing.active },
      after: { active: provider },
      reason,
    });
  });
}

function checkCanSwitchOff(standing: Standing, provider: string, confirmed: number | undefined): void {
  if (provider === standing.active) {
    throw new ProviderChangeError('This is the active provider. Choose another active provider first.', 409);
  }
  const affected = standing.counts[provider] ?? 0;
  if (affected > 0 && confirmed !== affected) {
    throw new ProviderChangeError(
      `${affected} subscription${affected === 1 ? ' uses' : 's use'} this provider. Their renewals will not be charged, and the customers must start a new payment to keep their plan. Confirm the number to go ahead.`,
      409,
      affected,
    );
  }
}

export async function setProviderEnabled(
  db: Db,
  actor: StaffActor,
  input: { provider: string; enabled: boolean; reason: string; confirmSubscriptions?: number | undefined },
) {
  const { provider, enabled, reason } = input;
  await changeUnderLock(db, async (tx, standing) => {
    if (!isKnown(standing, provider)) {
      throw new ProviderChangeError('That is not a payment provider this server knows.', 400);
    }
    if (!enabled) checkCanSwitchOff(standing, provider, input.confirmSubscriptions);
    const next = enabled
      ? standing.disabled.filter((d) => d !== provider)
      : [...new Set([...standing.disabled, provider])].sort();
    await writeSettingValues(tx, { [DISABLED_PROVIDERS_KEY]: next.join(',') }, actor.email ?? actor.role);
    await recordAudit(tx, {
      actor,
      action: 'payment_provider.enabled',
      targetType: 'payment_provider',
      targetId: provider,
      before: { enabled: !standing.disabled.includes(provider) },
      after: { enabled },
      reason,
    });
  });
}
