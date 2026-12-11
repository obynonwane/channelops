import type { Db } from '../db/index.js';
import type { CreditType } from '../lib/credit-types.js';
import { appendAdminAudit } from '../repositories/admin/admin-accounts.js';
import {
  deleteRate,
  findPack,
  insertPack,
  setAllowancePerSeat,
  updatePack,
  upsertOverride,
  upsertRate,
  writeSettingValues,
} from '../repositories/admin/credit-settings.js';
import { findCreditOverride, findCreditRate, listCreditTypes } from '../repositories/credit-settings.js';
import { getOrg } from '../repositories/orgs.js';
import type { Tx } from '../repositories/credit-wallets.js';
import { grantCredits } from './credits.js';
import { BILLING_SETTING_KEYS, getPricing } from './pricing.js';

export type StaffActor = { email: string | undefined; role: 'admin' | 'superadmin' };

type AuditedChange = {
  actor: StaffActor;
  action: string;
  targetType: string;
  targetId: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  reason: string;
};

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Runs a settings change and its audit entry in one transaction, so a change can never be saved without its entry. */
export async function audited<T>(db: Db, change: AuditedChange, write: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const result = await write(tx);
    await recordAudit(tx, change);
    return result;
  });
}

/** The audit entry of a change, skipped when nothing changed. Call it in the transaction that writes the change. */
export async function recordAudit(tx: Tx, change: AuditedChange): Promise<void> {
  if (sameValue(change.before, change.after)) return;
  await appendAdminAudit(tx, {
    actorRole: change.actor.role,
    action: change.action,
    ...(change.actor.email && { actorEmail: change.actor.email }),
    targetType: change.targetType,
    targetId: change.targetId,
    targetName: change.targetId,
    beforeState: change.before,
    afterState: change.after,
    reason: change.reason,
  });
}

export type BillingSettingsInput = {
  seatPriceCents?: number | undefined;
  annualDiscountMonths?: number | undefined;
  paymentGraceDays?: number | undefined;
  paymentRetryDays?: number[] | undefined;
  alertLevels?: number[] | undefined;
  creditsEnforced?: boolean | undefined;
  reason: string;
};

export async function updateBillingSettings(db: Db, actor: StaffActor, input: BillingSettingsInput) {
  const current = await getPricing(db);
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const values: Record<string, string> = {};
  for (const name of Object.keys(BILLING_SETTING_KEYS) as (keyof typeof BILLING_SETTING_KEYS)[]) {
    const next = input[name];
    if (next === undefined) continue;
    before[name] = current[name];
    after[name] = next;
    values[BILLING_SETTING_KEYS[name]] = Array.isArray(next) ? next.join(',') : String(next);
  }
  await audited(
    db,
    {
      actor,
      action: 'credit_settings.billing.update',
      targetType: 'credit_settings',
      targetId: 'billing',
      before,
      after,
      reason: input.reason,
    },
    (tx) => writeSettingValues(tx, values, actor.email ?? actor.role),
  );
}

export async function updateAllowance(
  db: Db,
  actor: StaffActor,
  input: { creditType: CreditType; allowancePerSeat: number; reason: string },
) {
  const current = (await listCreditTypes(db)).find((t) => t.creditType === input.creditType);
  await audited(
    db,
    {
      actor,
      action: 'credit_settings.type.update',
      targetType: 'credit_type',
      targetId: input.creditType,
      before: { allowancePerSeat: current?.allowancePerSeatMonthly ?? 0 },
      after: { allowancePerSeat: input.allowancePerSeat },
      reason: input.reason,
    },
    (tx) => setAllowancePerSeat(tx, input.creditType, input.allowancePerSeat),
  );
}

export type RateKey = { creditType: CreditType; country: string; category: string };

export async function setRate(db: Db, actor: StaffActor, input: RateKey & { creditsPerSend: number; reason: string }) {
  const { reason, creditsPerSend, ...key } = input;
  const current = await findCreditRate(db, key);
  await audited(
    db,
    {
      actor,
      action: 'credit_settings.rate.set',
      targetType: 'credit_rate',
      targetId: `${key.creditType}:${key.country}:${key.category}`,
      before: { creditsPerSend: current?.creditsPerSend ?? null },
      after: { creditsPerSend },
      reason,
    },
    (tx) => upsertRate(tx, { ...key, creditsPerSend }),
  );
}

export async function removeRate(db: Db, actor: StaffActor, input: RateKey & { reason: string }): Promise<boolean> {
  const { reason, ...key } = input;
  const current = await findCreditRate(db, key);
  if (!current) return false;
  await audited(
    db,
    {
      actor,
      action: 'credit_settings.rate.remove',
      targetType: 'credit_rate',
      targetId: `${key.creditType}:${key.country}:${key.category}`,
      before: { creditsPerSend: current.creditsPerSend },
      after: { creditsPerSend: null },
      reason,
    },
    (tx) => deleteRate(tx, key),
  );
  return true;
}

export type PackInput = { creditType: CreditType; name: string; credits: number; priceCents: number; reason: string };

export async function createPack(db: Db, actor: StaffActor, input: PackInput) {
  const { reason, ...pack } = input;
  const state = { ...pack, active: true };
  return db.transaction(async (tx) => {
    const row = await insertPack(tx, { ...state });
    await appendAdminAudit(tx, {
      actorRole: actor.role,
      action: 'credit_settings.pack.create',
      ...(actor.email && { actorEmail: actor.email }),
      targetType: 'credit_pack',
      targetId: row.id,
      targetName: pack.name,
      beforeState: {},
      afterState: state,
      reason,
    });
    return row;
  });
}

export async function changePack(db: Db, actor: StaffActor, id: string, input: PackInput & { active: boolean }) {
  const { reason, ...next } = input;
  return db.transaction(async (tx) => {
    const current = await findPack(tx, id);
    if (!current) return null;
    const pick = (p: { creditType: string; name: string; credits: number; priceCents: number; active: boolean }) => ({
      creditType: p.creditType,
      name: p.name,
      credits: p.credits,
      priceCents: p.priceCents,
      active: p.active,
    });
    const row = await updatePack(tx, id, next);
    if (!sameValue(pick(current), pick(next))) {
      await appendAdminAudit(tx, {
        actorRole: actor.role,
        action: 'credit_settings.pack.update',
        ...(actor.email && { actorEmail: actor.email }),
        targetType: 'credit_pack',
        targetId: id,
        targetName: next.name,
        beforeState: pick(current),
        afterState: pick(next),
        reason,
      });
    }
    return row ?? null;
  });
}

export type OverrideInput = {
  orgId: string;
  creditType: CreditType;
  allowancePerSeat: number;
  expiresAt: Date;
  reason: string;
};

export async function setOrgOverride(db: Db, actor: StaffActor, input: OverrideInput): Promise<boolean> {
  if (!(await getOrg(db, input.orgId))) return false;
  const current = await findCreditOverride(db, input);
  await audited(
    db,
    {
      actor,
      action: 'credit_settings.override.set',
      targetType: 'org',
      targetId: input.orgId,
      before: current
        ? {
            creditType: current.creditType,
            allowancePerSeat: current.allowancePerSeat,
            expiresAt: current.expiresAt.toISOString(),
          }
        : {},
      after: {
        creditType: input.creditType,
        allowancePerSeat: input.allowancePerSeat,
        expiresAt: input.expiresAt.toISOString(),
      },
      reason: input.reason,
    },
    (tx) =>
      upsertOverride(tx, {
        orgId: input.orgId,
        creditType: input.creditType,
        allowancePerSeat: input.allowancePerSeat,
        reason: input.reason,
        expiresAt: input.expiresAt,
        setBy: actor.email ?? actor.role,
      }),
  );
  return true;
}

export type GiftInput = { orgId: string; creditType: CreditType; amount: number; reason: string };

/** A gift goes into the organisation's reserve as top-up credits, which never expire. */
export async function giftCredits(db: Db, actor: StaffActor, input: GiftInput): Promise<boolean> {
  if (!(await getOrg(db, input.orgId))) return false;
  await audited(
    db,
    {
      actor,
      action: 'credit_settings.gift',
      targetType: 'org',
      targetId: input.orgId,
      before: {},
      after: { creditType: input.creditType, amount: input.amount },
      reason: input.reason,
    },
    (tx) =>
      grantCredits(tx, {
        orgId: input.orgId,
        userId: null,
        type: input.creditType,
        bucket: 'topup',
        amount: input.amount,
        reason: 'gift',
      }),
  );
  return true;
}
