import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { getDb } from '../database.js';
import { platformConnections } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let sharedId = '';
let ownId = '';
const NOBODY = '00000000-0000-4000-8000-000000000000';
const put = (id: string, show: unknown) => org.call('PUT', `/api/connections/${id}/name-line`, { show });
const listed = async () => {
  const res = await org.call('GET', '/api/connections?platform=telegram');
  return ((await res.json()) as { connections: { id: string; showNameLine: boolean }[] }).connections;
};

beforeAll(async () => {
  org = await signUpTestOrg('name-line');
  const rows = await getDb()
    .insert(platformConnections)
    .values([
      { orgId: org.orgId, platform: 'telegram', name: 'ChannelOps', status: 'active', meta: { sharedBot: true } },
      {
        orgId: org.orgId,
        platform: 'telegram',
        name: '@own',
        status: 'active',
        meta: { sharedBot: false, token: 'x' },
      },
    ])
    .returning({ id: platformConnections.id, name: platformConnections.name });
  sharedId = rows.find((r) => r.name === 'ChannelOps')!.id;
  ownId = rows.find((r) => r.name === '@own')!.id;
}, 60_000);

afterAll(async () => {
  await getDb().delete(platformConnections).where(eq(platformConnections.orgId, org.orgId));
  await removeTestOrg(org);
}, 60_000);

describe('the shared bot name line setting', () => {
  it('is off until someone turns it on, and can be turned off again', async () => {
    expect((await listed()).find((c) => c.id === sharedId)?.showNameLine).toBe(false);
    expect((await put(sharedId, true)).status).toBe(200);
    expect((await listed()).find((c) => c.id === sharedId)?.showNameLine).toBe(true);
    expect((await put(sharedId, false)).status).toBe(200);
    expect((await listed()).find((c) => c.id === sharedId)?.showNameLine).toBe(false);
  });

  it('is only for the shared ChannelOps bot', async () => {
    const res = await put(ownId, false);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('Only the shared ChannelOps bot has this setting.');
  });

  it('answers 404 for a bot that is not the organisation’s, and 400 for a bad value', async () => {
    expect((await put(NOBODY, false)).status).toBe(404);
    expect((await put(sharedId, 'no')).status).toBe(400);
  });

  it('is refused for a Space Operator', async () => {
    const op = await addTestMember(org, 'name-line-op', 'space_operator');
    try {
      const res = await op.call('PUT', `/api/connections/${sharedId}/name-line`, { show: false });
      expect(res.status).toBe(403);
    } finally {
      await op.remove();
    }
  });
});
