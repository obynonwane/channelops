/** A reminder reaches channels of its Space, by channel or audience; one tied to an announcement only reaches those that got it. Needs DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, deliveryLog, platformConnections, reminderConfigs, spaces } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { ensureAudience } from '../repositories/audiences.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn().mockResolvedValue({ id: 'job-1' }), remove: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let other: TestOrg;
let validators: string;
let exchanges: string;
let lonely: string;
let a: string;
let b: string;
let c: string;
let announcementId: string;
let foreignChannel: string;

async function channel(connId: string, externalId: string, audienceIds: string[], owner = org) {
  const row = await upsertChannel(
    getDb(),
    { orgId: owner.orgId, platformConnectionId: connId, platform: 'slack', externalId, name: externalId },
    { audienceIds },
  );
  return row.id;
}

const remind = (body: Record<string, unknown>) =>
  org.call('POST', '/api/reminders', { spaceId: org.spaceId, title: 'Confirm', message: 'Please confirm', ...body });
const targetIds = async (res: Response) =>
  ((await res.json()) as { targets: { channelId: string }[] }).targets.map((t) => t.channelId).sort();
const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error;

async function audienceOfAnotherSpace(owner: TestOrg): Promise<string> {
  const [second] = await getDb()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Elsewhere', createdBy: owner.userId })
    .returning({ id: spaces.id });
  const row = await ensureAudience(getDb(), { orgId: owner.orgId, spaceId: second!.id }, 'Elsewhere', owner.userId);
  return row.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('remrec');
  other = await signUpTestOrg('remrecother');
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  const [otherConn] = await db
    .insert(platformConnections)
    .values({ orgId: other.orgId, platform: 'slack', name: 'Theirs', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  validators = await testAudienceId(org.orgId, 'Validators');
  exchanges = await testAudienceId(org.orgId, 'Exchanges');
  lonely = await testAudienceId(org.orgId, 'Lonely');
  a = await channel(conn!.id, 'C1', [validators]);
  b = await channel(conn!.id, 'C2', [validators, exchanges]);
  c = await channel(conn!.id, 'C3', [exchanges, lonely]);
  foreignChannel = await channel(otherConn!.id, 'X1', [await testAudienceId(other.orgId)], other);

  const [row] = await db
    .insert(announcements)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      title: 'First',
      source: 'First',
      createdBy: org.userId,
      status: 'sent',
    })
    .returning({ id: announcements.id });
  announcementId = row!.id;
  await db.insert(deliveryLog).values([
    { announcementId, channelId: a, status: 'sent' },
    { announcementId, channelId: b, status: 'sent' },
    { announcementId, channelId: c, status: 'failed' },
  ]);
}, 60_000);

afterAll(async () => {
  await getDb().delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
  await removeTestOrg(other);
  await removeTestOrg(org);
});

describe('a reminder with no announcement', () => {
  it('takes channels of the Space', async () => {
    const res = await remind({ channelIds: [a, c] });
    expect(res.status).toBe(201);
    expect(await targetIds(res)).toEqual([a, c].sort());
  });

  it('takes an audience, resolved to its channels once', async () => {
    const res = await remind({ audienceIds: [validators, exchanges] });
    expect(res.status).toBe(201);
    expect(await targetIds(res)).toEqual([a, b, c].sort());
  });

  it("refuses another Space's audience", async () => {
    const res = await remind({ audienceIds: [await audienceOfAnotherSpace(org)] });
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toBe('That audience is not in this Space.');
  });

  it("refuses another organisation's channel", async () => {
    const res = await remind({ channelIds: [foreignChannel] });
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toBe('One of those channels is not in this Space.');
  });

  it('refuses a request that names no channel and no audience', async () => {
    expect((await remind({})).status).toBe(400);
  });
});

describe('a reminder tied to an announcement', () => {
  it('reaches an audience as far as it received the message', async () => {
    const res = await remind({ announcementId, audienceIds: [exchanges] });
    expect(res.status).toBe(201);
    expect(await targetIds(res)).toEqual([b]);
  });

  it('refuses an audience that did not receive it', async () => {
    const res = await remind({ announcementId, audienceIds: [lonely] });
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toBe('That audience did not receive the first message.');
  });

  it('refuses a channel whose delivery failed', async () => {
    const res = await remind({ announcementId, channelIds: [c] });
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toBe('That channel did not receive the first message.');
  });

  it('takes a channel that received it, and remembers the announcement', async () => {
    const res = await remind({ announcementId, channelIds: [a] });
    expect(res.status).toBe(201);
    const { reminder } = (await res.json()) as { reminder: { id: string } };
    const row = await getDb().query.reminderConfigs.findFirst({
      where: and(eq(reminderConfigs.id, reminder.id), eq(reminderConfigs.orgId, org.orgId)),
    });
    expect(row?.announcementId).toBe(announcementId);
  });

  it("refuses another organisation's announcement", async () => {
    const foreign = await getDb()
      .insert(announcements)
      .values({ orgId: other.orgId, spaceId: other.spaceId, title: 'T', source: 'T', createdBy: other.userId })
      .returning({ id: announcements.id });
    const res = await remind({ announcementId: foreign[0]!.id, channelIds: [a] });
    expect(res.status).toBe(404);
  });
});
