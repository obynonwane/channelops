/** Stop sending and Edit on a scheduled announcement. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcementAcks,
  announcements,
  approvalVotes,
  auditLog,
  channels,
  creditHolds,
  deliveryLog,
  platformConnections,
} from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const remove = vi.fn();
const getJob = vi.fn();
const getDelayed = vi.fn();
vi.mock('../queues.js', () => ({
  announcementQueue: {
    add: vi.fn(),
    getJob: (...args: unknown[]) => getJob(...args),
    getDelayed: (...args: unknown[]) => getDelayed(...args),
  },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let other: TestOrg;
let viewer: TestMember;
let channelId = '';
const sendAt = new Date(Date.now() + 3 * 3_600_000);

async function scheduled(title: string, status = 'scheduled') {
  const res = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title, source: 'Body' });
  const id = ((await res.json()) as { announcement: { id: string } }).announcement.id;
  const db = getDb();
  await db.update(announcements).set({ status, sendAt }).where(eq(announcements.id, id));
  await db.insert(deliveryLog).values({ announcementId: id, channelId });
  await db.insert(announcementAcks).values({ announcementId: id, channelId, channelLabel: 'General' });
  await db.insert(approvalVotes).values({ announcementId: id, approverId: org.userId, vote: 'approved' });
  await db.insert(creditHolds).values({
    orgId: org.orgId,
    announcementId: id,
    userId: org.userId,
    creditType: 'email',
    amount: 3,
  });
  return id;
}

const state = async (id: string) => {
  const db = getDb();
  const [row] = await db.select().from(announcements).where(eq(announcements.id, id));
  const deliveries = await db.select().from(deliveryLog).where(eq(deliveryLog.announcementId, id));
  const acks = await db.select().from(announcementAcks).where(eq(announcementAcks.announcementId, id));
  const held = await db
    .select()
    .from(creditHolds)
    .where(and(eq(creditHolds.announcementId, id), eq(creditHolds.status, 'held')));
  const votes = await db.select().from(approvalVotes).where(eq(approvalVotes.announcementId, id));
  return { row: row!, deliveries: deliveries.length, acks: acks.length, held: held.length, votes: votes.length };
};

beforeAll(async () => {
  org = await signUpTestOrg('unsched');
  other = await signUpTestOrg('unsched-other');
  viewer = await addTestMember(org, 'unsched-viewer', 'space_viewer');
  const [conn] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme workspace' })
    .returning({ id: platformConnections.id });
  const [channel] = await getDb()
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: conn!.id,
      platform: 'slack',
      externalId: `unsched-${Math.random().toString(36).slice(2)}`,
      name: 'General',
      env: 'live',
    })
    .returning({ id: channels.id });
  channelId = channel!.id;
}, 60_000);

beforeEach(() => {
  remove.mockReset().mockResolvedValue(undefined);
  getJob.mockReset().mockResolvedValue({ remove });
  getDelayed.mockReset().mockResolvedValue([]);
});

afterAll(async () => {
  await getDb().delete(auditLog).where(eq(auditLog.actorId, viewer.userId));
  await viewer.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
});

describe('POST /api/announcements/:id/unschedule', () => {
  it('takes a scheduled announcement back to a draft and clears what the schedule set up', async () => {
    const id = await scheduled('Edit me');
    const res = await org.call('POST', `/api/announcements/${id}/unschedule`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { status: string }).status).toBe('draft');
    const after = await state(id);
    expect(after.row.status).toBe('draft');
    expect(after.row.sendAt?.getTime()).toBe(sendAt.getTime());
    expect(after).toMatchObject({ deliveries: 0, acks: 0, held: 0, votes: 0 });
    expect(getJob).toHaveBeenCalledWith(`send-live-${id}-${sendAt.getTime()}`);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('leaves a send that has already started alone', async () => {
    const id = await scheduled('Sending now', 'sending');
    expect((await org.call('POST', `/api/announcements/${id}/unschedule`)).status).toBe(400);
    expect((await org.call('POST', `/api/announcements/${id}/cancel`)).status).toBe(400);
    expect(await state(id)).toMatchObject({ deliveries: 1, acks: 1, held: 1, votes: 1 });
  });

  it('still works when the queue cannot be reached', async () => {
    getJob.mockRejectedValue(new Error('connect ECONNREFUSED'));
    const id = await scheduled('Queue down');
    expect((await org.call('POST', `/api/announcements/${id}/unschedule`)).status).toBe(200);
    expect((await state(id)).row.status).toBe('draft');
  });

  it('still works when the queued send is already gone', async () => {
    getJob.mockResolvedValue(undefined);
    const id = await scheduled('No job');
    expect((await org.call('POST', `/api/announcements/${id}/unschedule`)).status).toBe(200);
    expect((await state(id)).row.status).toBe('draft');
  });

  it('refuses an announcement that is not scheduled and leaves it alone', async () => {
    const id = await scheduled('Already sent', 'sent');
    expect((await org.call('POST', `/api/announcements/${id}/unschedule`)).status).toBe(400);
    expect(await state(id)).toMatchObject({ deliveries: 1, acks: 1, held: 1 });
    expect(remove).not.toHaveBeenCalled();
  });

  it('refuses a viewer', async () => {
    const id = await scheduled('Viewer');
    expect((await viewer.call('POST', `/api/announcements/${id}/unschedule`)).status).toBe(403);
    expect((await state(id)).row.status).toBe('scheduled');
  });

  it('does not touch another organisation', async () => {
    const id = await scheduled('Not yours');
    expect((await other.call('POST', `/api/announcements/${id}/unschedule`)).status).toBe(404);
    expect(await state(id)).toMatchObject({ deliveries: 1, acks: 1, held: 1 });
  });
});

describe('a send queued before jobs had an id', () => {
  it('is found by its announcement and removed', async () => {
    const id = await scheduled('Old job');
    getJob.mockResolvedValue(undefined);
    getDelayed.mockResolvedValue([{ data: { announcementId: id, env: 'live' }, remove }]);
    expect((await org.call('POST', `/api/announcements/${id}/unschedule`)).status).toBe(200);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/announcements/:id/cancel', () => {
  it('cancels, releases the credits and removes the queued send', async () => {
    const id = await scheduled('Stop me');
    expect((await org.call('POST', `/api/announcements/${id}/cancel`)).status).toBe(200);
    const after = await state(id);
    expect(after.row.status).toBe('cancelled');
    expect(after.held).toBe(0);
    expect(getJob).toHaveBeenCalledWith(`send-live-${id}-${sendAt.getTime()}`);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
