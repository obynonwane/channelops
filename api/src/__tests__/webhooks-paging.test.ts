/**
 * The webhooks of a Space are read a page at a time. Requires a live DATABASE_URL.
 */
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
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

type Page = { webhooks: { id: string; name: string }[]; nextCursor?: string | null };

let owner: TestOrg;
let spaceB = '';

const page = async (query: string, spaceId = owner.spaceId) => {
  const res = await owner.call('GET', `/api/webhooks?spaceId=${spaceId}${query}`);
  return { status: res.status, body: (await res.json()) as Page };
};

beforeAll(async () => {
  owner = await signUpTestOrg('wh-paging');
  for (const name of ['one', 'two', 'three']) {
    const res = await owner.call('POST', '/api/webhooks', {
      name,
      url: 'https://example.com/hook',
      events: ['announcement.sent'],
      spaceId: owner.spaceId,
    });
    if (res.status !== 201) throw new Error(`setup failed: ${res.status}`);
  }
  const [b] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await getDb()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  const other = await owner.call('POST', '/api/webhooks', {
    name: 'in-b',
    url: 'https://example.com/hook',
    events: ['announcement.sent'],
    spaceId: spaceB,
  });
  if (other.status !== 201) throw new Error(`setup failed: ${other.status}`);
});

afterAll(async () => {
  await getDb().delete(outboundWebhooks).where(eq(outboundWebhooks.orgId, owner.orgId));
  await removeTestOrg(owner);
});

describe('GET /api/webhooks', () => {
  it('gives one page with a cursor for the next, then the rest, oldest first', async () => {
    const first = await page('&limit=2');
    expect(first.body.webhooks.map((w) => w.name)).toEqual(['one', 'two']);
    expect(first.body.nextCursor).toBeTruthy();
    const second = await page(`&limit=2&cursor=${first.body.nextCursor}`);
    expect(second.body.webhooks.map((w) => w.name)).toEqual(['three']);
    expect(second.body.nextCursor).toBeNull();
  });

  it('refuses a cursor it cannot read', async () => {
    expect((await page('&cursor=not-a-cursor')).status).toBe(400);
  });

  it('stays inside the Space when given a cursor taken from another Space', async () => {
    const first = await page('&limit=1');
    const inB = await page(`&limit=10&cursor=${first.body.nextCursor}`, spaceB);
    expect(inB.body.webhooks.map((w) => w.name)).toEqual(['in-b']);
    const inA = await page(`&limit=10&cursor=${first.body.nextCursor}`);
    expect(inA.body.webhooks.map((w) => w.name)).toEqual(['two', 'three']);
  });
});
