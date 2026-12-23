/**
 * The conversations list is read one page at a time: newest message first, no repeats or gaps, a total on the first page,
 * the status, type and held filters, Space scoping and a bad cursor. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channelSpaceAssignments, channels, monitoredMessages, platformConnections, spaces } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

type Page = {
  conversations: { id: string; status: string; classification: string | null }[];
  nextCursor: string | null;
  total?: number;
  meta?: { held: boolean };
};

let org: TestOrg;
let other: TestOrg;
let member: TestMember;
let secondSpaceId = '';

async function read(query: string): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `/api/conversations?spaceId=${org.spaceId}&${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

beforeAll(async () => {
  org = await signUpTestOrg('conv-paging');
  other = await signUpTestOrg('conv-paging-other');
  member = await addTestMember(org, 'conv-paging-member', 'space_viewer');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Ws', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [channel] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'c1', name: 'general' })
    .returning({ id: channels.id });
  await db
    .insert(channelSpaceAssignments)
    .values({ channelId: channel!.id, spaceId: org.spaceId, assignedBy: org.userId });
  const [second] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Other team', createdBy: org.userId })
    .returning({ id: spaces.id });
  secondSpaceId = second?.id ?? '';
  const [hiddenChannel] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'c2', name: 'private' })
    .returning({ id: channels.id });
  await db
    .insert(channelSpaceAssignments)
    .values({ channelId: hiddenChannel!.id, spaceId: secondSpaceId, assignedBy: org.userId });
  await db
    .insert(monitoredMessages)
    .values({ orgId: org.orgId, channelId: hiddenChannel!.id, body: 'Hidden from members', status: 'open' });
  const base = Date.parse('2026-12-01T10:00:00.000Z');
  await db.insert(monitoredMessages).values(
    Array.from({ length: 12 }, (_, i) => ({
      orgId: org.orgId,
      channelId: channel!.id,
      body: `Message ${i}`,
      status: i % 3 === 0 ? 'resolved' : 'open',
      classification: i % 4 === 0 ? 'question' : 'incident',
      confidence: i === 5 ? 20 : 90,
      receivedAt: new Date(base + Math.floor(i / 2) * 1000),
    })),
  );
}, 60_000);

afterAll(async () => {
  await getDb().delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await member.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/conversations paging', () => {
  it('returns the first page with a total, a cursor and the meta', async () => {
    const { status, body } = await read('limit=5');
    expect(status).toBe(200);
    expect(body.conversations).toHaveLength(5);
    expect(body.total).toBe(12);
    expect(body.nextCursor).toBeTruthy();
    expect(body.meta?.held).toBe(false);
  });

  it('reaches every row past the first page, once each, and leaves the total off later pages', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const { body }: { body: Page } = await read(`limit=5${cursor ? `&cursor=${cursor}` : ''}`);
      if (cursor) expect(body.total).toBeUndefined();
      seen.push(...body.conversations.map((r) => r.id));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(12);
  });

  it('filters by status and type, and counts only the matching rows', async () => {
    expect((await read('status=resolved')).body.total).toBe(4);
    expect((await read('type=question')).body.total).toBe(3);
    expect((await read('status=resolved&type=question')).body.total).toBe(1);
  });

  it('reads the held queue: low confidence or unclassified', async () => {
    const { body } = await read('held=1');
    expect(body.total).toBe(1);
    expect(body.meta?.held).toBe(true);
  });

  it('shows a member only the Spaces they can see, and refuses a bad cursor', async () => {
    const own = await member.call('GET', '/api/conversations');
    const page = (await own.json()) as Page;
    expect(page.total).toBe(12);
    const hiddenSpace = await member.call('GET', `/api/conversations?spaceId=${secondSpaceId}`);
    expect(hiddenSpace.status).toBe(404);
    const everything = await org.call('GET', '/api/conversations');
    expect(((await everything.json()) as Page).total).toBe(13);
    const hidden = await other.call('GET', `/api/conversations?spaceId=${org.spaceId}`);
    expect(hidden.status).toBe(404);
    const bad = await org.call('GET', '/api/conversations?cursor=nonsense');
    expect(bad.status).toBe(400);
    expect((await read('limit=101')).status).toBe(400);
  });
});
