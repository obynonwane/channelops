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
  warnBounceRate: 'email_alert_warn_bounce_rate',
  warnComplaintRate: 'email_alert_warn_complaint_rate',
  pauseBounceRate: 'email_alert_pause_bounce_rate',
  pauseComplaintRate: 'email_alert_pause_complaint_rate',
  minSends: 'email_alert_min_sends',
} as const;

const AUTO_PAUSE_KEY = 'email_alert_auto_pause';
const RECIPIENTS_KEY = 'email_alert_recipients';

export type LimitSettings = Record<keyof typeof LIMIT_SETTING_KEYS, number>;
export type LimitSettingsInput = { [K in keyof LimitSettings]?: number | undefined } & {
  autoPause?: boolean | undefined;
  recipients?: string[] | undefined;
  reason: string;
};

export async function getLimitSettings(db: Db) {
  const rows = [
    ...(await readSettingRows(db, { prefix: 'email_limit_' })),
    ...(await readSettingRows(db, { prefix: 'email_soft_bounce_' })),
    ...(await readSettingRows(db, { prefix: 'email_alert_' })),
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
  const recipients = (byKey.get(RECIPIENTS_KEY) ?? '')
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean);
  return { ...settings, autoPause: byKey.get(AUTO_PAUSE_KEY) !== 'false', recipients, orgLimits };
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
  if (input.autoPause !== undefined) {
    before['autoPause'] = current.autoPause;
    after['autoPause'] = input.autoPause;
    values[AUTO_PAUSE_KEY] = String(input.autoPause);
  }
  if (input.recipients !== undefined) {
    before['recipients'] = current.recipients;
    after['recipients'] = input.recipients;
    values[RECIPIENTS_KEY] = input.recipients.join(',');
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
