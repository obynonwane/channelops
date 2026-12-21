/** A Space with no approval step sends on submit, and records the person who pressed send. Needs DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, platformConnections } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'job-1' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
vi.mock('../services/formatter.js', () => ({
  formatForPlatforms: vi.fn(async (_s: string, _t: string, platforms: string[]) =>
    platforms.map((platform) => ({ platform, payload: { text: 'x' } })),
  ),
}));

let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('directsend');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  await upsertChannel(
    db,
    { orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'C1', name: 'general' },
    { audienceIds: [await testAudienceId(org.orgId)] },
  );
}, 60_000);

afterAll(() => removeTestOrg(org));

describe('submitting in a Space with no approval step', () => {
  it('sends, and stores the person who sent it as the approver', async () => {
    const created = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Hi', source: 'Hi' });
    const id = ((await created.json()) as { announcement: { id: string } }).announcement.id;
    await org.call('POST', `/api/announcements/${id}/format`);

    const res = await org.call('POST', `/api/announcements/${id}/submit`, { force: true });

    expect(res.status).toBe(200);
    expect(((await res.json()) as { status: string }).status).toBe('sending');
    const row = await getDb().query.announcements.findFirst({ where: eq(announcements.id, id) });
    expect(row?.approvedBy).toBe(org.userId);
  });
});
