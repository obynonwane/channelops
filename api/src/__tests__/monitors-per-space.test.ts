import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation(function MockQueue() {
    return { add: vi.fn().mockResolvedValue({ id: 'job' }), close: vi.fn() };
  }),
  Worker: vi.fn().mockImplementation(function MockWorker() {
    return { close: vi.fn() };
  }),
  QueueEvents: vi.fn().mockImplementation(function MockQueueEvents() {
    return { close: vi.fn() };
  }),
}));

import { getDb } from '../database.js';
import {
  channelSpaceAssignments,
  channels,
  endpointMonitors,
  partners,
  platformConnections,
  spaces,
  spaceMembers,
} from '../db/index.js';
import {
  addTestMember,
  createTestPartner,
  removeTestOrg,
  signUpTestOrg,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

type Monitor = { id: string; name: string; spaceId: string };

let owner: TestOrg;
let adminA: TestMember;
let operatorA: TestMember;
let spaceA: string;
let spaceB: string;
let partnerA: string;
let partnerB: string;
let channelA: string;
let channelB: string;

const make = (caller: TestOrg | TestMember, body: Record<string, unknown>) =>
  caller.call('POST', '/api/endpoint-monitors', { url: 'https://example.com/health', ...body });
const namesIn = async (caller: TestOrg | TestMember, spaceId?: string) => {
  const res = await caller.call('GET', `/api/endpoint-monitors${spaceId ? `?spaceId=${spaceId}` : ''}`);
  return ((await res.json()) as { monitors: Monitor[] }).monitors.map((m) => m.name).sort();
};
const idOf = async (name: string) =>
  (await getDb().query.endpointMonitors.findFirst({ where: eq(endpointMonitors.name, name) }))!.id;

beforeAll(async () => {
  owner = await signUpTestOrg('mon-space');
  spaceA = owner.spaceId;
  const db = getDb();
  const [b] = await db
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await db
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  adminA = await addTestMember(owner, 'mon-space-ad', 'space_admin');
  operatorA = await addTestMember(owner, 'mon-space-op', 'space_operator');
  partnerA = await createTestPartner(owner);
  partnerB = await createTestPartner({ orgId: owner.orgId, spaceId: spaceB });
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: owner.orgId, platform: 'slack', name: 'Ws', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const channelIn = async (name: string, spaceId: string) => {
    const [ch] = await db
      .insert(channels)
      .values({ orgId: owner.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: name, name })
      .returning({ id: channels.id });
    await db.insert(channelSpaceAssignments).values({ channelId: ch!.id, spaceId, assignedBy: owner.userId });
    return ch!.id;
  };
  channelA = await channelIn('chan-a', spaceA);
  channelB = await channelIn('chan-b', spaceB);
}, 120_000);

afterAll(async () => {
  const db = getDb();
  await db.delete(endpointMonitors).where(eq(endpointMonitors.orgId, owner.orgId));
  await db.delete(channelSpaceAssignments).where(inArray(channelSpaceAssignments.channelId, [channelA, channelB]));
  await db.delete(channels).where(eq(channels.orgId, owner.orgId));
  await db.delete(platformConnections).where(eq(platformConnections.orgId, owner.orgId));
  await db.delete(partners).where(eq(partners.orgId, owner.orgId));
  await adminA.remove();
  await operatorA.remove();
  await removeTestOrg(owner);
}, 60_000);

describe('endpoint monitors are kept per Space', () => {
  it('saves in the Space asked for, and by default in the oldest Space for an Org Owner', async () => {
    const inB = await make(owner, { name: 'In B', spaceId: spaceB });
    expect(inB.status).toBe(201);
    expect(((await inB.json()) as { monitor: Monitor }).monitor.spaceId).toBe(spaceB);
    const dflt = await make(owner, { name: 'Default' });
    expect(((await dflt.json()) as { monitor: Monitor }).monitor.spaceId).toBe(spaceA);
  });

  it('lists only the monitors of the Space asked for', async () => {
    expect(await namesIn(owner, spaceA)).toEqual(['Default']);
    expect(await namesIn(owner, spaceB)).toEqual(['In B']);
  });

  it('lets a Space Admin manage monitors of their Space only, and keeps others out', async () => {
    expect((await make(adminA, { name: 'By admin', spaceId: spaceA })).status).toBe(201);
    expect((await make(adminA, { name: 'Elsewhere', spaceId: spaceB })).status).toBe(404);
    expect((await adminA.call('GET', `/api/endpoint-monitors?spaceId=${spaceB}`)).status).toBe(404);
    expect((await make(operatorA, { name: 'By operator', spaceId: spaceA })).status).toBe(403);
    expect((await operatorA.call('GET', `/api/endpoint-monitors?spaceId=${spaceA}`)).status).toBe(403);
  });

  it('answers 404 for a monitor of a Space the caller cannot see, on every id route', async () => {
    const inB = await idOf('In B');
    for (const [method, path] of [
      ['GET', `/api/endpoint-monitors/${inB}`],
      ['POST', `/api/endpoint-monitors/${inB}/pause`],
      ['DELETE', `/api/endpoint-monitors/${inB}`],
      ['GET', `/api/monitors/${inB}/rules`],
      ['GET', `/api/monitors/${inB}/partner-mappings`],
    ] as const) {
      expect((await adminA.call(method, path)).status, `${method} ${path}`).toBe(404);
    }
  });

  it('refuses a partner or alert channel of another Space', async () => {
    expect((await make(owner, { name: 'Bad partner', spaceId: spaceA, partnerId: partnerB })).status).toBe(404);
    expect((await make(owner, { name: 'Bad channel', spaceId: spaceA, alertChannelIds: [channelB] })).status).toBe(404);
    expect(
      (await make(owner, { name: 'Good', spaceId: spaceA, partnerId: partnerA, alertChannelIds: [channelA] })).status,
    ).toBe(201);
  });

  it('refuses a mapping or a rule destination naming another Space’s partner or channel', async () => {
    const id = await idOf('Good');
    const badMap = await owner.call('POST', `/api/monitors/${id}/partner-mappings`, {
      arrayPath: 'items',
      idField: 'id',
      fieldValue: 'x',
      partnerId: partnerB,
    });
    expect(badMap.status).toBe(404);
    const okMap = await owner.call('POST', `/api/monitors/${id}/partner-mappings`, {
      arrayPath: 'items',
      idField: 'id',
      fieldValue: 'x',
      partnerId: partnerA,
    });
    expect(okMap.status).toBe(201);
    const rule = (destination: object) => ({
      name: 'Rule',
      conditions: [{ field: 'status_code', operator: 'eq', value: '500' }],
      destinations: [destination],
    });
    const badRule = await owner.call(
      'POST',
      `/api/monitors/${id}/rules`,
      rule({ type: 'announce_partner', config: { partnerId: partnerB } }),
    );
    expect(badRule.status).toBe(400);
    const badChannel = await owner.call(
      'POST',
      `/api/monitors/${id}/rules`,
      rule({ type: 'announce_channel', config: { channelId: channelB } }),
    );
    expect(badChannel.status).toBe(400);
    const okRule = await owner.call(
      'POST',
      `/api/monitors/${id}/rules`,
      rule({ type: 'announce_partner', config: { partnerId: partnerA } }),
    );
    expect(okRule.status).toBe(201);
    const created = ((await okRule.json()) as { rule: { spaceId: string } }).rule;
    expect(created.spaceId).toBe(spaceA);
  });
});
