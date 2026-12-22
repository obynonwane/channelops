/**
 * The reads behind the Send to picker: a searchable page of channels, a count and platform summary, recently used
 * channels and one channel per audience. Requires a live DATABASE_URL (throwaway organisations are created and removed).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcements,
  audiences,
  channelAudiences,
  channelSpaceAssignments,
  channels,
  deliveryLog,
  platformConnections,
  spaces,
} from '../db/index.js';
import {
  addTestMember,
  removeTestOrg,
  signUpTestOrg,
  testAudienceId,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let viewer: TestMember;
let secondSpaceId = '';
let validators = '';
let exchanges = '';
let connectionId = '';

type Page = {
  channels: { id: string; name: string; platform: string; audiences: { name: string }[] }[];
  total: number;
  nextCursor: string | null;
};

async function addChannel(
  where: TestOrg,
  name: string,
  opts: {
    platform?: string;
    env?: 'live' | 'test';
    audienceIds?: string[];
    spaceId?: string;
    removed?: boolean;
    connection?: string;
  } = {},
): Promise<string> {
  const db = getDb();
  const [row] = await db
    .insert(channels)
    .values({
      orgId: where.orgId,
      platformConnectionId: opts.connection ?? connectionId,
      platform: opts.platform ?? 'slack',
      externalId: `pick-${name}-${Math.random().toString(36).slice(2)}`,
      name,
      env: opts.env ?? 'live',
      ...(opts.removed && { removedAt: new Date() }),
    })
    .returning({ id: channels.id });
  await db
    .insert(channelSpaceAssignments)
    .values({ channelId: row!.id, spaceId: opts.spaceId ?? where.spaceId, assignedBy: where.userId });
  for (const audienceId of opts.audienceIds ?? [validators]) {
    await db.insert(channelAudiences).values({ channelId: row!.id, audienceId });
  }
  return row!.id;
}

async function sentTo(channelId: string, daysAgo: number, spaceId = org.spaceId) {
  const db = getDb();
  const [a] = await db
    .insert(announcements)
    .values({ orgId: org.orgId, spaceId, title: 'Past', source: 'x', createdBy: org.userId, status: 'sent' })
    .returning({ id: announcements.id });
  await db
    .insert(deliveryLog)
    .values({ announcementId: a!.id, channelId, status: 'sent', sentAt: new Date(Date.now() - daysAgo * 86_400_000) });
}

const pick = async (query: string, who: { call: TestOrg['call'] } = org) => {
  const res = await who.call('GET', `/api/channels/pick?spaceId=${org.spaceId}&${query}`);
  return { status: res.status, body: (await res.json()) as Page };
};
const names = (page: Page) => page.channels.map((c) => c.name);

beforeAll(async () => {
  org = await signUpTestOrg('picker');
  other = await signUpTestOrg('picker-other');
  viewer = await addTestMember(org, 'picker-viewer', 'space_viewer');
  const db = getDb();
  validators = await testAudienceId(org.orgId, 'Validators');
  exchanges = await testAudienceId(org.orgId, 'Exchanges');
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme workspace' })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
  const [second] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Second space', createdBy: org.userId })
    .returning({ id: spaces.id });
  secondSpaceId = second!.id;
}, 60_000);

afterAll(async () => {
  const db = getDb();
  const orgChannels = await db.query.channels.findMany({ where: eq(channels.orgId, org.orgId), columns: { id: true } });
  const ids = orgChannels.map((c) => c.id);
  if (ids.length > 0) {
    await db.delete(deliveryLog).where(inArray(deliveryLog.channelId, ids));
    await db.delete(channelAudiences).where(inArray(channelAudiences.channelId, ids));
  }
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(audiences).where(eq(audiences.orgId, org.orgId));
  await db.delete(spaces).where(eq(spaces.id, secondSpaceId));
  await viewer.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
}, 60_000);

describe('a page of channels', () => {
  it('pages by name without repeating or skipping a channel, and counts the whole list', async () => {
    for (let i = 1; i <= 25; i++) await addChannel(org, `page-${String(i).padStart(2, '0')}`);
    const first = await pick('q=page-&limit=10');
    expect(first.status).toBe(200);
    expect(first.body.total).toBe(25);
    expect(names(first.body)).toEqual(Array.from({ length: 10 }, (_, i) => `page-${String(i + 1).padStart(2, '0')}`));
    const second = await pick(`q=page-&limit=10&cursor=${encodeURIComponent(first.body.nextCursor ?? '')}`);
    expect(names(second.body)[0]).toBe('page-11');
    const third = await pick(`q=page-&limit=10&cursor=${encodeURIComponent(second.body.nextCursor ?? '')}`);
    expect(names(third.body)).toEqual(['page-21', 'page-22', 'page-23', 'page-24', 'page-25']);
    expect(third.body.nextCursor).toBeNull();
  });

  it('keeps paging stable when channels share a name', async () => {
    for (let i = 0; i < 6; i++) await addChannel(org, 'twin');
    const seen = new Set<string>();
    let cursor = '';
    for (let guard = 0; guard < 5; guard++) {
      const page = await pick(`q=twin&limit=4${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      for (const c of page.body.channels) seen.add(c.id);
      if (!page.body.nextCursor) break;
      cursor = page.body.nextCursor;
    }
    expect(seen.size).toBe(6);
  });

  it('searches by channel name, workspace name and platform, and treats % and _ as plain characters', async () => {
    await addChannel(org, 'ops 50% sale', { platform: 'telegram' });
    await addChannel(org, 'ops 50 sale');
    expect(names((await pick('q=50%25')).body)).toEqual(['ops 50% sale']);
    expect((await pick('q=acme')).body.total).toBeGreaterThan(0);
    expect(names((await pick('q=telegram')).body)).toContain('ops 50% sale');
    expect((await pick('q=zzz-nothing')).body.total).toBe(0);
  });

  it('filters by audience and platform, and the total follows the filters', async () => {
    await addChannel(org, 'filter-a', { audienceIds: [validators, exchanges], platform: 'discord' });
    await addChannel(org, 'filter-b', { audienceIds: [exchanges] });
    const byAudience = await pick(`q=filter-&audienceId=${exchanges}`);
    expect(names(byAudience.body)).toEqual(['filter-a', 'filter-b']);
    expect(byAudience.body.channels[0]?.audiences.map((a) => a.name)).toEqual(['Exchanges', 'Validators']);
    const both = await pick(`q=filter-&audienceId=${exchanges}&platform=discord`);
    expect(names(both.body)).toEqual(['filter-a']);
    expect(both.body.total).toBe(1);
  });

  it('keeps test and live channels apart and leaves out removed channels', async () => {
    await addChannel(org, 'env-live');
    await addChannel(org, 'env-test', { env: 'test' });
    await addChannel(org, 'env-gone', { removed: true });
    expect(names((await pick('q=env-')).body)).toEqual(['env-live']);
    expect(names((await pick('q=env-&env=test')).body)).toEqual(['env-test']);
  });

  it('never returns another organisation’s channels, and answers not found for a Space the person cannot see', async () => {
    const otherConn = await getDb()
      .insert(platformConnections)
      .values({ orgId: other.orgId, platform: 'slack', name: 'Other' })
      .returning({ id: platformConnections.id });
    await addChannel(other, 'foreign-secret', { audienceIds: [], connection: otherConn[0]!.id });
    expect((await pick('q=foreign')).body.total).toBe(0);
    expect((await other.call('GET', `/api/channels/pick?spaceId=${org.spaceId}`)).status).toBe(404);
    expect((await viewer.call('GET', `/api/channels/pick?spaceId=${secondSpaceId}`)).status).toBe(404);
    expect((await viewer.call('GET', `/api/channels/pick?spaceId=${org.spaceId}&q=page-&limit=1`)).status).toBe(200);
  });
});

describe('the page cursor', () => {
  it('pages through names with accents, upper case and long non-Latin names without repeating', async () => {
    const tricky = ['ΟΔΟΣ one', 'ΟΔΟΣ two', 'İstanbul a', 'İstanbul b', '渠'.repeat(130) + 'a', '渠'.repeat(130) + 'b'];
    for (const name of tricky) await addChannel(org, name);
    const seen: string[] = [];
    let cursor = '';
    for (let guard = 0; guard < 10; guard++) {
      const page = await pick(
        `q=${encodeURIComponent('ΟΔΟΣ')}&limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      );
      expect(page.status).toBe(200);
      seen.push(...page.body.channels.map((c) => c.id));
      if (!page.body.nextCursor) break;
      cursor = page.body.nextCursor;
    }
    expect(new Set(seen).size).toBe(seen.length);
    const long = await pick(`q=${'渠'.repeat(90)}&limit=1`);
    expect(long.body.nextCursor).not.toBeNull();
    const next = await pick(`q=${'渠'.repeat(90)}&limit=1&cursor=${encodeURIComponent(long.body.nextCursor ?? '')}`);
    expect(next.status).toBe(200);
  });

  it('answers a clear message when the cursor is not one it issued', async () => {
    const res = await org.call('GET', `/api/channels/pick?spaceId=${org.spaceId}&cursor=garbage`);
    expect(res.status).toBe(400);
  });
});

describe('the summary', () => {
  it('gives the live count and the platforms of a Space', async () => {
    const res = await org.call('GET', `/api/channels/summary?spaceId=${org.spaceId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      total: number;
      platforms: string[];
      audiences: { id: string; name: string; channelCount: number }[];
    };
    expect(body.total).toBeGreaterThan(30);
    expect(body.platforms).toEqual(expect.arrayContaining(['slack', 'telegram', 'discord']));
    const named = Object.fromEntries(body.audiences.map((a) => [a.name, a.channelCount]));
    expect(named['Exchanges']).toBe(2);
    expect(named['Validators']).toBeGreaterThan(named['Exchanges'] ?? 0);
    expect((await other.call('GET', `/api/channels/summary?spaceId=${org.spaceId}`)).status).toBe(404);
  });
});

describe('recently used channels', () => {
  it('lists this Space’s most recent sends in the last 30 days, newest first, up to 8', async () => {
    const fresh = await addChannel(org, 'recent-fresh');
    const older = await addChannel(org, 'recent-older');
    const stale = await addChannel(org, 'recent-stale');
    const elsewhere = await addChannel(org, 'recent-elsewhere', { spaceId: secondSpaceId });
    const gone = await addChannel(org, 'recent-gone');
    await sentTo(older, 5);
    await sentTo(fresh, 1);
    await sentTo(stale, 40);
    await sentTo(elsewhere, 1, secondSpaceId);
    await sentTo(gone, 2);
    await getDb().update(channels).set({ removedAt: new Date() }).where(eq(channels.id, gone));
    const res = await org.call('GET', `/api/channels/recent?spaceId=${org.spaceId}`);
    const list = ((await res.json()) as { channels: { name: string }[] }).channels.map((c) => c.name);
    expect(list.slice(0, 2)).toEqual(['recent-fresh', 'recent-older']);
    expect(list).not.toContain('recent-stale');
    expect(list).not.toContain('recent-elsewhere');
    expect(list).not.toContain('recent-gone');
    expect(list.length).toBeLessThanOrEqual(8);
  });

  it('answers not found for a Space the person cannot see', async () => {
    expect((await viewer.call('GET', `/api/channels/recent?spaceId=${secondSpaceId}`)).status).toBe(404);
  });
});

describe('one channel from each audience', () => {
  it('prefers a channel that covers several audiences', async () => {
    const solo = await testAudienceId(org.orgId, 'Solo');
    const both = await addChannel(org, 'oneof-both', { audienceIds: [solo, exchanges] });
    const res = await org.call('GET', `/api/channels/one-per-audience?spaceId=${org.spaceId}`);
    expect(res.status).toBe(200);
    const ids = ((await res.json()) as { channels: { id: string }[] }).channels.map((c) => c.id);
    expect(ids).toContain(both);
    expect(new Set(ids).size).toBe(ids.length);
    const x = await testAudienceId(org.orgId, 'RuleX');
    const y = await testAudienceId(org.orgId, 'RuleY');
    const z = await testAudienceId(org.orgId, 'RuleZ');
    const a = await addChannel(org, 'rule-a', { audienceIds: [x, y] });
    await addChannel(org, 'rule-b', { audienceIds: [x] });
    await addChannel(org, 'rule-c', { audienceIds: [y] });
    const d = await addChannel(org, 'rule-d', { audienceIds: [z] });
    const again = await org.call('GET', `/api/channels/one-per-audience?spaceId=${org.spaceId}`);
    const chosen = ((await again.json()) as { channels: { id: string }[] }).channels.map((c) => c.id);
    expect(chosen).toEqual(expect.arrayContaining([a, d]));
    expect(chosen).not.toContain(
      await getDb()
        .query.channels.findFirst({ where: eq(channels.name, 'rule-b') })
        .then((r) => r?.id),
    );
    expect((await other.call('GET', `/api/channels/one-per-audience?spaceId=${org.spaceId}`)).status).toBe(404);
  });
});
