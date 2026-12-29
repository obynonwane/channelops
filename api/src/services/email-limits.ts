import type { Db } from '../db/index.js';
import {
  deleteSetting,
  findSettingValue,
  ORG_LIMIT_PREFIX,
  readSettingRows,
  upsertSetting,
} from '../repositories/admin/email-limit-settings.js';
import { writeSettingValues } from '../repositories/admin/credit-settings.js';
import { getOrg } from '../repositories/orgs.js';
import { audited, type StaffActor } from './staff-settings.js';

export const LIMIT_SETTING_KEYS = {
  startPerDay: 'email_limit_start_per_day',
  growthFactor: 'email_limit_growth_factor',
  maxPerDay: 'email_limit_max_per_day',
  softBounceCount: 'email_soft_bounce_count',
  softBounceDays: 'email_soft_bounce_days',
} as const;

export type LimitSettings = Record<keyof typeof LIMIT_SETTING_KEYS, number>;
export type LimitSettingsInput = { [K in keyof LimitSettings]?: number | undefined } & { reason: string };

export async function getLimitSettings(db: Db) {
  const rows = [
    ...(await readSettingRows(db, { prefix: 'email_limit_' })),
    ...(await readSettingRows(db, { prefix: 'email_soft_bounce_' })),
  ];
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const settings = Object.fromEntries(
    (Object.entries(LIMIT_SETTING_KEYS) as [keyof LimitSettings, string][]).map(([name, key]) => [
      name,
      Number(byKey.get(key) ?? 0),
    ]),
  ) as LimitSettings;
  const orgLimits = rows
    .filter((r) => r.key.startsWith(ORG_LIMIT_PREFIX))
    .map((r) => ({ orgId: r.key.slice(ORG_LIMIT_PREFIX.length), perDay: Number(r.value) }));
  return { ...settings, orgLimits };
}

export async function updateLimitSettings(db: Db, actor: StaffActor, input: LimitSettingsInput) {
  const current = await getLimitSettings(db);
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const values: Record<string, string> = {};
  for (const name of Object.keys(LIMIT_SETTING_KEYS) as (keyof LimitSettings)[]) {
    const next = input[name];
    if (next === undefined) continue;
    before[name] = current[name];
    after[name] = next;
    values[LIMIT_SETTING_KEYS[name]] = String(next);
  }
  await audited(
    db,
    {
      actor,
      action: 'email_limits.update',
      targetType: 'email_limits',
      targetId: 'settings',
      before,
      after,
      reason: input.reason,
    },
    (tx) => writeSettingValues(tx, values, actor.email ?? actor.role),
  );
}

export async function setOrgLimit(
  db: Db,
  actor: StaffActor,
  input: { orgId: string; perDay: number; reason: string },
): Promise<boolean> {
  if (!(await getOrg(db, input.orgId))) return false;
  const key = `${ORG_LIMIT_PREFIX}${input.orgId}`;
  const was = await findSettingValue(db, key);
  await audited(
    db,
    {
      actor,
      action: 'email_limits.org.set',
      targetType: 'org',
      targetId: input.orgId,
      before: { perDay: was === undefined ? null : Number(was) },
      after: { perDay: input.perDay },
      reason: input.reason,
    },
    (tx) =>
      upsertSetting(
        tx,
        { key, value: String(input.perDay), description: 'Daily email limit for one organisation' },
        actor.email ?? actor.role,
      ),
  );
  return true;
}

export async function removeOrgLimit(db: Db, actor: StaffActor, input: { orgId: string; reason: string }) {
  const key = `${ORG_LIMIT_PREFIX}${input.orgId}`;
  const was = await findSettingValue(db, key);
  if (was === undefined) return false;
  await audited(
    db,
    {
      actor,
      action: 'email_limits.org.remove',
      targetType: 'org',
      targetId: input.orgId,
      before: { perDay: Number(was) },
      after: { perDay: null },
      reason: input.reason,
    },
    (tx) => deleteSetting(tx, key),
  );
  return true;
}
