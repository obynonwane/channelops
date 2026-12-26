import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { getDb } from '../database.js';
import { platformConnections } from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('managed-flag');
  await getDb()
    .insert(platformConnections)
    .values([
      {
        orgId: org.orgId,
        platform: 'slack',
        name: 'Made by us',
        status: 'pending',
        meta: { ownApp: true, managedByChannelOps: true },
      },
      { orgId: org.orgId, platform: 'slack', name: 'Their own', status: 'pending', meta: { ownApp: true } },
    ]);
}, 60_000);

afterAll(async () => {
  await getDb().delete(platformConnections).where(eq(platformConnections.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

describe('GET /api/connections', () => {
  it('says which apps the ChannelOps team set up, and never guesses for the rest', async () => {
    const res = await org.call('GET', '/api/connections?platform=slack');
    const { connections } = (await res.json()) as { connections: { name: string; managedByChannelOps: boolean }[] };
    expect(connections.find((c) => c.name === 'Made by us')?.managedByChannelOps).toBe(true);
    expect(connections.find((c) => c.name === 'Their own')?.managedByChannelOps).toBe(false);
  });
});
