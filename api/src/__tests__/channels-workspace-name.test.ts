/** The channels list says which workspace each channel belongs to. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;

type Listed = { name: string; workspaceName?: string | null; score?: number };

beforeAll(async () => {
  org = await signUpTestOrg('wsname');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme Workspace', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  await db.insert(channels).values({
    orgId: org.orgId,
    platformConnectionId: conn!.id,
    platform: 'slack',
    externalId: 'CWS1',
    name: 'general',
  });
  const [bot] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'discord', name: 'Test Server', status: 'active', meta: { mode: 'bot' } })
    .returning({ id: platformConnections.id });
  const [hook] = await db
    .insert(platformConnections)
    .values({
      orgId: org.orgId,
      platform: 'discord',
      name: 'Captain Hook',
      status: 'active',
      meta: { mode: 'webhook' },
    })
    .returning({ id: platformConnections.id });
  await db.insert(channels).values([
    { orgId: org.orgId, platformConnectionId: bot!.id, platform: 'discord', externalId: 'D1', name: 'discord-bot' },
    { orgId: org.orgId, platformConnectionId: hook!.id, platform: 'discord', externalId: 'D2', name: 'discord-hook' },
  ]);
}, 60_000);

afterAll(() => removeTestOrg(org));

describe('GET /api/channels', () => {
  it('returns the workspace name of each channel', async () => {
    const res = await org.call('GET', '/api/channels');
    const { channels: rows } = (await res.json()) as { channels: Listed[] };
    expect(rows.find((r) => r.name === 'general')?.workspaceName).toBe('Acme Workspace');
  });

  it('returns it when listing one team', async () => {
    const res = await org.call('GET', `/api/channels?spaceId=${org.spaceId}`);
    const { channels: rows } = (await res.json()) as { channels: Listed[] };
    expect(rows.find((r) => r.name === 'general')?.workspaceName).toBe('Acme Workspace');
  });

  it('names the Discord server for a bot install, but not for a webhook, whose name is the webhook', async () => {
    const res = await org.call('GET', '/api/channels');
    const { channels: rows } = (await res.json()) as { channels: Listed[] };
    expect(rows.find((r) => r.name === 'discord-bot')?.workspaceName).toBe('Test Server');
    expect(rows.find((r) => r.name === 'discord-hook')?.workspaceName ?? null).toBeNull();
  });

  it('gives no score to a channel that has never been sent to', async () => {
    const res = await org.call('GET', '/api/channels');
    const { channels: rows } = (await res.json()) as { channels: Listed[] };
    expect(rows.find((r) => r.name === 'general')?.score).toBeUndefined();
  });
});
