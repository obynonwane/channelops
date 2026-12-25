/**
 * A connection's channels are read as a count and a first few on the Platforms page, and in batches by the services.
 * Requires a live DATABASE_URL.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { findAddedExternalIds } from '../repositories/connection-channels.js';
import { channelIdsOfConnection, externalIdsOfConnection } from '../services/connection-channels.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

type Row = { id: string; name: string; env: string; healthStatus: string };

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
