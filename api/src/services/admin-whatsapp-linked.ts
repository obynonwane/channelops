import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';
import { cursorOf, pageOf } from '../lib/paging.js';
import { deleteSetting, findSettingValue, upsertSetting } from '../repositories/admin/email-limit-settings.js';
import {
  findLinkedNumber,
  listLinkedNumbersForStaff,
  setSessionProxyTx,
  moveSessionStatusTx,
} from '../repositories/admin/whatsapp-linked.js';
import { getOrg } from '../repositories/orgs.js';
import { audited, recordAudit, type StaffActor } from './staff-settings.js';
import { STATE_WORDS, unlink } from './whatsapp-linked.js';
import { isRedisFailure, utcDay, walKeys, type LinkedStore } from './whatsapp-linked-redis.js';
import {
  checkValue,
  getLinkedSettings,
  GLOBAL_SWITCH_KEY,
  isSettingName,
  orgSettingKey,
  orgSwitchKey,
  pairError,
  settingKey,
  SETTING_DEFS,
  type SettingName,
} from './whatsapp-linked-settings.js';

type Outcome = { ok: true } | { ok: false; status: 400 | 404 | 409; error: string };
const fail = (status: 400 | 404 | 409, error: string): Outcome => ({ ok: false, status, error });
const by = (actor: StaffActor) => actor.email ?? actor.role;
const DESCRIPTION = 'Linked-phone WhatsApp setting (ADR 0043)';

export type DefaultsInput = { values: Record<string, string | number | boolean>; reason: string };

/** Changes some of the defaults in one step. Nothing is saved when any value is refused. */
export async function updateDefaults(db: Db, actor: StaffActor, input: DefaultsInput): Promise<Outcome> {
  const current = new Map((await getLinkedSettings(db)).settings.map((s) => [s.name, s.value]));
  const next = new Map(current);
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(input.values)) {
    if (!isSettingName(name)) return fail(400, `${name} is not a setting.`);
    const checked = checkValue(name, raw);
    if (!checked.ok) return fail(400, checked.error);
    before[name] = current.get(name);
    after[name] = checked.value;
    next.set(name, checked.value);
  }
  if (Object.keys(after).length === 0) return fail(400, 'Nothing to change');
  const pair = pairError((n) => next.get(n) ?? SETTING_DEFS[n].fallback);
  if (pair) return fail(400, pair);
  await audited(
    db,
    {
      actor,
      action: 'whatsapp_linked.settings.update',
      targetType: 'whatsapp_linked',
      targetId: 'settings',
      before,
      after,
      reason: input.reason,
    },
    async (tx) => {
      for (const [name, value] of Object.entries(after)) {
        if (isSettingName(name))
          await upsertSetting(tx, { key: settingKey(name), value: String(value), description: DESCRIPTION }, by(actor));
      }
    },
  );
  return { ok: true };
}

export async function setGlobalSwitch(db: Db, actor: StaffActor, input: { enabled: boolean; reason: string }) {
  const was = await findSettingValue(db, GLOBAL_SWITCH_KEY);
  await audited(
    db,
    {
      actor,
      action: 'whatsapp_linked.switch.global',
      targetType: 'whatsapp_linked',
      targetId: 'switch',
      before: { enabled: was === 'true' },
      after: { enabled: input.enabled },
      reason: input.reason,
    },
    (tx) =>
      upsertSetting(tx, { key: GLOBAL_SWITCH_KEY, value: String(input.enabled), description: DESCRIPTION }, by(actor)),
  );
}

/** `enabled: null` takes the organisation's own switch away, so the global one applies to it again. */
export async function setOrgSwitch(
  db: Db,
  actor: StaffActor,
  input: { orgId: string; enabled: boolean | null; reason: string },
): Promise<Outcome> {
  if (!(await getOrg(db, input.orgId))) return fail(404, 'Organisation not found');
  const key = orgSwitchKey(input.orgId);
  const was = await findSettingValue(db, key);
  const change = {
    actor,
    action: 'whatsapp_linked.switch.org',
    targetType: 'org',
    targetId: input.orgId,
    before: { enabled: was === undefined ? null : was === 'true' },
    after: { enabled: input.enabled },
    reason: input.reason,
  };
  await audited(db, change, async (tx) => {
    if (input.enabled === null) await deleteSetting(tx, key);
    else await upsertSetting(tx, { key, value: String(input.enabled), description: DESCRIPTION }, by(actor));
  });
  return { ok: true };
}

export async function setOrgOverride(
  db: Db,
  actor: StaffActor,
  input: { orgId: string; name: string; value: string | number | boolean; reason: string },
): Promise<Outcome> {
  if (!isSettingName(input.name)) return fail(400, `${input.name} is not a setting.`);
  const name: SettingName = input.name;
  const checked = checkValue(name, input.value);
  if (!checked.ok) return fail(400, checked.error);
  if (!(await getOrg(db, input.orgId))) return fail(404, 'Organisation not found');
  const settings = await getLinkedSettings(db);
  const own = settings.orgs.find((o) => o.orgId === input.orgId)?.overrides ?? [];
  const effective = (n: SettingName) =>
    n === name
      ? checked.value
      : (own.find((o) => o.name === n)?.value ??
        settings.settings.find((s) => s.name === n)?.value ??
        SETTING_DEFS[n].fallback);
  const pair = pairError(effective);
  if (pair) return fail(400, pair);
  const was = own.find((o) => o.name === name)?.value ?? null;
  await audited(
    db,
    {
      actor,
      action: 'whatsapp_linked.override.set',
      targetType: 'org',
      targetId: input.orgId,
      before: { [name]: was },
      after: { [name]: checked.value },
      reason: input.reason,
    },
    (tx) =>
      upsertSetting(
        tx,
        { key: orgSettingKey(input.orgId, name), value: checked.value, description: DESCRIPTION },
        by(actor),
      ),
  );
  return { ok: true };
}

export async function removeOrgOverride(
  db: Db,
  actor: StaffActor,
  input: { orgId: string; name: string; reason: string },
): Promise<Outcome> {
  if (!isSettingName(input.name)) return fail(400, `${input.name} is not a setting.`);
  const key = orgSettingKey(input.orgId, input.name);
  const was = await findSettingValue(db, key);
  if (was === undefined) return fail(404, 'That organisation has no value of its own for this setting');
  await audited(
    db,
    {
      actor,
      action: 'whatsapp_linked.override.remove',
      targetType: 'org',
      targetId: input.orgId,
      before: { [input.name]: was },
      after: { [input.name]: null },
      reason: input.reason,
    },
    (tx) => deleteSetting(tx, key).then(() => undefined),
  );
  return { ok: true };
}

type Usage = { sentToday: number | null; breakerOpen: boolean | null };

/** Today's sends and the breaker of every number on the page, in one Redis call. Only a Redis failure is answered as unknown. */
async function usageOf(store: LinkedStore, rows: { orgId: string; id: string }[]): Promise<Usage[]> {
  if (rows.length === 0) return [];
  const day = utcDay(Date.now());
  const keys = rows.flatMap((r) => [walKeys(r.orgId, r.id).daily(day), walKeys(r.orgId, r.id).circuit]);
  try {
    const values = await store.mget(...keys);
    return rows.map((_, i) => ({ sentToday: Number(values[i * 2] ?? 0), breakerOpen: values[i * 2 + 1] !== null }));
  } catch (err) {
    if (!isRedisFailure(err)) throw err;
    return rows.map(() => ({ sentToday: null, breakerOpen: null }));
  }
}

/** Every linked number, one page at a time, with today's sends and whether its breaker is open. The proxy itself is never returned. */
export async function staffNumbers(db: Db, store: LinkedStore, query: { limit: number; cursor?: string | undefined }) {
  const after = cursorOf(query.cursor, 'time');
  if (after === 'bad') return null;
  const rows = await listLinkedNumbersForStaff(db, { limit: query.limit, after });
  const page = pageOf(rows, query.limit, (r) => r.createdKey);
  const usage = await usageOf(store, page.items);
  const items = page.items.map((row, i) => ({
    id: row.id,
    orgId: row.orgId,
    orgName: row.orgName,
    name: row.name,
    status: row.status,
    linkedNumber: row.linkedNumber,
    hasProxy: row.hasProxy,
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    warmingUp: row.warmupUntil ? row.warmupUntil.getTime() > Date.now() : false,
    ...(usage[i] as Usage),
  }));
  return { items, nextCursor: page.nextCursor };
}

type Move = { from: string; to: string; action: string };
const PAUSE: Move = { from: 'active', to: 'paused', action: 'whatsapp_linked.number.pause' };
const RESUME: Move = { from: 'paused', to: 'active', action: 'whatsapp_linked.number.resume' };

class StatusChanged extends Error {}

async function moveNumber(
  db: Db,
  actor: StaffActor,
  input: { connectionId: string; reason: string },
  move: Move,
): Promise<Outcome> {
  const number = await findLinkedNumber(db, input.connectionId);
  if (!number) return fail(404, 'Number not found');
  const busy = `This number is now "${STATE_WORDS[number.status] ?? number.status}", so it cannot be changed this way.`;
  if (number.status !== move.from) return fail(409, busy);
  try {
    await audited(
      db,
      {
        actor,
        action: move.action,
        targetType: 'whatsapp_linked_number',
        targetId: input.connectionId,
        before: { status: number.status },
        after: { status: move.to },
        reason: input.reason,
      },
      async (tx) => {
        if (!(await moveSessionStatusTx(tx, input.connectionId, move))) throw new StatusChanged();
      },
    );
  } catch (err) {
    if (err instanceof StatusChanged)
      return fail(409, 'This number just changed state. Reload the page and try again.');
    throw err;
  }
  return { ok: true };
}

export const pauseNumber = (db: Db, actor: StaffActor, input: { connectionId: string; reason: string }) =>
  moveNumber(db, actor, input, PAUSE);
export const resumeNumber = (db: Db, actor: StaffActor, input: { connectionId: string; reason: string }) =>
  moveNumber(db, actor, input, RESUME);

/** A proxy address is an http or https URL; it may carry a user name and password. */
export function parseProxy(text: string): string | null {
  const address = text.trim();
  try {
    const url = new URL(address);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname ? address : null;
  } catch {
    return null;
  }
}

/** Sets or clears a number's proxy. The address is stored encrypted and never reaches the audit log or any answer. */
export async function setNumberProxy(
  db: Db,
  actor: StaffActor,
  input: { connectionId: string; proxy: string | null; reason: string },
): Promise<Outcome> {
  const proxy = input.proxy === null ? null : parseProxy(input.proxy);
  if (input.proxy !== null && !proxy)
    return fail(400, 'The proxy must be an address starting with http:// or https://.');
  const number = await findLinkedNumber(db, input.connectionId);
  if (!number) return fail(404, 'Number not found');
  await audited(
    db,
    {
      actor,
      action: 'whatsapp_linked.number.proxy',
      targetType: 'whatsapp_linked_number',
      targetId: input.connectionId,
      before: { proxy: number.hasProxy ? 'set' : 'none' },
      after: { proxy: proxy === null ? 'none' : number.hasProxy ? 'replaced' : 'set' },
      reason: input.reason,
    },
    (tx) => setSessionProxyTx(tx, input.connectionId, proxy === null ? null : encryptSecret(proxy)),
  );
  return { ok: true };
}

/** Unlinks any organisation's number. The entry is written first, so the unlink can never happen unrecorded. */
export async function staffUnlink(
  db: Db,
  store: LinkedStore,
  actor: StaffActor,
  input: { connectionId: string; reason: string },
): Promise<Outcome> {
  const number = await findLinkedNumber(db, input.connectionId);
  if (!number) return fail(404, 'Number not found');
  await db.transaction((tx) =>
    recordAudit(tx, {
      actor,
      action: 'whatsapp_linked.number.unlink',
      targetType: 'whatsapp_linked_number',
      targetId: input.connectionId,
      before: { status: number.status },
      after: { status: 'unlink requested' },
      reason: input.reason,
    }),
  );
  if ((await unlink(db, store, number.orgId, input.connectionId)) === 'not_found') return fail(404, 'Number not found');
  return { ok: true };
}
