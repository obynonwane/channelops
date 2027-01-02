/**
 * The linked-phone WhatsApp routes (ADR 0043): switch, risk notice, pairing, group list, status and unlinking.
 * Needs a live DATABASE_URL and a Redis at REDIS_URL; the linking process is played by writing its Redis keys.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  channelHealth,
  channelSpaceAssignments,
  channels,
  platformConnections,
  systemSettings,
  whatsappLinkedRiskAcceptances,
  whatsappLinkedSessions,
} from '../db/index.js';
import { linkedStore, walKeys } from '../services/whatsapp-linked-redis.js';
import { signUpTestOrg, removeTestOrg, addTestMember, type TestOrg, type TestMember } from './helpers/test-org.js';
import { fresh, json } from './helpers/role-matrix.js';

vi.stubEnv('WHATSAPP_LINKED_ENABLED', 'true');

const BASE = '/api/connectors/whatsapp-linked';
const GROUP = '120363000000000001@g.us';
let org: TestOrg;
let viewer: TestMember;
let other: TestOrg;

async function switchOn(orgId: string, on: boolean): Promise<void> {
  const key = `wal_enabled_org_${orgId}`;
  await getDb()
    .insert(systemSettings)
    .values({ key, value: on ? 'true' : 'false', description: 'test' })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value: on ? 'true' : 'false' } });
}

async function pair(who: TestOrg, method: 'qr' | 'code' = 'qr', phoneNumber?: string) {
  const accepted = await json<{ acceptanceId: string }>(
    who.call('POST', `${BASE}/risk-acceptance`, { noticeVersion: '2027-01-03' }, fresh()),
  );
  return who.call('POST', `${BASE}/pair`, { acceptanceId: accepted.acceptanceId, method, phoneNumber }, fresh());
}

beforeAll(async () => {
  org = await signUpTestOrg('wal-routes');
  other = await signUpTestOrg('wal-routes-other');
  viewer = await addTestMember(org, 'wal-viewer', 'space_viewer');
  await switchOn(org.orgId, true);
  await switchOn(other.orgId, true);
}, 120_000);

afterAll(async () => {
  await viewer.remove();
  const db = getDb();
  for (const o of [org, other]) {
    await db.delete(systemSettings).where(eq(systemSettings.key, `wal_enabled_org_${o.orgId}`));
    const ids = (await db.select({ id: channels.id }).from(channels).where(eq(channels.orgId, o.orgId))).map(
      (r) => r.id,
    );
    if (ids.length > 0) {
      await db.delete(channelHealth).where(inArray(channelHealth.channelId, ids));
      await db.delete(channelSpaceAssignments).where(inArray(channelSpaceAssignments.channelId, ids));
    }
    await db.delete(channels).where(eq(channels.orgId, o.orgId));
    await db.delete(whatsappLinkedSessions).where(eq(whatsappLinkedSessions.orgId, o.orgId));
    await db.delete(whatsappLinkedRiskAcceptances).where(eq(whatsappLinkedRiskAcceptances.orgId, o.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, o.orgId));
    await removeTestOrg(o);
  }
});

describe('switch', () => {
  it('reports availability and refuses every action when staff have not switched it on', async () => {
    expect((await json<{ available: boolean }>(org.call('GET', `${BASE}/availability`))).available).toBe(true);
    await switchOn(org.orgId, false);
    expect((await json<{ available: boolean }>(org.call('GET', `${BASE}/availability`))).available).toBe(false);
    const res = await org.call('POST', `${BASE}/risk-acceptance`, { noticeVersion: '2027-01-03' }, fresh());
    expect(res.status).toBe(403);
    await switchOn(org.orgId, true);
  });

  it('is off when the server does not run the process', async () => {
    vi.stubEnv('WHATSAPP_LINKED_ENABLED', '');
    expect((await json<{ available: boolean }>(org.call('GET', `${BASE}/availability`))).available).toBe(false);
    vi.stubEnv('WHATSAPP_LINKED_ENABLED', 'true');
  });
});

describe('pairing', () => {
  it('needs a current notice', async () => {
    const res = await org.call('POST', `${BASE}/risk-acceptance`, { noticeVersion: 'old' }, fresh());
    expect(res.status).toBe(400);
  });

  it('shows the QR code the process publishes, then connects', async () => {
    const res = await pair(org);
    expect(res.status).toBe(201);
    const { connectionId } = await json<{ connectionId: string }>(res);
    const keys = walKeys(org.orgId, connectionId);
    const store = linkedStore();
    expect(await store.get(keys.linkRequest)).not.toBeNull();

    const waiting = await json<{ status: string; qr?: string }>(org.call('GET', `${BASE}/pair/${connectionId}`));
    expect(waiting.status).toBe('linking');
    expect(waiting.qr).toBeUndefined();

    await store.set(keys.qr, 'qr-payload', 'EX', 60);
    const shown = await json<{ qr?: string }>(org.call('GET', `${BASE}/pair/${connectionId}`));
    expect(shown.qr).toBe('qr-payload');

    await getDb()
      .update(whatsappLinkedSessions)
      .set({ status: 'active' })
      .where(eq(whatsappLinkedSessions.connectionId, connectionId));
    const done = await json<{ status: string; qr?: string }>(org.call('GET', `${BASE}/pair/${connectionId}`));
    expect(done.status).toBe('active');
    expect(done.qr).toBeUndefined();
    await org.call('DELETE', `${BASE}/${connectionId}`);
  });

  it('asks for a phone number with the code method and rejects a bad one', async () => {
    expect((await pair(org, 'code', '12')).status).toBe(400);
    const ok = await pair(org, 'code', '+234 801 234 5678');
    expect(ok.status).toBe(201);
    await org.call('DELETE', `${BASE}/${(await json<{ connectionId: string }>(ok)).connectionId}`);
  });

  it('rejects an acceptance that belongs to someone else', async () => {
    const theirs = await json<{ acceptanceId: string }>(
      other.call('POST', `${BASE}/risk-acceptance`, { noticeVersion: '2027-01-03' }, fresh()),
    );
    const res = await org.call('POST', `${BASE}/pair`, { acceptanceId: theirs.acceptanceId, method: 'qr' }, fresh());
    expect(res.status).toBe(400);
  });
});

describe('groups, status and unlinking', () => {
  let connectionId = '';

  beforeAll(async () => {
    connectionId = (await json<{ connectionId: string }>(await pair(org))).connectionId;
    await getDb()
      .update(whatsappLinkedSessions)
      .set({ status: 'active' })
      .where(eq(whatsappLinkedSessions.connectionId, connectionId));
    await org.call('GET', `${BASE}/pair/${connectionId}`);
  });

  it('asks the process for the groups, then lists them once they arrive', async () => {
    const first = await json<{ loading: boolean }>(org.call('GET', `${BASE}/${connectionId}/targets`));
    expect(first.loading).toBe(true);
    const keys = walKeys(org.orgId, connectionId);
    expect(await linkedStore().get(keys.targetsRequest)).not.toBeNull();
    await linkedStore().set(
      keys.targets,
      JSON.stringify([{ jid: GROUP, kind: 'group', name: 'Partners', canPost: true }]),
      'EX',
      60,
    );
    const second = await json<{ loading: boolean; targets: { jid: string }[] }>(
      org.call('GET', `${BASE}/${connectionId}/targets`),
    );
    expect(second.loading).toBe(false);
    expect(second.targets[0]?.jid).toBe(GROUP);
  });

  it('says so when the process could not list the channels', async () => {
    await linkedStore().set(
      walKeys(org.orgId, connectionId).targets,
      JSON.stringify({
        targets: [{ jid: GROUP, kind: 'group', name: 'Partners', canPost: true }],
        channelsUnavailable: true,
      }),
      'EX',
      60,
    );
    const answer = await json<{ loading: boolean; channelsUnavailable: boolean; targets: { jid: string }[] }>(
      org.call('GET', `${BASE}/${connectionId}/targets`),
    );
    expect(answer).toMatchObject({ loading: false, channelsUnavailable: true });
    expect(answer.targets[0]?.jid).toBe(GROUP);
  });

  it('adds only groups from the list', async () => {
    const body = { env: 'test', audiences: ['Partners'], spaceId: org.spaceId };
    const bad = await org.call('POST', `${BASE}/${connectionId}/targets`, { ...body, jids: ['1@g.us'] }, fresh());
    expect(bad.status).toBe(201);
    expect((await json<{ channelIds: string[] }>(bad)).channelIds).toHaveLength(0);
    const good = await json<{ channelIds: string[] }>(
      org.call('POST', `${BASE}/${connectionId}/targets`, { ...body, jids: [GROUP] }, fresh()),
    );
    expect(good.channelIds).toHaveLength(1);
    const rows = await getDb()
      .select()
      .from(channels)
      .where(and(eq(channels.orgId, org.orgId), inArray(channels.id, good.channelIds)));
    expect(rows[0]?.externalId).toBe(GROUP);
  });

  it('says 409 when the list has expired', async () => {
    await linkedStore().del(walKeys(org.orgId, connectionId).targets);
    const res = await org.call(
      'POST',
      `${BASE}/${connectionId}/targets`,
      { env: 'test', audiences: ['Partners'], spaceId: org.spaceId, jids: [GROUP] },
      fresh(),
    );
    expect(res.status).toBe(409);
  });

  it('reports the status to any member, with no secret in it', async () => {
    const keys = walKeys(org.orgId, connectionId);
    await linkedStore().set(keys.daily(new Date().toISOString().slice(0, 10)), '7', 'EX', 60);
    const res = await viewer.call('GET', `${BASE}/${connectionId}/status`);
    expect(res.status).toBe(200);
    const text = JSON.stringify(await res.json());
    expect(text).toContain('"sentToday":7');
    expect(text).not.toMatch(/creds|secret|proxy/i);
  });

  it('keeps another organisation out', async () => {
    for (const [method, path] of [
      ['GET', `${BASE}/pair/${connectionId}`],
      ['GET', `${BASE}/${connectionId}/targets`],
      ['GET', `${BASE}/${connectionId}/status`],
      ['DELETE', `${BASE}/${connectionId}`],
    ] as const) {
      expect((await other.call(method, path)).status).toBe(404);
    }
    expect((await other.call('GET', `${BASE}/not-an-id/status`)).status).toBe(404);
  });

  it('lists the numbers and unlinks one', async () => {
    const list = await json<{ numbers: { id: string }[] }>(org.call('GET', `${BASE}/numbers`));
    expect(list.numbers.map((n) => n.id)).toContain(connectionId);
    expect((await org.call('DELETE', `${BASE}/${connectionId}`)).status).toBe(200);
    const [session] = await getDb()
      .select()
      .from(whatsappLinkedSessions)
      .where(eq(whatsappLinkedSessions.connectionId, connectionId));
    expect(session?.status).toBe('logged_out');
    expect((await org.call('DELETE', `${BASE}/${connectionId}`)).status).toBe(200);
  });
});

describe('review fixes', () => {
  it('lists a number whose session went active before the screen noticed, and keeps it off the official list', async () => {
    const { connectionId } = await json<{ connectionId: string }>(await pair(org));
    await getDb()
      .update(whatsappLinkedSessions)
      .set({ status: 'active' })
      .where(eq(whatsappLinkedSessions.connectionId, connectionId));
    const list = await json<{ numbers: { id: string; status: string }[] }>(org.call('GET', `${BASE}/numbers`));
    expect(list.numbers.find((n) => n.id === connectionId)?.status).toBe('active');
    const [conn] = await getDb().select().from(platformConnections).where(eq(platformConnections.id, connectionId));
    expect(conn?.status).toBe('active');
    const official = await json<{ connections: { id: string }[] }>(
      org.call('GET', '/api/connectors/whatsapp/connections'),
    );
    expect(official.connections.map((c) => c.id)).not.toContain(connectionId);

    const refused = await org.call(
      'POST',
      `${BASE}/pair`,
      {
        acceptanceId: (
          await json<{ acceptanceId: string }>(
            org.call('POST', `${BASE}/risk-acceptance`, { noticeVersion: '2027-01-03' }, fresh()),
          )
        ).acceptanceId,
        method: 'qr',
        connectionId,
      },
      fresh(),
    );
    expect(refused.status).toBe(404);

    await linkedStore().set(
      walKeys(org.orgId, connectionId).targets,
      JSON.stringify([{ jid: GROUP, kind: 'group', name: 'G', canPost: true }]),
      'EX',
      60,
    );
    expect((await org.call('DELETE', `${BASE}/${connectionId}`)).status).toBe(200);
    expect(await linkedStore().get(walKeys(org.orgId, connectionId).targets)).toBeNull();
    const after = await org.call(
      'POST',
      `${BASE}/${connectionId}/targets`,
      { env: 'test', audiences: ['G'], spaceId: org.spaceId, jids: [GROUP] },
      fresh(),
    );
    expect(after.status).toBe(404);
  });

  it('will not add groups while the phone is not linked', async () => {
    const { connectionId } = await json<{ connectionId: string }>(await pair(org));
    await linkedStore().set(
      walKeys(org.orgId, connectionId).targets,
      JSON.stringify([{ jid: GROUP, kind: 'group', name: 'G', canPost: true }]),
      'EX',
      60,
    );
    const res = await org.call(
      'POST',
      `${BASE}/${connectionId}/targets`,
      { env: 'test', audiences: ['G'], spaceId: org.spaceId, jids: [GROUP] },
      fresh(),
    );
    expect(res.status).toBe(409);
    await org.call('DELETE', `${BASE}/${connectionId}`);
  });

  it('will not let an acceptance that belongs to one phone start another', async () => {
    const accepted = await json<{ acceptanceId: string }>(
      org.call('POST', `${BASE}/risk-acceptance`, { noticeVersion: '2027-01-03' }, fresh()),
    );
    const first = await json<{ connectionId: string }>(
      org.call('POST', `${BASE}/pair`, { acceptanceId: accepted.acceptanceId, method: 'qr' }, fresh()),
    );
    const again = await org.call(
      'POST',
      `${BASE}/pair`,
      { acceptanceId: accepted.acceptanceId, method: 'qr' },
      fresh(),
    );
    expect(again.status).toBe(400);
    await org.call('DELETE', `${BASE}/${first.connectionId}`);
  });
});

describe('who may call', () => {
  it('lets a Viewer read the list but not link or unlink', async () => {
    expect((await viewer.call('GET', `${BASE}/numbers`)).status).toBe(200);
    expect(
      (await viewer.call('POST', `${BASE}/risk-acceptance`, { noticeVersion: '2027-01-03' }, fresh())).status,
    ).toBe(403);
    expect((await viewer.call('DELETE', `${BASE}/${crypto.randomUUID()}`)).status).toBe(403);
  });
});
