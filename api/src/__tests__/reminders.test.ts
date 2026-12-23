import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { reminderQueue } from '../queues.js';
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
} from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: {
    add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }),
    removeRepeatable: vi.fn().mockResolvedValue(undefined),
  },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-reminders-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdSpaceId = '';
let createdChannelId = '';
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

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Reminders User' }),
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

describe('POST /api/reminders', () => {
  it('creates a reminder and returns 201', async () => {
    expect(createdSpaceId, 'spaceId must be set from beforeAll').toBeTruthy();
    expect(createdChannelId, 'channelId must be set from beforeAll').toBeTruthy();

    const res = await apiPost('/api/reminders', {
      spaceId: createdSpaceId,
      title: 'Weekly Check-in',
      message: 'Please confirm you have reviewed the weekly report.',
      intervalHours: 24,
      channelIds: [createdChannelId],
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as { reminder: { id: string; status: string; title: string } };
    expect(body.reminder.id).toBeTruthy();
    expect(body.reminder.status).toBe('active');
    expect(body.reminder.title).toBe('Weekly Check-in');
    createdReminderId = body.reminder.id;
  });

  it('returns 401 without a session', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spaceId: createdSpaceId,
          title: 'No auth',
          message: 'test',
          channelIds: [createdChannelId],
        }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 when required fields are missing', async () => {
    const res = await apiPost('/api/reminders', {
      spaceId: createdSpaceId,
      // missing title and message and channelIds
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 when channelIds is empty array', async () => {
    const res = await apiPost('/api/reminders', {
      spaceId: createdSpaceId,
      title: 'Bad Reminder',
      message: 'No channels',
      channelIds: [],
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/reminders', () => {
  it('returns a list including the created reminder', async () => {
    const res = await apiGet('/api/reminders');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reminders: { id: string }[] };
    expect(Array.isArray(body.reminders)).toBe(true);
    const ids = body.reminders.map((r) => r.id);
    expect(ids).toContain(createdReminderId);
  });

  it('filters by spaceId', async () => {
    const res = await apiGet(`/api/reminders?spaceId=${createdSpaceId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reminders: { id: string }[] };
    expect(Array.isArray(body.reminders)).toBe(true);
    const ids = body.reminders.map((r) => r.id);
    expect(ids).toContain(createdReminderId);
  });
});

describe('GET /api/reminders/:id', () => {
  it('returns the reminder by id', async () => {
    const res = await apiGet(`/api/reminders/${createdReminderId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reminder: { id: string; title: string }; targets: unknown[] };
    expect(body.reminder.id).toBe(createdReminderId);
    expect(body.reminder.title).toBe('Weekly Check-in');
    expect(Array.isArray(body.targets)).toBe(true);
  });

  it('returns 404 for a non-existent id', async () => {
    const res = await apiGet('/api/reminders/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/reminders/:id/:action', () => {
  it('pauses a reminder', async () => {
    const res = await apiPost(`/api/reminders/${createdReminderId}/pause`, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reminder: { status: string } };
    expect(body.reminder.status).toBe('paused');
  });

  it('resumes a paused reminder', async () => {
    const res = await apiPost(`/api/reminders/${createdReminderId}/resume`, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reminder: { status: string } };
    expect(body.reminder.status).toBe('active');
  });

  it('ends a reminder', async () => {
    const res = await apiPost(`/api/reminders/${createdReminderId}/end`, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reminder: { status: string } };
    expect(body.reminder.status).toBe('ended');
    expect(reminderQueue.removeRepeatable).toHaveBeenCalledWith(
      `reminder:${createdReminderId}`,
      { every: 24 * 3600000 },
      `reminder:${createdReminderId}`,
    );
  });

  it('returns 400 for an unknown action', async () => {
    const res = await apiPost(`/api/reminders/${createdReminderId}/destroy`, {});
    expect(res.status).toBe(400);
  });
});
