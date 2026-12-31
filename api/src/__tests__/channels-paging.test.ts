/**
 * The channels list is read one page at a time, in name order, with search, Audience, Platform and Status filters on the
 * server, a score for each row, and a health summary per platform. Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channelAudiences, channelHealth, channels, platformConnections } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

type Row = {
  id: string;
  name: string;
  platform: string;
  score?: number;
  audiences: { id: string }[];
  healthStatus: string;
};
type Page = { channels: Row[]; nextCursor: string | null; total?: number };

let org: TestOrg;
let other: TestOrg;
let audienceId = '';

async function read(query: string): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `/api/channels?spaceId=${org.spaceId}&${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

beforeAll(async () => {
  org = await signUpTestOrg('ch-paging');
  other = await signUpTestOrg('ch-paging-other');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'NubiaPay', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const made = await db
    .insert(channels)
    .values(
      Array.from({ length: 12 }, (_, i) => ({
        orgId: org.orgId,
        platformConnectionId: conn!.id,
        platform: i % 2 === 0 ? 'slack' : 'telegram',
        externalId: `ext-${i}`,
        name: i === 3 ? '50%-off' : `Channel ${String(i).padStart(2, '0')}`,
      })),
    )
    .returning({ id: channels.id, name: channels.name });
  audienceId = await testAudienceId(org.orgId, 'Exchanges');
  const ordered = [...made].sort((a, b) => a.name.localeCompare(b.name));
  await db.insert(channelAudiences).values(ordered.slice(0, 3).map((c) => ({ channelId: c.id, audienceId })));
  await db
    .insert(channelHealth)
    .values([
      ...ordered.slice(0, 2).map((c) => ({ channelId: c.id, status: 'disconnected', lastCheckedAt: new Date() })),
      ...ordered.slice(5, 6).map((c) => ({ channelId: c.id, status: 'pending', lastCheckedAt: new Date() })),
    ]);
}, 60_000);

afterAll(async () => {
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/channels paging', () => {
  it('returns the first page with a total, health and audiences, and no score before any send', async () => {
    const { status, body } = await read('limit=5');
    expect(status).toBe(200);
    expect(body.channels).toHaveLength(5);
    expect(body.total).toBe(12);
    expect(body.nextCursor).toBeTruthy();
    expect(body.channels[0]).toMatchObject({ healthStatus: 'disconnected' });
    expect(body.channels[0]?.score).toBeUndefined();
    expect(body.channels[0]?.audiences).toHaveLength(1);
  });

  it('walks every channel once, in name order', async () => {
    const seen: Row[] = [];
    let cursor: string | null = null;
    do {
      const { body }: { body: Page } = await read(`limit=5${cursor ? `&cursor=${cursor}` : ''}`);
      if (cursor) expect(body.total).toBeUndefined();
      seen.push(...body.channels);
      cursor = body.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(12);
    expect(new Set(seen.map((r) => r.id)).size).toBe(12);
    const names = seen.map((r) => r.name.toLowerCase());
    expect(names).toEqual([...names].sort());
  });

  it('filters by platform, audience and status on the server', async () => {
    expect((await read('platform=telegram')).body.total).toBe(6);
    expect((await read(`audienceId=${audienceId}`)).body.total).toBe(3);
    expect((await read('status=disconnected')).body.total).toBe(2);
    expect((await read('status=connected')).body.total).toBe(10); // includes one still being checked
    expect((await read(`platform=slack&audienceId=${audienceId}&status=disconnected`)).body.total).toBeLessThanOrEqual(
      2,
    );
  });

  it('searches the name, the workspace and the platform, and treats % as plain text', async () => {
    expect((await read('q=Channel 1')).body.total).toBe(2);
    expect((await read('q=nubiapay')).body.total).toBe(12);
    expect((await read('q=50%25')).body.channels.map((r) => r.name)).toEqual(['50%-off']);
  });

  it('refuses a cursor it cannot read, a limit out of range and an unknown status', async () => {
    expect((await read('cursor=nonsense')).status).toBe(400);
    expect((await read('limit=101')).status).toBe(400);
    expect((await read('status=gone')).status).toBe(400);
  });

  it('answers not found for a Space of another organisation, and shows nothing of this one to it', async () => {
    expect((await org.call('GET', `/api/channels?spaceId=${other.spaceId}`)).status).toBe(404);
    const theirs = await other.call('GET', '/api/channels');
    expect(((await theirs.json()) as Page).total).toBe(0);
  });

  it('summarises health per platform', async () => {
    const res = await org.call('GET', `/api/channels/health-summary?spaceId=${org.spaceId}`);
    const body = (await res.json()) as { platforms: { platform: string; total: number; disconnected: number }[] };
    expect(body.platforms).toEqual([
      { platform: 'slack', total: 6, disconnected: expect.any(Number) },
      { platform: 'telegram', total: 6, disconnected: expect.any(Number) },
    ]);
    expect(body.platforms.reduce((sum, p) => sum + p.disconnected, 0)).toBe(2);
  });
});
