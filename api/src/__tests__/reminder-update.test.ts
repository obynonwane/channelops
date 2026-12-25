import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  reminderConfigs,
  channels,
  platformConnections,
  auditLog,
  reminderTargets,
} from '../db/index.js';
import { and, eq } from 'drizzle-orm';
import { reminderQueue } from '../queues.js';
import * as spaceAccess from '../lib/space-access.js';

vi.mock('../lib/space-access.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/space-access.js')>();
  return { ...actual, canOperateSpace: vi.fn(actual.canOperateSpace) };
});

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: {
    add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }),
    removeRepeatable: vi.fn().mockResolvedValue(undefined),
  },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-reminder-update-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdSpaceId = '';
let createdChannelId = '';
let secondChannelId = '';
let orgIdOfUser = '';
let createdReminderId = '';

async function apiPost(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

async function apiPatch(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Reminder Update User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;

  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;

  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, appUser.orgId) });
    createdSpaceId = space?.id ?? '';

    // Insert a platform connection and channel so we have a real channelId for reminder targets
    const [conn] = await db
      .insert(platformConnections)
      .values({
        orgId: appUser.orgId,
        platform: 'slack',
        name: 'Test Workspace',
      })
      .returning();

    const [ch] = await db
      .insert(channels)
      .values({
        orgId: appUser.orgId,
        platformConnectionId: conn!.id,
        platform: 'slack',
        externalId: `C${Date.now()}`,
        name: 'test-reminder-channel',
        env: 'test',
      })
      .returning();

    createdChannelId = ch!.id;
    orgIdOfUser = appUser.orgId;
    const [ch2] = await db
      .insert(channels)
      .values({
        orgId: appUser.orgId,
        platformConnectionId: conn!.id,
        platform: 'slack',
        externalId: `D${Date.now()}`,
        name: 'second-reminder-channel',
        env: 'test',
      })
      .returning();
    secondChannelId = ch2!.id;
  }
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.delete(reminderConfigs).where(eq(reminderConfigs.orgId, appUser.orgId));
    await db.delete(channels).where(eq(channels.orgId, appUser.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, appUser.orgId));
    await db.delete(auditLog).where(eq(auditLog.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

async function newReminder(extra: Record<string, unknown> = {}): Promise<string> {
  const res = await apiPost('/api/reminders', {
    spaceId: createdSpaceId,
    title: 'Weekly check-in',
    message: 'Please confirm.',
    intervalHours: 24,
    channelIds: [createdChannelId],
    ...extra,
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { reminder: { id: string } }).reminder.id;
}

async function targetsOf(reminderId: string) {
  return getDb().select().from(reminderTargets).where(eq(reminderTargets.reminderId, reminderId));
}

describe('reminder time zone and attachments on create', () => {
  it('saves the zone and attachments, and defaults to UTC', async () => {
    const url = `https://files.channelops.test/attachments/${orgIdOfUser}/a.pdf`;
    vi.stubEnv('R2_ACCOUNT_ID', 'acct');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
    vi.stubEnv('R2_BUCKET_NAME', 'bucket');
    vi.stubEnv('R2_PUBLIC_URL', 'https://files.channelops.test');
    let id: string;
    try {
      id = await newReminder({ timeZone: 'Africa/Lagos', attachmentUrls: [url] });
    } finally {
      vi.unstubAllEnvs();
    }
    const plain = await newReminder();
    const db = getDb();
    const a = await db.query.reminderConfigs.findFirst({ where: eq(reminderConfigs.id, id) });
    const b = await db.query.reminderConfigs.findFirst({ where: eq(reminderConfigs.id, plain) });
    expect(a?.timeZone).toBe('Africa/Lagos');
    expect(a?.attachmentUrls).toEqual([url]);
    expect(b?.timeZone).toBe('UTC');
    expect(b?.attachmentUrls).toEqual([]);
  });

  it('refuses a time zone that does not exist', async () => {
    const res = await apiPost('/api/reminders', {
      spaceId: createdSpaceId,
      title: 'x',
      message: 'y',
      timeZone: 'Mars/Olympus',
      channelIds: [createdChannelId],
    });
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/reminders/:id', () => {
  it('changes the text, limit, zone and deadline without sending or changing status', async () => {
    const id = await newReminder({ deadlineAt: '2031-01-01T10:00:00.000Z' });
    await getDb().update(reminderTargets).set({ sendCount: 3 }).where(eq(reminderTargets.reminderId, id));
    const res = await apiPatch(`/api/reminders/${id}`, {
      title: 'New title',
      message: 'New *message*',
      maxSends: 5,
      timeZone: 'America/New_York',
      deadlineAt: '2031-02-02T15:00:00.000Z',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reminder: Record<string, unknown> };
    expect(body.reminder).toMatchObject({
      title: 'New title',
      maxSends: 5,
      timeZone: 'America/New_York',
      status: 'active',
    });
    expect(new Date(body.reminder['deadlineAt'] as string).toISOString()).toBe('2031-02-02T15:00:00.000Z');
    expect((await targetsOf(id))[0]?.sendCount).toBe(3);
    const log = await getDb()
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.targetId, id), eq(auditLog.action, 'reminder.updated')));
    expect(log).toHaveLength(1);
    expect(JSON.stringify(log[0]?.metadata)).toContain('maxSends');
    expect(JSON.stringify(log[0]?.metadata)).not.toContain('New *message*');
  });

  it('clears the deadline with null', async () => {
    const id = await newReminder({ deadlineAt: '2031-01-01T10:00:00.000Z' });
    const res = await apiPatch(`/api/reminders/${id}`, { deadlineAt: null });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { reminder: { deadlineAt: string | null } }).reminder.deadlineAt).toBeNull();
  });

  it('replaces the repeating job when the interval changes', async () => {
    const id = await newReminder();
    vi.mocked(reminderQueue.add).mockClear();
    vi.mocked(reminderQueue.removeRepeatable).mockClear();
    const res = await apiPatch(`/api/reminders/${id}`, { intervalHours: 6 });
    expect(res.status).toBe(200);
    expect(reminderQueue.removeRepeatable).toHaveBeenCalledWith(
      `reminder:${id}`,
      { every: 24 * 3600000 },
      `reminder:${id}`,
    );
    expect(reminderQueue.add).toHaveBeenCalledWith(
      `reminder:${id}`,
      { reminderId: id },
      { repeat: { every: 6 * 3600000 }, jobId: `reminder:${id}` },
    );
  });

  it('keeps the existing job when the interval is unchanged', async () => {
    const id = await newReminder();
    vi.mocked(reminderQueue.add).mockClear();
    vi.mocked(reminderQueue.removeRepeatable).mockClear();
    await apiPatch(`/api/reminders/${id}`, { intervalHours: 24, title: 'Same schedule' });
    expect(reminderQueue.removeRepeatable).not.toHaveBeenCalled();
  });

  it('only removes the old job for a paused reminder', async () => {
    const id = await newReminder();
    await apiPost(`/api/reminders/${id}/pause`, {});
    vi.mocked(reminderQueue.add).mockClear();
    vi.mocked(reminderQueue.removeRepeatable).mockClear();
    const res = await apiPatch(`/api/reminders/${id}`, { intervalHours: 12 });
    expect(res.status).toBe(200);
    expect(reminderQueue.removeRepeatable).toHaveBeenCalledTimes(1);
    expect(reminderQueue.add).not.toHaveBeenCalled();
    expect(((await res.json()) as { reminder: { status: string } }).reminder.status).toBe('paused');
  });

  it('puts the repeating job back on resume, using the changed interval', async () => {
    const id = await newReminder();
    await apiPost(`/api/reminders/${id}/pause`, {});
    await apiPatch(`/api/reminders/${id}`, { intervalHours: 12 });
    vi.mocked(reminderQueue.add).mockClear();
    const res = await apiPost(`/api/reminders/${id}/resume`, {});
    expect(res.status).toBe(200);
    expect(reminderQueue.add).toHaveBeenCalledWith(
      `reminder:${id}`,
      { reminderId: id },
      { repeat: { every: 12 * 3600000 }, jobId: `reminder:${id}` },
    );
  });

  it('brings back a recipient stopped by the limit once the limit is raised', async () => {
    const id = await newReminder({ maxSends: 3, channelIds: [createdChannelId, secondChannelId] });
    await getDb()
      .update(reminderTargets)
      .set({ status: 'opted_out', sendCount: 3 })
      .where(and(eq(reminderTargets.reminderId, id), eq(reminderTargets.channelId, createdChannelId)));
    await apiPatch(`/api/reminders/${id}`, { title: 'Nothing else changes' });
    expect((await targetsOf(id)).find((t) => t.channelId === createdChannelId)?.status).toBe('opted_out');
    await apiPatch(`/api/reminders/${id}`, { maxSends: 10 });
    expect((await targetsOf(id)).find((t) => t.channelId === createdChannelId)?.status).toBe('pending');
  });

  it('refuses a deadline that is already past, on create and on edit', async () => {
    const past = '2020-01-01T00:00:00.000Z';
    const created = await apiPost('/api/reminders', {
      spaceId: createdSpaceId,
      title: 'x',
      message: 'y',
      deadlineAt: past,
      channelIds: [createdChannelId],
    });
    expect(created.status).toBe(400);
    const id = await newReminder();
    expect((await apiPatch(`/api/reminders/${id}`, { deadlineAt: past })).status).toBe(400);
  });

  it('refuses a change to only one half of the recipients', async () => {
    const id = await newReminder();
    expect((await apiPatch(`/api/reminders/${id}`, { audienceIds: [] })).status).toBe(400);
    expect((await apiPatch(`/api/reminders/${id}`, { channelIds: [createdChannelId], audienceIds: [] })).status).toBe(
      200,
    );
  });

  it('refuses attachments pointing at an internal address', async () => {
    const id = await newReminder();
    const res = await apiPatch(`/api/reminders/${id}`, {
      attachmentUrls: ['http://169.254.169.254/latest/meta-data/'],
    });
    expect(res.status).toBe(400);
  });

  it('does not let an ended reminder be paused or resumed', async () => {
    const id = await newReminder();
    await apiPost(`/api/reminders/${id}/end`, {});
    vi.mocked(reminderQueue.add).mockClear();
    expect((await apiPost(`/api/reminders/${id}/resume`, {})).status).toBe(409);
    expect((await apiPost(`/api/reminders/${id}/pause`, {})).status).toBe(409);
    expect(reminderQueue.add).not.toHaveBeenCalled();
  });

  it('adds new recipients from zero, keeps counts, and stops removed ones', async () => {
    const id = await newReminder();
    await getDb().update(reminderTargets).set({ sendCount: 4 }).where(eq(reminderTargets.reminderId, id));
    const add = await apiPatch(`/api/reminders/${id}`, {
      channelIds: [createdChannelId, secondChannelId],
      audienceIds: [],
    });
    expect(add.status).toBe(200);
    const both = await targetsOf(id);
    expect(both).toHaveLength(2);
    expect(both.find((t) => t.channelId === createdChannelId)?.sendCount).toBe(4);
    expect(both.find((t) => t.channelId === secondChannelId)).toMatchObject({ sendCount: 0, status: 'pending' });
    const drop = await apiPatch(`/api/reminders/${id}`, { channelIds: [secondChannelId], audienceIds: [] });
    expect(drop.status).toBe(200);
    expect((await targetsOf(id)).map((t) => t.channelId)).toEqual([secondChannelId]);
  });

  it('keeps a confirmed recipient as history when it is no longer chosen', async () => {
    const id = await newReminder({ channelIds: [createdChannelId, secondChannelId], audienceIds: [] });
    await getDb()
      .update(reminderTargets)
      .set({ status: 'acknowledged' })
      .where(and(eq(reminderTargets.reminderId, id), eq(reminderTargets.channelId, createdChannelId)));
    await apiPatch(`/api/reminders/${id}`, { channelIds: [secondChannelId], audienceIds: [] });
    expect(await targetsOf(id)).toHaveLength(2);
  });

  it('refuses a channel from outside the Space and an empty choice', async () => {
    const id = await newReminder();
    const outside = await apiPatch(`/api/reminders/${id}`, {
      channelIds: ['00000000-0000-4000-8000-000000000000'],
      audienceIds: [],
    });
    expect(outside.status).toBe(400);
    const none = await apiPatch(`/api/reminders/${id}`, { channelIds: [], audienceIds: [] });
    expect(none.status).toBe(400);
  });

  it('refuses an ended reminder with a plain message', async () => {
    const id = await newReminder();
    await apiPost(`/api/reminders/${id}/end`, {});
    const res = await apiPatch(`/api/reminders/${id}`, { title: 'Too late' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe('This reminder has ended and cannot be changed.');
  });

  it('refuses a caller who may not send in the Space', async () => {
    const id = await newReminder();
    vi.mocked(spaceAccess.canOperateSpace).mockResolvedValueOnce(false);
    const res = await apiPatch(`/api/reminders/${id}`, { title: 'Nope' });
    expect(res.status).toBe(403);
  });

  it('answers 404 for a reminder that does not exist, 400 for an empty or invalid change, 401 without a session', async () => {
    const missing = await apiPatch('/api/reminders/00000000-0000-4000-8000-000000000000', { title: 'x' });
    expect(missing.status).toBe(404);
    const id = await newReminder();
    expect((await apiPatch(`/api/reminders/${id}`, {})).status).toBe(400);
    expect((await apiPatch(`/api/reminders/${id}`, { timeZone: 'Mars/Olympus' })).status).toBe(400);
    expect((await apiPatch(`/api/reminders/${id}`, { intervalHours: 0 })).status).toBe(400);
    const anon = await app.fetch(
      new Request(`http://localhost/api/reminders/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'x' }),
      }),
    );
    expect(anon.status).toBe(401);
  });

  it('cannot change a reminder of another organisation', async () => {
    const db = getDb();
    const id = await newReminder();
    const [other] = await db
      .insert(orgs)
      .values({ name: 'Other org', slug: `other-reminder-${Date.now()}` })
      .returning();
    await db.update(reminderConfigs).set({ orgId: other!.id }).where(eq(reminderConfigs.id, id));
    const res = await apiPatch(`/api/reminders/${id}`, { title: 'Stolen' });
    expect(res.status).toBe(404);
    await db.update(reminderConfigs).set({ orgId: orgIdOfUser }).where(eq(reminderConfigs.id, id));
    await db.delete(orgs).where(eq(orgs.id, other!.id));
  });
});

describe('reminder attachment links', () => {
  const host = 'https://files.channelops.test';

  beforeAll(() => {
    vi.stubEnv('R2_ACCOUNT_ID', 'acct');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
    vi.stubEnv('R2_BUCKET_NAME', 'bucket');
    vi.stubEnv('R2_PUBLIC_URL', host);
  });
  afterAll(() => vi.unstubAllEnvs());

  const refused = () => [
    'https://evil.example/a.pdf',
    'file:///etc/passwd',
    `http://files.channelops.test/attachments/${orgIdOfUser}/a.pdf`,
    `https://files.channelops.test@evil.example/attachments/${orgIdOfUser}/a.pdf`,
    'https://files.channelops.test/attachments/00000000-0000-4000-8000-000000000000/a.pdf',
  ];

  it('are refused when the reminder is created', async () => {
    for (const url of refused()) {
      const res = await apiPost('/api/reminders', {
        spaceId: createdSpaceId,
        title: 'Weekly check-in',
        message: 'Please confirm.',
        channelIds: [createdChannelId],
        attachmentUrls: [url],
      });
      expect([url, res.status]).toEqual([url, 400]);
    }
  });

  it('are refused when the reminder is changed', async () => {
    const id = await newReminder();
    for (const url of refused()) {
      expect([url, (await apiPatch(`/api/reminders/${id}`, { attachmentUrls: [url] })).status]).toEqual([url, 400]);
    }
  });

  it('are accepted in the organisation’s own upload folder', async () => {
    const url = `${host}/attachments/${orgIdOfUser}/r/report.pdf`;
    const id = await newReminder({ attachmentUrls: [url] });
    expect((await apiPatch(`/api/reminders/${id}`, { attachmentUrls: [url], title: 'Renamed' })).status).toBe(200);
  });

  it('that were saved before stay when the reminder is changed', async () => {
    const id = await newReminder();
    const old = 'https://example.com/old.pdf';
    await getDb()
      .update(reminderConfigs)
      .set({ attachmentUrls: [old] })
      .where(eq(reminderConfigs.id, id));
    expect((await apiPatch(`/api/reminders/${id}`, { attachmentUrls: [old], title: 'Renamed' })).status).toBe(200);
  });
});
