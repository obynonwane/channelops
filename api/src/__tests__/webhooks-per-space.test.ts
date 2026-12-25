import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';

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
import { outboundWebhooks, spaces, spaceMembers } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

type Hook = { id: string; name: string; spaceId: string };

let owner: TestOrg;
let adminA: TestMember;
let operatorA: TestMember;
let spaceA: string;
let spaceB: string;

const make = (caller: TestOrg | TestMember, body: Record<string, unknown>) =>
  caller.call('POST', '/api/webhooks', { url: 'https://example.com/hook', events: ['announcement.sent'], ...body });
const namesIn = async (caller: TestOrg | TestMember, spaceId?: string) => {
  const res = await caller.call('GET', `/api/webhooks${spaceId ? `?spaceId=${spaceId}` : ''}`);
  return ((await res.json()) as { webhooks: Hook[] }).webhooks.map((w) => w.name).sort();
};

beforeAll(async () => {
  owner = await signUpTestOrg('wh-space');
  spaceA = owner.spaceId;
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  adminA = await addTestMember(owner, 'wh-space-ad', 'space_admin');
  operatorA = await addTestMember(owner, 'wh-space-op', 'space_operator');
});

afterAll(async () => {
  await getDb().delete(outboundWebhooks).where(eq(outboundWebhooks.orgId, owner.orgId));
  await adminA.remove();
  await operatorA.remove();
  await removeTestOrg(owner);
});

describe('webhooks are kept per Space', () => {
  it('saves in the Space asked for, and by default in the oldest Space for an Org Owner', async () => {
    const inB = await make(owner, { name: 'In B', spaceId: spaceB });
    expect(inB.status).toBe(201);
    expect(((await inB.json()) as { webhook: Hook }).webhook.spaceId).toBe(spaceB);
    const dflt = await make(owner, { name: 'Default' });
    expect(((await dflt.json()) as { webhook: Hook }).webhook.spaceId).toBe(spaceA);
  });

  it('lists only the webhooks of the Space asked for', async () => {
    expect(await namesIn(owner, spaceA)).toEqual(['Default']);
    expect(await namesIn(owner, spaceB)).toEqual(['In B']);
  });

  it('lets a Space Admin manage webhooks in their Space and no other', async () => {
    expect((await make(adminA, { name: 'By admin', spaceId: spaceA })).status).toBe(201);
    expect((await make(adminA, { name: 'Elsewhere', spaceId: spaceB })).status).toBe(404);
    expect(await namesIn(adminA, spaceA)).toEqual(['By admin', 'Default']);
    const res = await adminA.call('GET', `/api/webhooks?spaceId=${spaceB}`);
    expect(res.status).toBe(404);
  });

  it('keeps webhooks from a Space Operator, who may only look', async () => {
    expect((await make(operatorA, { name: 'By operator', spaceId: spaceA })).status).toBe(403);
    expect(await namesIn(operatorA, spaceA)).toEqual(['By admin', 'Default']);
  });

  it('answers 404 for a webhook of a Space the caller cannot see, and only a manager may delete', async () => {
    const list = await owner.call('GET', `/api/webhooks?spaceId=${spaceB}`);
    const inB = ((await list.json()) as { webhooks: Hook[] }).webhooks[0]!;
    expect((await adminA.call('DELETE', `/api/webhooks/${inB.id}`)).status).toBe(404);
    expect((await adminA.call('GET', `/api/webhooks/${inB.id}/deliveries`)).status).toBe(404);
    const inA = ((await (await owner.call('GET', `/api/webhooks?spaceId=${spaceA}`)).json()) as { webhooks: Hook[] })
      .webhooks[0]!;
    expect((await operatorA.call('DELETE', `/api/webhooks/${inA.id}`)).status).toBe(403);
    expect((await adminA.call('DELETE', `/api/webhooks/${inA.id}`)).status).toBe(200);
    expect((await owner.call('DELETE', `/api/webhooks/${inB.id}`)).status).toBe(200);
  });
});
