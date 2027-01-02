import type { Db } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import {
  attachAcceptance,
  createLinkedConnection,
  findAcceptance,
  getLinkedConnection,
  insertAcceptance,
  insertTargets,
  listLinkedConnections,
  setConnectionActive,
  setSessionStatus,
  settingValues,
  wipeSession,
} from '../repositories/whatsapp-linked.js';
import { disconnectConnection } from './connection-disconnect.js';
import { clearAuthCache, utcDay, walKeys, type LinkedStore } from './whatsapp-linked-redis.js';
import type { ChannelEnv } from '../types/index.js';

export const NOTICE_VERSION = '2027-01-02';

export const SWITCHED_OFF = 'Linking a phone is not switched on for your organisation. Ask support to turn it on.';

/** What an operator sees for each state of a linked number. */
export const STATE_WORDS: Record<string, string> = {
  linking: 'Waiting for the scan or code',
  active: 'Connected',
  needs_relink: 'Link again',
  logged_out: 'Logged out',
  paused: 'Paused by support',
};

export type LinkedTarget = { jid: string; kind: string; name: string; canPost: boolean };

/** The method is on only when the deploy setting and the staff setting both say so. */
export async function linkedEnabled(db: Db, orgId: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (env['WHATSAPP_LINKED_ENABLED'] !== 'true') return false;
  const values = await settingValues(db, ['wal_enabled_global', `wal_enabled_org_${orgId}`]);
  const own = values.get(`wal_enabled_org_${orgId}`)?.trim();
  return (own ? own : values.get('wal_enabled_global')) === 'true';
}

export async function acceptRisk(db: Db, who: { orgId: string; userId: string }): Promise<string> {
  return insertAcceptance(db, { ...who, noticeVersion: NOTICE_VERSION });
}

type PairInput = {
  orgId: string;
  userId: string;
  acceptanceId: string;
  method: 'qr' | 'code';
  phoneNumber?: string | undefined;
  connectionId?: string | undefined;
};

export type PairResult = { ok: true; connectionId: string } | { ok: false; status: 400 | 404; error: string };

function pairingProblem(
  acceptance: { noticeVersion: string } | null,
  method: 'qr' | 'code',
  digits: string,
): string | null {
  if (!acceptance || acceptance.noticeVersion !== NOTICE_VERSION) {
    return 'Please read and accept the notice first.';
  }
  if (method === 'code' && (digits.length < 8 || digits.length > 15)) {
    return 'Enter the phone number with its country code, for example 2348012345678.';
  }
  return null;
}

/** A number that must be linked again keeps its connection; a new one gets a connection of its own. Null when the id is not the organisation's. */
async function connectionForPairing(
  db: Db,
  where: { orgId: string; connectionId?: string | undefined; digits: string },
): Promise<string | null> {
  const { orgId, connectionId, digits } = where;
  if (!connectionId) {
    return createLinkedConnection(db, {
      orgId,
      name: digits ? `Linked WhatsApp (+${digits})` : 'Linked WhatsApp phone',
    });
  }
  const existing = await getLinkedConnection(db, orgId, connectionId);
  if (!existing || existing.status === 'disconnected') return null;
  if (existing.session === 'active') return null;
  await setSessionStatus(db, { orgId, connectionId }, 'linking');
  return connectionId;
}

/** Starts linking: a new number, or a number that must be linked again. The whatsapp-linked process picks the request up. */
export async function startPairing(db: Db, store: LinkedStore, input: PairInput): Promise<PairResult> {
  const { orgId, userId, acceptanceId, method } = input;
  const digits = input.phoneNumber?.replace(/\D/g, '') ?? '';
  const acceptance = await findAcceptance(db, { orgId, userId, id: acceptanceId });
  const problem = pairingProblem(acceptance, method, digits);
  if (problem) return { ok: false, status: 400, error: problem };
  if (acceptance?.connectionId && acceptance.connectionId !== input.connectionId) {
    return { ok: false, status: 400, error: 'Please read and accept the notice again.' };
  }
  const connectionId = await connectionForPairing(db, { orgId, connectionId: input.connectionId, digits });
  if (!connectionId) return { ok: false, status: 404, error: 'Connection not found' };
  await attachAcceptance(db, { orgId, id: acceptanceId, connectionId });
  const keys = walKeys(orgId, connectionId);
  await store.del(keys.qr, keys.code);
  await store.set(keys.linkRequest, JSON.stringify({ method, ...(digits ? { phoneNumber: digits } : {}) }), 'EX', 300);
  return { ok: true, connectionId };
}

export type PairingView = { status: string; statusText: string; qr?: string; code?: string };

/** The state of a link in progress. The QR code and the pairing code come from Redis and are never stored in the database. */
export async function pairingView(
  db: Db,
  store: LinkedStore,
  orgId: string,
  connectionId: string,
): Promise<PairingView | null> {
  const conn = await getLinkedConnection(db, orgId, connectionId);
  if (!conn) return null;
  if (conn.session === 'active' && conn.status !== 'active') await setConnectionActive(db, { orgId, connectionId });
  const keys = walKeys(orgId, connectionId);
  const [qr, code] =
    conn.session === 'linking' ? await Promise.all([store.get(keys.qr), store.get(keys.code)]) : [null, null];
  return {
    status: conn.session,
    statusText: STATE_WORDS[conn.session] ?? conn.session,
    ...(qr ? { qr } : {}),
    ...(code ? { code } : {}),
  };
}

export type TargetsView = { loading: true } | { loading: false; targets: LinkedTarget[]; channelsUnavailable: boolean };

type StoredTargets = { targets: LinkedTarget[]; channelsUnavailable: boolean };

/** The process that holds the connection now writes an object; a plain list from before that is still read. */
function readTargets(raw: string): StoredTargets {
  const value = JSON.parse(raw) as LinkedTarget[] | StoredTargets;
  return Array.isArray(value) ? { targets: value, channelsUnavailable: false } : value;
}

/** The groups the number can reach. The process that holds the connection lists them when asked and leaves the answer for ten minutes. */
export async function targetsView(
  db: Db,
  store: LinkedStore,
  orgId: string,
  connectionId: string,
): Promise<TargetsView | null> {
  const conn = await getLinkedConnection(db, orgId, connectionId);
  if (!conn || conn.status === 'disconnected') return null;
  const keys = walKeys(orgId, connectionId);
  const raw = await store.get(keys.targets);
  if (raw) return { loading: false, ...readTargets(raw) };
  await store.set(keys.targetsRequest, '1', 'EX', 120, 'NX');
  return { loading: true };
}

export type AddTargetsResult =
  { ok: true; channelIds: string[]; refused: string[] } | { ok: false; status: 404 | 409; error: string };

/** Makes channels of the chosen groups. A group the number may not post in is refused. */
export async function addTargets(
  db: Db,
  store: LinkedStore,
  input: {
    orgId: string;
    connectionId: string;
    jids: string[];
    env: ChannelEnv;
    placement: { audienceIds: string[]; spaceId: string; assignedBy: string };
  },
): Promise<AddTargetsResult> {
  const { orgId, connectionId } = input;
  const conn = await getLinkedConnection(db, orgId, connectionId);
  if (!conn || conn.status === 'disconnected') return { ok: false, status: 404, error: 'Connection not found' };
  if (conn.session !== 'active') return { ok: false, status: 409, error: 'This phone is not linked right now.' };
  const raw = await store.get(walKeys(orgId, connectionId).targets);
  if (!raw)
    return {
      ok: false,
      status: 409,
      error: 'The list of groups and channels has expired. Open it again and choose once more.',
    };
  const known = new Map(readTargets(raw).targets.map((t) => [t.jid, t]));
  const channelIds: string[] = [];
  const refused: string[] = [];
  const made: Array<{ channelId: string; connectionId: string; orgId: string; jid: string; kind: string }> = [];
  for (const jid of [...new Set(input.jids)]) {
    const target = known.get(jid);
    if (!target || !target.canPost) {
      refused.push(jid);
      continue;
    }
    const channel = await upsertChannel(
      db,
      {
        orgId,
        platformConnectionId: connectionId,
        platform: 'whatsapp',
        externalId: jid,
        name: target.name,
        env: input.env,
      },
      { ...input.placement, revive: true },
    );
    channelIds.push(channel.id);
    made.push({ channelId: channel.id, connectionId, orgId, jid, kind: target.kind });
  }
  await insertTargets(db, made);
  return { ok: true, channelIds, refused };
}

export type StatusView = {
  status: string;
  statusText: string;
  sentToday: number;
  dailyLimit: number;
  pausedAfterErrors: boolean;
  lastSeenAt: string | null;
};

async function dailyLimitFor(db: Db, orgId: string, warmingUp: boolean): Promise<number> {
  const name = warmingUp ? 'warmup_daily_cap' : 'default_daily_cap';
  const values = await settingValues(db, [`wal_org_${orgId}_${name}`, `wal_${name}`]);
  const raw = (values.get(`wal_org_${orgId}_${name}`) ?? values.get(`wal_${name}`))?.trim() ?? '';
  return /^\d+$/.test(raw) ? Number(raw) : warmingUp ? 20 : 50;
}

export async function statusView(
  db: Db,
  store: LinkedStore,
  orgId: string,
  connectionId: string,
  now = Date.now(),
): Promise<StatusView | null> {
  const conn = await getLinkedConnection(db, orgId, connectionId);
  if (!conn) return null;
  const keys = walKeys(orgId, connectionId);
  const [sent, open] = await Promise.all([store.get(keys.daily(utcDay(now))), store.exists(keys.circuit)]);
  return {
    status: conn.session,
    statusText: STATE_WORDS[conn.session] ?? conn.session,
    sentToday: Number(sent ?? 0),
    dailyLimit: await dailyLimitFor(db, orgId, (conn.warmupUntil?.getTime() ?? 0) > now),
    pausedAfterErrors: open === 1,
    lastSeenAt: conn.lastSeenAt?.toISOString() ?? null,
  };
}

export async function listNumbers(db: Db, orgId: string) {
  const rows = await listLinkedConnections(db, orgId);
  for (const r of rows) {
    if (r.session === 'active' && r.status !== 'active') await setConnectionActive(db, { orgId, connectionId: r.id });
  }
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    status: r.session,
    statusText: STATE_WORDS[r.session] ?? r.session,
    lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
  }));
}

/** The process that holds a number closes it within one reconcile round once the session is logged out; its lease key then goes. */
async function waitUntilGone(store: LinkedStore, key: string, wait: { timeoutMs: number; everyMs: number }) {
  for (let waited = 0; waited < wait.timeoutMs && (await store.exists(key)) === 1; waited += wait.everyMs) {
    await new Promise((r) => setTimeout(r, wait.everyMs));
  }
}

/** Unlinks: the stored session and its keys are deleted, the process closes the socket, and the connection is disconnected. */
export async function unlink(
  db: Db,
  store: LinkedStore,
  orgId: string,
  connectionId: string,
  wait = { timeoutMs: 20_000, everyMs: 500 },
): Promise<'not_found' | 'ok'> {
  if (!(await getLinkedConnection(db, orgId, connectionId))) return 'not_found';
  const keys = walKeys(orgId, connectionId);
  await setSessionStatus(db, { orgId, connectionId }, 'logged_out');
  await waitUntilGone(store, keys.session, wait);
  await wipeSession(db, { orgId, connectionId });
  await clearAuthCache(store, orgId, connectionId);
  await store.del(keys.targets, keys.targetsRequest, keys.linkRequest, keys.qr, keys.code);
  const result = await disconnectConnection(db, orgId, 'whatsapp', connectionId);
  return result === 'not_found' ? 'not_found' : 'ok';
}
