/** Recipients are checked again when an approver approves, and a PATCH without a mode keeps the stored one. Needs DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channelAudiences, platformConnections } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { signUpTestOrg, removeTestOrg, addTestMember, testAudienceId, type TestOrg } from './helpers/test-org.js';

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
let validators: string;
let channelId: string;

const draft = async () =>
  (
    (await (
      await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Hi', source: 'Hi' })
    ).json()) as {
      announcement: { id: string };
    }
  ).announcement.id;

beforeAll(async () => {
  org = await signUpTestOrg('recipapp');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  validators = await testAudienceId(org.orgId, 'Validators');
  channelId = (
    await upsertChannel(
      db,
      { orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'C1', name: 'general' },
      { audienceIds: [validators] },
    )
  ).id;
}, 60_000);

afterAll(() => removeTestOrg(org));

describe('approving after the audience emptied', () => {
  it('refuses, instead of sending to nobody', async () => {
    await org.call('PATCH', `/api/spaces/${org.spaceId}`, { approvalMode: true });
    const id = await draft();
    await org.call('PATCH', `/api/announcements/${id}`, { audienceMode: 'audiences', audienceIds: [validators] });
    await org.call('POST', `/api/announcements/${id}/format`);
    const submitted = await org.call('POST', `/api/announcements/${id}/submit`, { force: true });
    expect(((await submitted.json()) as { status: string }).status).toBe('pending_approval');

    await getDb().delete(channelAudiences).where(eq(channelAudiences.channelId, channelId));
    const approver = await addTestMember(org, 'recipapp-approver', 'space_admin');
    const res = await approver.call('POST', `/api/announcements/${id}/approve`, {});
    await approver.remove().catch(() => undefined);

    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('Choose who this goes to.');
  });
});

describe('editing the choice', () => {
  it('a list sent without a mode changes the stored mode’s list', async () => {
    const id = await draft();
    await org.call('PATCH', `/api/announcements/${id}`, { audienceMode: 'audiences', audienceIds: [] });
    await org.call('PATCH', `/api/announcements/${id}`, { audienceIds: [validators] });
    const r = (await (await org.call('GET', `/api/announcements/${id}/recipients`)).json()) as {
      mode: string;
      audienceIds: string[];
    };
    expect(r.mode).toBe('audiences');
    expect(r.audienceIds).toEqual([validators]);
  });

  it('previewing with nothing chosen says to choose, not to connect a channel', async () => {
    const id = await draft();
    await org.call('PATCH', `/api/announcements/${id}`, { audienceMode: 'channels', channelIds: [] });
    const res = await org.call('POST', `/api/announcements/${id}/format`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('Choose who this goes to.');
  });
});
