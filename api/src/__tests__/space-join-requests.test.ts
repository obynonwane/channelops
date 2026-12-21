import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { spaceJoinRequests, spaceMembers, spaces, users } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const { mockSendEmail } = vi.hoisted(() => ({ mockSendEmail: vi.fn().mockResolvedValue('msg-id') }));
vi.mock('../services/mailer.js', () => ({ sendEmail: mockSendEmail }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let closedSpace = '';
let closedAdmin: TestMember;
let bystander: TestMember;
let newcomer: TestMember;
let newcomerEmail = '';
let closedAdminEmail = '';
const DAY_MS = 24 * 60 * 60 * 1000;

async function emailOf(userId: string): Promise<string> {
  const row = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
  return row?.email ?? '';
}

beforeAll(async () => {
  org = await signUpTestOrg('join-req');
  const db = getDb();
  const [closed] = await db
    .insert(spaces)
    .values({ orgId: org.orgId, name: 'Closed Space', createdBy: org.userId, openToJoin: false })
    .returning();
  closedSpace = closed!.id;

  closedAdmin = await addTestMember(org, 'join-req-admin', 'space_admin');
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, closedAdmin.userId));
  await db
    .insert(spaceMembers)
    .values({ spaceId: closedSpace, userId: closedAdmin.userId, role: 'space_admin', addedBy: org.userId });
  closedAdminEmail = await emailOf(closedAdmin.userId);

  bystander = await addTestMember(org, 'join-req-bystander', 'space_operator');

  newcomer = await addTestMember(org, 'join-req-newcomer', 'space_viewer');
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, newcomer.userId));
  newcomerEmail = await emailOf(newcomer.userId);
});

afterAll(async () => {
  const db = getDb();
  await db.delete(spaceJoinRequests).where(eq(spaceJoinRequests.orgId, org.orgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.spaceId, closedSpace));
  await closedAdmin.remove();
  await bystander.remove();
  await newcomer.remove();
  await db.delete(spaces).where(eq(spaces.id, closedSpace));
  await removeTestOrg(org);
});

beforeEach(async () => {
  mockSendEmail.mockClear();
  await getDb().delete(spaceJoinRequests).where(eq(spaceJoinRequests.orgId, org.orgId));
  await getDb()
    .delete(spaceMembers)
    .where(and(eq(spaceMembers.userId, newcomer.userId)));
});

const ask = () => newcomer.call('POST', `/api/spaces/${closedSpace}/join-requests`, {});
const recipients = () => mockSendEmail.mock.calls.map((c) => (c[0] as { to: string | string[] }).to).flat();

describe('a new company opens its default Space', () => {
  it('lets a newcomer join the default Space as a viewer', async () => {
    const res = await newcomer.call('POST', `/api/spaces/${org.spaceId}/join`);
    expect(res.status).toBe(200);
    const member = await getDb().query.spaceMembers.findFirst({
      where: and(eq(spaceMembers.spaceId, org.spaceId), eq(spaceMembers.userId, newcomer.userId)),
    });
    expect(member?.role).toBe('space_viewer');
  });
});

describe('asking to join a Space that is by invitation', () => {
  it('creates a waiting request and tells the Space admin and the org owner once each', async () => {
    const res = await ask();
    expect(res.status).toBe(201);
    const body = (await res.json()) as { request: { status: string } };
    expect(body.request.status).toBe('pending');
    const to = recipients();
    expect(to).toContain(closedAdminEmail);
    expect(to).toContain(await emailOf(org.userId));
    expect(new Set(to).size).toBe(to.length);
  });

  it('refuses to send again within a day and sends nothing', async () => {
    await ask();
    mockSendEmail.mockClear();
    const again = await ask();
    expect(again.status).toBe(429);
    expect(mockSendEmail).not.toHaveBeenCalled();
    const rows = await getDb().select().from(spaceJoinRequests).where(eq(spaceJoinRequests.spaceId, closedSpace));
    expect(rows).toHaveLength(1);
  });

  it('tells the admins again after a day, without a second request', async () => {
    await ask();
    await getDb()
      .update(spaceJoinRequests)
      .set({ lastNotifiedAt: new Date(Date.now() - DAY_MS - 60_000) })
      .where(eq(spaceJoinRequests.spaceId, closedSpace));
    mockSendEmail.mockClear();
    const again = await ask();
    expect(again.status).toBe(200);
    expect(mockSendEmail).toHaveBeenCalled();
    const rows = await getDb().select().from(spaceJoinRequests).where(eq(spaceJoinRequests.spaceId, closedSpace));
    expect(rows).toHaveLength(1);
  });

  it('answers 409 for a Space that is open, and for one the person is already in', async () => {
    expect((await newcomer.call('POST', `/api/spaces/${org.spaceId}/join-requests`, {})).status).toBe(409);
    expect((await closedAdmin.call('POST', `/api/spaces/${closedSpace}/join-requests`, {})).status).toBe(409);
  });

  it('can be withdrawn, but asking again within a day is refused and sends nothing', async () => {
    await ask();
    expect((await newcomer.call('DELETE', `/api/spaces/${closedSpace}/join-requests/mine`)).status).toBe(200);
    mockSendEmail.mockClear();
    expect((await ask()).status).toBe(429);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('allows a new request after a day, also after withdrawing or being declined', async () => {
    await ask();
    await newcomer.call('DELETE', `/api/spaces/${closedSpace}/join-requests/mine`);
    await getDb()
      .update(spaceJoinRequests)
      .set({ lastNotifiedAt: new Date(Date.now() - DAY_MS - 60_000) })
      .where(eq(spaceJoinRequests.spaceId, closedSpace));
    expect((await ask()).status).toBe(201);
  });

  it('refuses a declined person who asks again within a day', async () => {
    await ask();
    const [row] = await getDb().select().from(spaceJoinRequests).where(eq(spaceJoinRequests.spaceId, closedSpace));
    await closedAdmin.call('POST', `/api/spaces/${closedSpace}/join-requests/${row!.id}/decline`, {});
    expect((await ask()).status).toBe(429);
  });

  it('answers one of two simultaneous requests with 201 and the other with 429, never an error', async () => {
    const statuses = (await Promise.all([ask(), ask()])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 429]);
  });

  it('sends one email to a person who is both a Space admin and an org admin', async () => {
    await getDb().update(users).set({ orgRole: 'org_admin' }).where(eq(users.id, closedAdmin.userId));
    expect((await ask()).status).toBe(201);
    expect(recipients().filter((to) => to === closedAdminEmail)).toHaveLength(1);
    await getDb().update(users).set({ orgRole: null }).where(eq(users.id, closedAdmin.userId));
  });
});

describe('deciding a request', () => {
  async function requestId(): Promise<string> {
    await ask();
    const rows = await getDb().select().from(spaceJoinRequests).where(eq(spaceJoinRequests.spaceId, closedSpace));
    return rows[0]!.id;
  }

  it('is listed for the Space admin and the org owner, and hidden from others', async () => {
    await requestId();
    const asAdmin = await closedAdmin.call('GET', `/api/spaces/${closedSpace}/join-requests`);
    expect(((await asAdmin.json()) as { requests: unknown[] }).requests).toHaveLength(1);
    const asOwner = await org.call('GET', '/api/spaces/join-requests');
    expect(((await asOwner.json()) as { count: number }).count).toBeGreaterThanOrEqual(1);
    expect((await bystander.call('GET', `/api/spaces/${closedSpace}/join-requests`)).status).toBe(404);
    expect(((await (await bystander.call('GET', '/api/spaces/join-requests')).json()) as { count: number }).count).toBe(
      0,
    );
  });

  it('approves as a viewer by default and tells the person', async () => {
    const id = await requestId();
    mockSendEmail.mockClear();
    const res = await closedAdmin.call('POST', `/api/spaces/${closedSpace}/join-requests/${id}/approve`, {});
    expect(res.status).toBe(200);
    const member = await getDb().query.spaceMembers.findFirst({
      where: and(eq(spaceMembers.spaceId, closedSpace), eq(spaceMembers.userId, newcomer.userId)),
    });
    expect(member?.role).toBe('space_viewer');
    expect(recipients()).toContain(newcomerEmail);
  });

  it('can approve with another role', async () => {
    const id = await requestId();
    await closedAdmin.call('POST', `/api/spaces/${closedSpace}/join-requests/${id}/approve`, {
      role: 'space_operator',
    });
    const member = await getDb().query.spaceMembers.findFirst({
      where: and(eq(spaceMembers.spaceId, closedSpace), eq(spaceMembers.userId, newcomer.userId)),
    });
    expect(member?.role).toBe('space_operator');
  });

  it('declines without adding the person, and tells them', async () => {
    const id = await requestId();
    mockSendEmail.mockClear();
    const res = await closedAdmin.call('POST', `/api/spaces/${closedSpace}/join-requests/${id}/decline`, {});
    expect(res.status).toBe(200);
    const member = await getDb().query.spaceMembers.findFirst({
      where: and(eq(spaceMembers.spaceId, closedSpace), eq(spaceMembers.userId, newcomer.userId)),
    });
    expect(member).toBeUndefined();
    expect(recipients()).toContain(newcomerEmail);
  });

  it('answers not found to someone who may not decide', async () => {
    const id = await requestId();
    expect((await bystander.call('POST', `/api/spaces/${closedSpace}/join-requests/${id}/approve`, {})).status).toBe(
      404,
    );
  });
});

describe('edge cases when deciding', () => {
  async function waiting(): Promise<string> {
    await ask();
    const [row] = await getDb().select().from(spaceJoinRequests).where(eq(spaceJoinRequests.spaceId, closedSpace));
    return row!.id;
  }

  it('approves cleanly when the person was added another way in the meantime', async () => {
    const id = await waiting();
    await getDb()
      .insert(spaceMembers)
      .values({ spaceId: closedSpace, userId: newcomer.userId, role: 'space_viewer', addedBy: org.userId });
    const res = await closedAdmin.call('POST', `/api/spaces/${closedSpace}/join-requests/${id}/approve`, {});
    expect(res.status).toBe(200);
    const rows = await getDb()
      .select()
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, closedSpace), eq(spaceMembers.userId, newcomer.userId)));
    expect(rows).toHaveLength(1);
  });

  it('does not list a request from someone who is already in the Space', async () => {
    await waiting();
    await getDb()
      .insert(spaceMembers)
      .values({ spaceId: closedSpace, userId: newcomer.userId, role: 'space_viewer', addedBy: org.userId });
    const res = await closedAdmin.call('GET', `/api/spaces/${closedSpace}/join-requests`);
    expect(((await res.json()) as { requests: unknown[] }).requests).toHaveLength(0);
  });

  it('does not decide a request for a Space that has been archived', async () => {
    const id = await waiting();
    await getDb().update(spaces).set({ status: 'archived' }).where(eq(spaces.id, closedSpace));
    const res = await closedAdmin.call('POST', `/api/spaces/${closedSpace}/join-requests/${id}/approve`, {});
    await getDb().update(spaces).set({ status: 'active' }).where(eq(spaces.id, closedSpace));
    expect(res.status).toBe(404);
  });

  it('answers not found, not a server error, for an id that is not an id', async () => {
    expect((await newcomer.call('GET', '/api/spaces/not-a-uuid/people')).status).toBe(404);
    expect((await newcomer.call('DELETE', '/api/spaces/abc/join-requests/mine')).status).toBe(404);
    expect((await closedAdmin.call('POST', `/api/spaces/${closedSpace}/join-requests/nope/approve`, {})).status).toBe(
      404,
    );
  });
});

describe('a Space with no Space admin', () => {
  it('tells the org owner only', async () => {
    await getDb().delete(spaceMembers).where(eq(spaceMembers.spaceId, closedSpace));
    mockSendEmail.mockClear();
    expect((await ask()).status).toBe(201);
    const to = recipients();
    expect(to).toContain(await emailOf(org.userId));
    expect(to).not.toContain(closedAdminEmail);
    await getDb()
      .insert(spaceMembers)
      .values({ spaceId: closedSpace, userId: closedAdmin.userId, role: 'space_admin', addedBy: org.userId });
  });
});
