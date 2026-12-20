/** The channels list says which workspace each channel belongs to. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;

type Listed = { name: string; workspaceName?: string | null };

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
});
