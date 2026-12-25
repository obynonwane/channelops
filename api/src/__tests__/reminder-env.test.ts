/** A reminder goes to live channels or to test channels, never both (CLAUDE.md: test and production targets never cross). Needs DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import { eq } from 'drizzle-orm';
import { platformConnections, reminderConfigs } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn().mockResolvedValue({ id: 'job-1' }), remove: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let live: string;
let liveToo: string;
let test: string;

async function channel(connId: string, externalId: string, env: 'live' | 'test') {
  const audience = env === 'live' ? [await testAudienceId(org.orgId, 'Everyone')] : [];
  const row = await upsertChannel(
    getDb(),
    { orgId: org.orgId, platformConnectionId: connId, platform: 'slack', externalId, name: externalId, env },
    { audienceIds: audience },
  );
  return row.id;
}

const remind = (channelIds: string[]) =>
  org.call('POST', '/api/reminders', { spaceId: org.spaceId, title: 'Confirm', message: 'Please confirm', channelIds });

beforeAll(async () => {
  org = await signUpTestOrg('remenv');
  const [conn] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  live = await channel(conn!.id, 'L1', 'live');
  liveToo = await channel(conn!.id, 'L2', 'live');
  test = await channel(conn!.id, 'T1', 'test');
});

afterAll(async () => {
  await getDb().delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
  await removeTestOrg(org);
});

describe('a reminder and the test or live setting', () => {
  it('refuses a mix of live and test channels in plain words', async () => {
    const res = await remind([live, test]);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      'A reminder goes to live channels or to test channels, not both.',
    );
  });

  it('remembers whether it is live or test', async () => {
    const liveRes = await remind([live, liveToo]);
    expect(liveRes.status).toBe(201);
    expect(((await liveRes.json()) as { reminder: { env: string } }).reminder.env).toBe('live');
    const testRes = await remind([test]);
    expect(testRes.status).toBe(201);
    expect(((await testRes.json()) as { reminder: { env: string } }).reminder.env).toBe('test');
  });
});
