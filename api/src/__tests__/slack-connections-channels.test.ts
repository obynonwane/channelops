/** GET /api/connectors/slack/connections lists each connection's channels with their health. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channels, channelHealth, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('slackchans');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Workspace', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  for (const name of ['working', 'gone']) {
    const [ch] = await db
      .insert(channels)
      .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: `C-${name}`, name })
      .returning({ id: channels.id });
    if (name === 'gone') {
      await db
        .insert(channelHealth)
        .values({ channelId: ch!.id, status: 'disconnected', disconnectedAt: new Date('2026-12-01T10:00:00Z') });
    }
  }
}, 30_000);

afterAll(() => removeTestOrg(org));

describe('GET /api/connectors/slack/connections', () => {
  it('returns each channel with its health, reading connected when nothing was checked', async () => {
    const res = await org.call('GET', '/api/connectors/slack/connections');
    const { connections } = (await res.json()) as {
      connections: { channels: { name: string; healthStatus: string; disconnectedAt: string | null }[] }[];
    };
    const list = connections[0]!.channels;
    const by = (name: string) => list.find((c) => c.name === name)!;
    expect(by('working')).toMatchObject({ healthStatus: 'connected', disconnectedAt: null });
    expect(by('gone')).toMatchObject({ healthStatus: 'disconnected', disconnectedAt: '2026-12-01T10:00:00.000Z' });
  });
});
