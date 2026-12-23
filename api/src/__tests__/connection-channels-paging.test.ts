/**
 * A connection's channels are read as a count and a first few on the Platforms page, then one page at a time with
 * search ("Show all"). Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { findAddedExternalIds } from '../repositories/connection-channels.js';
import { channelIdsOfConnection, externalIdsOfConnection } from '../services/connection-channels.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type Row = { id: string; name: string; env: string; healthStatus: string };
type Page = { channels: Row[]; nextCursor: string | null; total?: number };

let org: TestOrg;
let other: TestOrg;
let slackId = '';
let telegramId = '';
let bigId = '';
let otherConnectionId = '';

const names = Array.from({ length: 12 }, (_, i) => (i === 4 ? 'a%b-team' : `team-${String(i).padStart(2, '0')}`));

async function connection(owner: TestOrg, platform: 'slack' | 'telegram', name: string) {
  const [row] = await getDb()
    .insert(platformConnections)
    .values({ orgId: owner.orgId, platform, name, status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  return row!.id;
}

async function addChannels(
  owner: TestOrg,
  connectionId: string,
  platform: 'slack' | 'telegram',
  prefix: string,
  list: string[],
) {
  await getDb()
    .insert(channels)
    .values(
      list.map((name, i) => ({
        orgId: owner.orgId,
        platformConnectionId: connectionId,
        platform,
        externalId: `${prefix}-${String(i).padStart(4, '0')}`,
        name,
      })),
    );
}

async function read(id: string, query: string, platform = 'slack'): Promise<{ status: number; body: Page }> {
  const res = await org.call('GET', `/api/connectors/${platform}/connections/${id}/connected-channels?${query}`);
  return { status: res.status, body: (await res.json()) as Page };
}

beforeAll(async () => {
  org = await signUpTestOrg('conn-paging');
  other = await signUpTestOrg('conn-paging-other');
  slackId = await connection(org, 'slack', 'Workspace');
  telegramId = await connection(org, 'telegram', 'Bot');
  bigId = await connection(org, 'slack', 'Big workspace');
  otherConnectionId = await connection(other, 'slack', 'Their workspace');
  await addChannels(org, slackId, 'slack', 'ext', names);
  await addChannels(org, telegramId, 'telegram', 'tg', ['group one', 'group two']);
  await addChannels(
    org,
    bigId,
    'slack',
    'big',
    Array.from({ length: 450 }, (_, i) => `big-${i}`),
  );
  await addChannels(other, otherConnectionId, 'slack', 'ext', ['not yours']);
  await getDb()
    .update(channels)
    .set({ removedAt: new Date() })
    .where(and(eq(channels.orgId, org.orgId), eq(channels.name, 'team-11')));
}, 60_000);

afterAll(async () => {
  await removeTestOrg(org);
  await removeTestOrg(other);
}, 60_000);

describe('GET /api/connectors/slack/connections', () => {
  it('gives each connection its channel count and only its first five channels', async () => {
    const res = await org.call('GET', '/api/connectors/slack/connections');
    const { connections } = (await res.json()) as {
      connections: { id: string; channelCount: number; channels: Row[] }[];
    };
    const mine = connections.find((c) => c.id === slackId)!;
    expect(mine.channelCount).toBe(11);
    expect(mine.channels.map((c) => c.name)).toEqual(['a%b-team', 'team-00', 'team-01', 'team-02', 'team-03']);
    expect(connections.find((c) => c.id === bigId)).toMatchObject({ channelCount: 450 });
    expect(connections.find((c) => c.id === bigId)!.channels).toHaveLength(5);
  });

  it('does the same for Telegram', async () => {
    const res = await org.call('GET', '/api/connectors/telegram/connections');
    const { connections } = (await res.json()) as { connections: { id: string; channelCount: number }[] };
    expect(connections.find((c) => c.id === telegramId)?.channelCount).toBe(2);
  });
});

describe('GET /api/connectors/<platform>/connections/:id/connected-channels', () => {
  it('reads a page and a total, then every channel once, in name order', async () => {
    const first = await read(slackId, 'limit=4');
    expect(first.status).toBe(200);
    expect(first.body.total).toBe(11);
    expect(first.body.channels).toHaveLength(4);
    const seen = [...first.body.channels];
    let cursor = first.body.nextCursor;
    while (cursor) {
      const next = await read(slackId, `limit=4&cursor=${encodeURIComponent(cursor)}`);
      expect(next.body.total).toBeUndefined();
      seen.push(...next.body.channels);
      cursor = next.body.nextCursor;
    }
    expect(seen.map((c) => c.name)).toEqual([
      'a%b-team',
      ...names.filter((n) => n.startsWith('team-') && n !== 'team-11'),
    ]);
    expect(new Set(seen.map((c) => c.id)).size).toBe(11);
  });

  it('searches by name over every channel and takes % literally', async () => {
    expect((await read(slackId, 'q=team-0')).body.channels).toHaveLength(9);
    expect((await read(slackId, `q=${encodeURIComponent('a%b')}`)).body.channels.map((c) => c.name)).toEqual([
      'a%b-team',
    ]);
    expect((await read(slackId, 'q=nothing-like-this')).body).toMatchObject({ channels: [], total: 0 });
  });

  it('carries each channel’s health and leaves removed channels out', async () => {
    const { body } = await read(slackId, 'limit=100');
    expect(body.channels.every((c) => c.healthStatus === 'connected')).toBe(true);
    expect(body.channels.some((c) => c.name === 'team-11')).toBe(false);
  });

  it('works for Telegram connections too', async () => {
    expect((await read(telegramId, '', 'telegram')).body.channels.map((c) => c.name)).toEqual([
      'group one',
      'group two',
    ]);
  });

  it('refuses a bad cursor and too many rows, and does not see another organisation’s connection', async () => {
    expect((await read(slackId, 'cursor=nonsense')).status).toBe(400);
    expect((await read(slackId, 'limit=101')).status).toBe(400);
    expect((await read(otherConnectionId, '')).status).toBe(404);
  });
});

describe('reading every channel of a connection in batches', () => {
  it('visits all 450 platform ids and all 450 channel ids', async () => {
    const db = getDb();
    const external = await externalIdsOfConnection(db, org.orgId, bigId);
    expect(external).toHaveLength(450);
    expect(new Set(external).size).toBe(450);
    expect(new Set(await channelIdsOfConnection(db, org.orgId, bigId)).size).toBe(450);
  });

  it('says which of the listed platform ids are already added, and only for this organisation', async () => {
    const db = getDb();
    expect((await findAddedExternalIds(db, org.orgId, slackId, ['ext-0000', 'ext-0999'])).sort()).toEqual(['ext-0000']);
    expect(await findAddedExternalIds(db, org.orgId, otherConnectionId, ['ext-0000'])).toEqual([]);
    expect(await findAddedExternalIds(db, org.orgId, slackId, [])).toEqual([]);
  });
});
