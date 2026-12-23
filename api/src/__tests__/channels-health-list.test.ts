/** GET /api/channels tells the web each channel's health. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { listConnectionChannelsPage } from '../repositories/connection-channels.js';
import { channels, channelHealth, channelSpaceAssignments, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
const ids: Record<string, string> = {};
let connectionId = '';

beforeAll(async () => {
  org = await signUpTestOrg('chhealth');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Workspace', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  connectionId = conn!.id;
  for (const name of ['fine', 'gone', 'unchecked']) {
    const [row] = await db
      .insert(channels)
      .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: `C-${name}`, name })
      .returning({ id: channels.id });
    ids[name] = row!.id;
    await db
      .insert(channelSpaceAssignments)
      .values({ channelId: row!.id, spaceId: org.spaceId, isPrimary: true, assignedBy: org.userId });
  }
  const disconnectedAt = new Date('2026-12-01T10:00:00Z');
  await db.insert(channelHealth).values([
    { channelId: ids['fine']!, status: 'connected', lastCheckedAt: new Date() },
    { channelId: ids['gone']!, status: 'disconnected', lastCheckedAt: new Date(), disconnectedAt },
  ]);
}, 30_000);

afterAll(() => removeTestOrg(org));

type Row = { id: string; healthStatus: string; disconnectedAt: string | null; lastCheckedAt: string | null };
const list = async (path: string) => ((await (await org.call('GET', path)).json()) as { channels: Row[] }).channels;

describe('GET /api/channels health', () => {
  it('returns each channel with its health, and reads connected when nothing has been checked yet', async () => {
    const rows = await list('/api/channels');
    const by = (name: string) => rows.find((r) => r.id === ids[name])!;
    expect(by('fine')).toMatchObject({ healthStatus: 'connected', disconnectedAt: null });
    expect(by('gone')).toMatchObject({ healthStatus: 'disconnected', disconnectedAt: '2026-12-01T10:00:00.000Z' });
    expect(by('unchecked')).toMatchObject({ healthStatus: 'connected', disconnectedAt: null, lastCheckedAt: null });
  });

  it('returns the same health when the list is filtered by space', async () => {
    const rows = await list(`/api/channels?spaceId=${org.spaceId}`);
    expect(rows.find((r) => r.id === ids['gone'])?.healthStatus).toBe('disconnected');
  });
});

describe('channel summaries on a connection', () => {
  it('carry each channel’s health so the integration cards can show it', async () => {
    const { rows } = await listConnectionChannelsPage(getDb(), org.orgId, connectionId, { limit: 50 });
    expect(rows.find((r) => r.id === ids['gone'])).toMatchObject({ healthStatus: 'disconnected' });
    expect(rows.find((r) => r.id === ids['fine'])).toMatchObject({ healthStatus: 'connected' });
    expect(rows.find((r) => r.id === ids['unchecked'])).toMatchObject({
      healthStatus: 'connected',
      disconnectedAt: null,
    });
  });
});
