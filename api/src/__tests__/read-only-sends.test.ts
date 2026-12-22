/** A read-only organisation (a payment is overdue) cannot send on any path. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, approvalVotes, channels, deliveryLog, orgs, platformConnections, spaces } from '../db/index.js';
import { assertCanSend, OrgReadOnlyError, readOnlyMessage } from '../services/can-send.js';
import { dispatchReply } from '../services/reply-dispatcher.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const queues = vi.hoisted(() => ({
  announcement: vi.fn(),
  reminder: vi.fn(),
  correction: vi.fn(),
  dispatch: vi.fn(),
}));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: queues.announcement },
  reminderQueue: { add: queues.reminder },
  correctionQueue: { add: queues.correction },
  channelDispatchQueue: { add: queues.dispatch },
}));

const OVERDUE = /payment is overdue/i;
const db = getDb();
let org: TestOrg;
let author: TestMember;
let announcementId = '';
let sentAnnouncementId = '';
let channelId = '';
let telegramChannelId = '';

async function seedChannel(platform: string, connectionId: string, externalId: string): Promise<string> {
  const [row] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connectionId, platform, externalId, name: externalId })
    .returning({ id: channels.id });
  return row!.id;
}

async function setReadOnly(at: Date | null): Promise<void> {
  await db.update(orgs).set({ readOnlyAt: at }).where(eq(orgs.id, org.orgId));
}

beforeAll(async () => {
  org = await signUpTestOrg('readonly-a');
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Workspace', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [tg] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'telegram', name: 'Bot', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  channelId = await seedChannel('slack', conn!.id, 'C-ro');
  telegramChannelId = await seedChannel('telegram', tg!.id, 'T-ro');
  const base = { orgId: org.orgId, spaceId: org.spaceId, source: 'x', createdBy: org.userId };
  const [draft] = await db
    .insert(announcements)
    .values({ ...base, title: 'Draft', status: 'draft' })
    .returning({ id: announcements.id });
  const [sent] = await db
    .insert(announcements)
    .values({ ...base, title: 'Sent', status: 'sent' })
    .returning({ id: announcements.id });
  announcementId = draft!.id;
  sentAnnouncementId = sent!.id;
  await setReadOnly(new Date(Date.now() - 60_000));
}, 90_000);

afterAll(async () => {
  if (author) {
    await db.update(announcements).set({ createdBy: org.userId }).where(eq(announcements.createdBy, author.userId));
    await author.remove();
  }
  await removeTestOrg(org);
});

beforeEach(() => {
  for (const fn of Object.values(queues)) fn.mockReset();
});

function expectNothingQueued(): void {
  for (const fn of Object.values(queues)) expect(fn).not.toHaveBeenCalled();
}

async function expectRefused(res: Response | Promise<Response>): Promise<void> {
  const awaited = await res;
  expect(awaited.status).toBe(402);
  expect(((await awaited.json()) as { error: string }).error).toMatch(OVERDUE);
  expectNothingQueued();
}

describe('the read-only check', () => {
  it('refuses a read-only organisation and allows one that is not', async () => {
    await expect(assertCanSend(db, org.orgId)).rejects.toBeInstanceOf(OrgReadOnlyError);
    expect(await readOnlyMessage(db, org.orgId)).toMatch(OVERDUE);
    await setReadOnly(null);
    await expect(assertCanSend(db, org.orgId)).resolves.toBeUndefined();
    expect(await readOnlyMessage(db, org.orgId)).toBeNull();
    await setReadOnly(new Date(Date.now() - 60_000));
  });

  it('does not refuse an organisation whose read-only date is still ahead', async () => {
    await setReadOnly(new Date(Date.now() + 3_600_000));
    await expect(assertCanSend(db, org.orgId)).resolves.toBeUndefined();
    await setReadOnly(new Date(Date.now() - 60_000));
  });
});

describe('a read-only organisation sends nothing', () => {
  it('refuses a test send', async () => {
    await expectRefused(org.call('POST', `/api/announcements/${announcementId}/test`));
  });

  it('refuses to submit a draft for sending, and the draft stays a draft', async () => {
    await expectRefused(org.call('POST', `/api/announcements/${announcementId}/submit`, { force: true }));
    const row = await db.query.announcements.findFirst({ where: eq(announcements.id, announcementId) });
    expect(row?.status).toBe('draft');
  });

  it('refuses an approval without recording the vote', async () => {
    author = await addTestMember(org, 'readonly-author', 'space_drafter');
    await db
      .update(announcements)
      .set({ status: 'pending_approval', createdBy: author.userId })
      .where(eq(announcements.id, announcementId));
    await expectRefused(org.call('POST', `/api/announcements/${announcementId}/approve`));
    const votes = await db.query.approvalVotes.findMany({ where: eq(approvalVotes.announcementId, announcementId) });
    expect(votes).toHaveLength(0);
    await db.update(announcements).set({ status: 'draft' }).where(eq(announcements.id, announcementId));
  });

  it('still lets a drafter send a draft for approval, because that sends nothing', async () => {
    await db.update(spaces).set({ approvalMode: true }).where(eq(spaces.id, org.spaceId));
    const res = await org.call('POST', `/api/announcements/${announcementId}/submit`, { force: true });
    expect(res.status).not.toBe(402);
    await db.update(spaces).set({ approvalMode: false }).where(eq(spaces.id, org.spaceId));
    await db.update(announcements).set({ status: 'draft' }).where(eq(announcements.id, announcementId));
  });

  it('refuses a correction', async () => {
    await expectRefused(
      org.call('POST', `/api/announcements/${sentAnnouncementId}/correct`, { correctedSource: 'fixed' }),
    );
  });

  it('refuses to retry a failed delivery on any channel, Telegram included, and leaves it failed', async () => {
    for (const id of [channelId, telegramChannelId]) {
      await db.insert(deliveryLog).values({
        announcementId: sentAnnouncementId,
        channelId: id,
        status: 'failed',
        error: 'boom',
        attemptCount: 3,
      });
      await expectRefused(org.call('POST', `/api/announcements/${sentAnnouncementId}/deliveries/${id}/retry`));
      const row = await db.query.deliveryLog.findFirst({
        where: and(eq(deliveryLog.announcementId, sentAnnouncementId), eq(deliveryLog.channelId, id)),
      });
      expect(row?.status).toBe('failed');
    }
  });

  it('refuses the bulk retry of failed texts', async () => {
    await expectRefused(org.call('POST', `/api/announcements/${sentAnnouncementId}/retry-sms-failed`));
  });

  it('refuses to send confirmation reminders by email', async () => {
    await expectRefused(org.call('POST', `/api/announcements/${sentAnnouncementId}/acks/remind`));
  });

  it('refuses to create a reminder, and creates nothing', async () => {
    await expectRefused(
      org.call('POST', '/api/reminders', {
        spaceId: org.spaceId,
        title: 'Check in',
        message: 'Please confirm',
        channelIds: [channelId],
      }),
    );
    const list = (await (await org.call('GET', '/api/reminders')).json()) as { reminders: unknown[] };
    expect(list.reminders).toHaveLength(0);
  });

  it('refuses to resume a reminder', async () => {
    await expectRefused(org.call('POST', '/api/reminders/00000000-0000-4000-8000-000000000000/resume'));
  });

  it('refuses a reply to a partner', async () => {
    await expect(dispatchReply(db, '00000000-0000-4000-8000-000000000000', org.orgId, 'Thanks')).rejects.toBeInstanceOf(
      OrgReadOnlyError,
    );
    await expectRefused(
      org.call('POST', '/api/conversations/00000000-0000-4000-8000-000000000000/reply', { message: 'Hi' }),
    );
  });

  it('still lets a member pause or end a reminder, and read the logs', async () => {
    const pause = await org.call('POST', '/api/reminders/00000000-0000-4000-8000-000000000000/pause');
    expect(pause.status).not.toBe(402);
    const list = await org.call('GET', `/api/announcements/${sentAnnouncementId}/deliveries`);
    expect(list.status).not.toBe(402);
  });
});
