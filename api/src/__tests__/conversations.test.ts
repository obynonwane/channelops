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
  monitoredMessages,
  channels,
  platformConnections,
} from '../db/index.js';
import { eq } from 'drizzle-orm';

// reply-dispatcher makes external HTTP calls to platform APIs — mock it
vi.mock('../services/reply-dispatcher.js', () => ({
  dispatchReply: vi.fn().mockResolvedValue({ sent: true, platform: 'slack' }),
}));

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-conv-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdOrgId = '';
let channelId = '';
let conversationId = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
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

async function apiPost(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Conv User' }),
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
  createdOrgId = appUser?.orgId ?? '';

  // Insert a platform connection and channel for test messages
  const [conn] = await db
    .insert(platformConnections)
    .values({
      orgId: createdOrgId,
      platform: 'slack',
      name: 'Test Workspace',
    })
    .returning();
  const [ch] = await db
    .insert(channels)
    .values({
      orgId: createdOrgId,
      platformConnectionId: conn!.id,
      platform: 'slack',
      externalId: 'C' + Date.now(),
      name: 'test-channel',
      env: 'test',
    })
    .returning();
  channelId = ch!.id;

  // Insert a monitored message (conversation) directly since they come via inbound webhooks
  const [msg] = await db
    .insert(monitoredMessages)
    .values({
      orgId: createdOrgId,
      channelId,
      senderId: 'U12345',
      senderName: 'Test Partner',
      body: 'Is the service still down?',
      classification: 'question',
      confidence: 85,
      status: 'open',
      priority: 'normal',
      receivedAt: new Date(),
    })
    .returning();
  conversationId = msg!.id;
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, appUser.orgId));
    await db.delete(channels).where(eq(channels.orgId, appUser.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/conversations', () => {
  it('returns 200 with conversations array', async () => {
    const res = await apiGet('/api/conversations');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conversations: { id: string }[] };
    expect(Array.isArray(body.conversations)).toBe(true);
    expect(body.conversations.some((c) => c.id === conversationId)).toBe(true);
  });

  it('filters by status param', async () => {
    const res = await apiGet('/api/conversations?status=open');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conversations: unknown[] };
    expect(Array.isArray(body.conversations)).toBe(true);
  });

  it('returns held queue when held=1', async () => {
    const res = await apiGet('/api/conversations?held=1');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conversations: unknown[]; meta: { held: boolean } };
    expect(body.meta.held).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/conversations'));
    expect(res.status).toBe(401);
  });
});

describe('GET /api/conversations/:id', () => {
  it('returns the conversation by id', async () => {
    const res = await apiGet(`/api/conversations/${conversationId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conversation: { id: string; body: string } };
    expect(body.conversation.id).toBe(conversationId);
    expect(body.conversation.body).toBe('Is the service still down?');
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiGet('/api/conversations/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/conversations/:id', () => {
  it('updates status to resolved', async () => {
    const res = await apiPatch(`/api/conversations/${conversationId}`, { status: 'resolved' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conversation: { status: string } };
    expect(body.conversation.status).toBe('resolved');
  });

  it('updates priority', async () => {
    const res = await apiPatch(`/api/conversations/${conversationId}`, { priority: 'urgent' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conversation: { priority: string } };
    expect(body.conversation.priority).toBe('urgent');
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiPatch('/api/conversations/00000000-0000-0000-0000-000000000000', { status: 'open' });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/conversations/:id/reclassify', () => {
  it('reclassifies the conversation', async () => {
    const res = await apiPost(`/api/conversations/${conversationId}/reclassify`, {
      classification: 'incident',
      reason: 'Actually an incident',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { conversation: { classification: string } };
    expect(body.conversation.classification).toBe('incident');
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiPost('/api/conversations/00000000-0000-0000-0000-000000000000/reclassify', {
      classification: 'noise',
    });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/conversations/:id/internal-note', () => {
  it('adds an internal note', async () => {
    const res = await apiPost(`/api/conversations/${conversationId}/internal-note`, {
      note: 'Checking with the on-call team.',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { note: { note: string } };
    expect(body.note.note).toBe('Checking with the on-call team.');
  });

  it('keeps every note when several are added at the same moment', async () => {
    const before = await getDb().query.monitoredMessages.findFirst({ where: eq(monitoredMessages.id, conversationId) });
    const start = (before?.internalNotes ?? []).length;
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        apiPost(`/api/conversations/${conversationId}/internal-note`, { note: `Parallel note ${i}` }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual(Array(8).fill(200));
    const after = await getDb().query.monitoredMessages.findFirst({ where: eq(monitoredMessages.id, conversationId) });
    expect((after?.internalNotes ?? []).length).toBe(start + 8);
    const kept = (after?.internalNotes ?? []).map((n) => n.note).filter((n) => n.startsWith('Parallel note'));
    expect(kept.sort()).toEqual(Array.from({ length: 8 }, (_, i) => `Parallel note ${i}`));
  });
});

describe('POST /api/conversations/:id/reply', () => {
  it('dispatches a reply via reply-dispatcher', async () => {
    const res = await apiPost(`/api/conversations/${conversationId}/reply`, {
      message: 'We are investigating.',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sent: boolean };
    expect(body.sent).toBe(true);
  });
});
