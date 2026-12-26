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
import { outboundWebhooks } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

type Page = { webhooks: { id: string; name: string }[]; nextCursor?: string | null };

let owner: TestOrg;

const page = async (query: string) => {
  const res = await owner.call('GET', `/api/webhooks?spaceId=${owner.spaceId}${query}`);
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
});
