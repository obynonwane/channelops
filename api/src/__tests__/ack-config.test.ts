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
  announcements,
  announcementAckConfigs,
} from '../db/index.js';
import { eq, and } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-ack-config-${Date.now()}@example.com`;
const FAKE_ANN_ID = '00000000-0000-0000-0000-000000000000';

let sessionCookie = '';
let createdUserId = '';
let createdOrgId = '';
let createdAnnouncementId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}
async function apiPost(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}
async function apiDelete(path: string): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'DELETE',
      headers: { Cookie: sessionCookie },
    }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest AckConfig User' }),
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
  if (!appUser?.orgId) throw new Error('No orgId after sign-up');
  createdOrgId = appUser.orgId;

  const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, createdOrgId) });
  if (!space) throw new Error('No space after sign-up');

  // Insert a real announcement
  const [ann] = await db
    .insert(announcements)
    .values({
      orgId: createdOrgId,
      spaceId: space.id,
      title: 'Ack Config Test Announcement',
      source: 'Test source content.',
      status: 'sent',
      createdBy: createdUserId,
    })
    .returning();
  createdAnnouncementId = ann!.id;
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  await db.delete(announcementAckConfigs).where(eq(announcementAckConfigs.orgId, createdOrgId));
  await db.delete(announcements).where(eq(announcements.orgId, createdOrgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
  await db.delete(spaces).where(eq(spaces.orgId, createdOrgId));
  await db.delete(users).where(eq(users.orgId, createdOrgId));
  await db.delete(orgs).where(eq(orgs.id, createdOrgId));
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

const futureDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

describe('GET /api/announcements/:id/ack-config (before creation)', () => {
  it('returns 404 when no config exists', async () => {
    const res = await apiGet(`/api/announcements/${createdAnnouncementId}/ack-config`);
    expect(res.status).toBe(404);
  });

  it('returns 404 for non-existent announcement', async () => {
    const res = await apiGet(`/api/announcements/${FAKE_ANN_ID}/ack-config`);
    expect(res.status).toBe(404);
  });
});

describe('POST /api/announcements/:id/ack-config', () => {
  it('returns 404 for non-existent announcement', async () => {
    const res = await apiPost(`/api/announcements/${FAKE_ANN_ID}/ack-config`, {
      intervalHours: 24,
      deadlineAt: futureDeadline,
      maxReminders: 3,
      allowExtension: true,
    });
    expect(res.status).toBe(404);
  });

  it('creates ack config and returns 200', async () => {
    const res = await apiPost(`/api/announcements/${createdAnnouncementId}/ack-config`, {
      intervalHours: 12,
      deadlineAt: futureDeadline,
      maxReminders: 2,
      allowExtension: true,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { config: { id: string; intervalHours: number; status: string } };
    expect(body.config.id).toBeTruthy();
    expect(body.config.intervalHours).toBe(12);
    expect(body.config.status).toBe('active');
  });

  it('upserts ack config (updates existing)', async () => {
    const res = await apiPost(`/api/announcements/${createdAnnouncementId}/ack-config`, {
      intervalHours: 48,
      deadlineAt: futureDeadline,
      maxReminders: 5,
      allowExtension: false,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { config: { intervalHours: number; maxReminders: number } };
    expect(body.config.intervalHours).toBe(48);
    expect(body.config.maxReminders).toBe(5);
  });
});

describe('GET /api/announcements/:id/ack-config (after creation)', () => {
  it('returns the existing ack config', async () => {
    const res = await apiGet(`/api/announcements/${createdAnnouncementId}/ack-config`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { config: { intervalHours: number; status: string } };
    expect(body.config.intervalHours).toBe(48);
    expect(body.config.status).toBe('active');
  });
});

describe('POST /api/announcements/:id/ack-followup', () => {
  it('returns ok with sent:0 when no pending acks exist', async () => {
    const res = await apiPost(`/api/announcements/${createdAnnouncementId}/ack-followup`, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; sent: number };
    expect(body.ok).toBe(true);
    expect(body.sent).toBe(0);
  });
});

describe('GET /api/announcements/:id/ack-export', () => {
  it('returns CSV with text/csv content-type', async () => {
    const res = await apiGet(`/api/announcements/${createdAnnouncementId}/ack-export`);
    expect(res.status).toBe(200);
    const contentType = res.headers.get('content-type') ?? '';
    expect(contentType).toContain('text/csv');
    const csv = await res.text();
    expect(csv).toContain('partner_id');
    expect(csv).toContain('status');
  });

  it('returns 404 for non-existent announcement', async () => {
    const res = await apiGet(`/api/announcements/${FAKE_ANN_ID}/ack-export`);
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/announcements/:id/ack-config', () => {
  it('ends the ack config', async () => {
    const res = await apiDelete(`/api/announcements/${createdAnnouncementId}/ack-config`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; status: string };
    expect(body.ok).toBe(true);
    expect(body.status).toBe('ended');
  });

  it('requires auth', async () => {
    const res = await app.fetch(
      new Request(`http://localhost/api/announcements/${createdAnnouncementId}/ack-config`, { method: 'DELETE' }),
    );
    expect(res.status).toBe(401);
  });
});
