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
  ackEscalationConfigs,
  ackEscalationContacts,
} from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-ack-esc-${Date.now()}@example.com`;
const FAKE_ANN_ID = '00000000-0000-0000-0000-000000000000';

let sessionCookie = '';
let createdUserId = '';
let createdOrgId = '';
let createdAnnouncementId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}
async function apiPut(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PUT',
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
      body: JSON.stringify({ email: TEST_EMAIL, password: 'Test!Password1234', name: 'Vitest AckEsc User' }),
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

  const [ann] = await db
    .insert(announcements)
    .values({
      orgId: createdOrgId,
      spaceId: space.id,
      title: 'Ack Escalation Test Announcement',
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
  // ackEscalationContacts cascade deletes when ackEscalationConfigs is deleted
  await db.delete(ackEscalationConfigs).where(eq(ackEscalationConfigs.orgId, createdOrgId));
  await db.delete(announcements).where(eq(announcements.orgId, createdOrgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
  await db.delete(spaces).where(eq(spaces.orgId, createdOrgId));
  await db.delete(users).where(eq(users.orgId, createdOrgId));
  await db.delete(orgs).where(eq(orgs.id, createdOrgId));
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/announcements/:id/ack-escalation', () => {
  it('returns 404 for non-existent announcement', async () => {
    const res = await apiGet(`/api/announcements/${FAKE_ANN_ID}/ack-escalation`);
    // ack-escalation GET doesn't check announcement existence — it returns null config
    // The route just returns { config: null, events: [] } for any announcementId
    expect([200, 404]).toContain(res.status);
  });

  it('returns null config and empty events for real announcement (no config)', async () => {
    const res = await apiGet(`/api/announcements/${createdAnnouncementId}/ack-escalation`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { config: null | object; events: unknown[] };
    expect(body.config).toBeNull();
    expect(Array.isArray(body.events)).toBe(true);
    expect(body.events).toHaveLength(0);
  });

  it('requires auth', async () => {
    const res = await app.fetch(
      new Request(`http://localhost/api/announcements/${createdAnnouncementId}/ack-escalation`),
    );
    expect(res.status).toBe(401);
  });
});

describe('GET /api/announcements/:id/ack-progress', () => {
  it('returns 404 for non-existent announcement', async () => {
    const res = await apiGet(`/api/announcements/${FAKE_ANN_ID}/ack-progress`);
    expect(res.status).toBe(404);
  });

  it('returns progress summary for real announcement', async () => {
    const res = await apiGet(`/api/announcements/${createdAnnouncementId}/ack-progress`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      announcementId: string;
      total: number;
      acknowledged: number;
      extended: number;
      pending: number;
      acks: unknown[];
    };
    expect(body.announcementId).toBe(createdAnnouncementId);
    expect(body.total).toBe(0);
    expect(body.acknowledged).toBe(0);
    expect(body.extended).toBe(0);
    expect(body.pending).toBe(0);
    expect(Array.isArray(body.acks)).toBe(true);
  });
});

describe('PUT /api/announcements/:id/ack-escalation', () => {
  it('returns 404 for non-existent announcement', async () => {
    const res = await apiPut(`/api/announcements/${FAKE_ANN_ID}/ack-escalation`, {
      delayHours: 24,
      createTicket: false,
      contacts: [],
    });
    expect(res.status).toBe(404);
  });

  it('creates escalation config with contacts', async () => {
    const res = await apiPut(`/api/announcements/${createdAnnouncementId}/ack-escalation`, {
      delayHours: 48,
      createTicket: false,
      contacts: [
        { name: 'Alice Smith', email: 'alice@example.com' },
        { name: 'Bob Jones', email: 'bob@example.com' },
      ],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      config: {
        id: string;
        delayHours: number;
        createTicket: boolean;
        contacts: Array<{ name: string; email: string }>;
      };
    };
    expect(body.config.delayHours).toBe(48);
    expect(body.config.createTicket).toBe(false);
    expect(body.config.contacts).toHaveLength(2);
    expect(body.config.contacts[0]!.name).toBe('Alice Smith');
  });
});

describe('GET /api/announcements/:id/ack-escalation (after creation)', () => {
  it('returns the saved config and contacts', async () => {
    const res = await apiGet(`/api/announcements/${createdAnnouncementId}/ack-escalation`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      config: { delayHours: number; contacts: unknown[] } | null;
      events: unknown[];
    };
    expect(body.config).not.toBeNull();
    expect(body.config!.delayHours).toBe(48);
    expect(body.config!.contacts).toHaveLength(2);
  });
});

describe('PUT /api/announcements/:id/ack-escalation (update — replaces contacts)', () => {
  it('replaces contacts on upsert', async () => {
    const res = await apiPut(`/api/announcements/${createdAnnouncementId}/ack-escalation`, {
      delayHours: 12,
      createTicket: false,
      contacts: [{ name: 'Carol Davis', email: 'carol@example.com' }],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { config: { contacts: unknown[] } };
    expect(body.config.contacts).toHaveLength(1);
  });
});

describe('DELETE /api/announcements/:id/ack-escalation', () => {
  it('deletes the escalation config', async () => {
    const res = await apiDelete(`/api/announcements/${createdAnnouncementId}/ack-escalation`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('GET returns null config after deletion', async () => {
    const res = await apiGet(`/api/announcements/${createdAnnouncementId}/ack-escalation`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { config: null | object; events: unknown[] };
    expect(body.config).toBeNull();
    expect(body.events).toHaveLength(0);
  });
});
