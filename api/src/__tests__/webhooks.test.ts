import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// Mock BullMQ before any imports so module-level Queue() calls in routes
// do not attempt a real Redis connection. Must use a regular function (not arrow)
// so the mock can be called with `new`.
vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation(function MockQueue() {
    return {
      add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }),
      close: vi.fn(),
    };
  }),
  Worker: vi.fn().mockImplementation(function MockWorker() {
    return { close: vi.fn() };
  }),
  QueueEvents: vi.fn().mockImplementation(function MockQueueEvents() {
    return { close: vi.fn() };
  }),
}));

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, outboundWebhooks } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-wh-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdWebhookId = '';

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
  return app.fetch(new Request(`http://localhost${path}`, { method: 'DELETE', headers: { Cookie: sessionCookie } }));
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Webhook User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;
  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.delete(outboundWebhooks).where(eq(outboundWebhooks.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/webhooks', () => {
  it('returns 200 with empty webhooks array initially', async () => {
    const res = await apiGet('/api/webhooks');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { webhooks: unknown[] };
    expect(Array.isArray(body.webhooks)).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/webhooks'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/webhooks', () => {
  it('creates a webhook and returns 201', async () => {
    const res = await apiPost('/api/webhooks', {
      name: 'My Webhook',
      url: 'https://example.com/hook',
      events: ['announcement.sent'],
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      webhook: { id: string; name: string; url: string; events: string[]; secret: string };
    };
    expect(body.webhook.name).toBe('My Webhook');
    expect(body.webhook.url).toBe('https://example.com/hook');
    expect(body.webhook.events).toContain('announcement.sent');
    // secret is returned in full on creation
    expect(typeof body.webhook.secret).toBe('string');
    expect(body.webhook.secret.length).toBeGreaterThan(0);
    createdWebhookId = body.webhook.id;
  });

  it('returns 400 for invalid URL', async () => {
    const res = await apiPost('/api/webhooks', {
      name: 'Bad',
      url: 'not-a-url',
      events: ['announcement.sent'],
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for empty events array', async () => {
    const res = await apiPost('/api/webhooks', {
      name: 'Bad',
      url: 'https://example.com/hook',
      events: [],
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid event type', async () => {
    const res = await apiPost('/api/webhooks', {
      name: 'Bad',
      url: 'https://example.com/hook',
      events: ['invalid.event'],
    });
    expect(res.status).toBe(400);
  });

  it('accepts a custom secret', async () => {
    const res = await apiPost('/api/webhooks', {
      name: 'Custom Secret',
      url: 'https://example.com/hook2',
      events: ['ack.received'],
      secret: 'my-custom-secret-123',
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { webhook: { secret: string } };
    expect(body.webhook.secret).toBe('my-custom-secret-123');
  });
});

describe('GET /api/webhooks (after create)', () => {
  it('returns the created webhooks with masked secrets', async () => {
    const res = await apiGet('/api/webhooks');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { webhooks: { id: string; secret: string }[] };
    const wh = body.webhooks.find((w) => w.id === createdWebhookId);
    expect(wh).toBeDefined();
    // Secret is masked in list: ...XXXX
    expect(wh!.secret).toMatch(/^\.\.\./);
  });
});

describe('GET /api/webhooks/:id/deliveries', () => {
  it('returns delivery log for the webhook', async () => {
    const res = await apiGet(`/api/webhooks/${createdWebhookId}/deliveries`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deliveries: unknown[] };
    expect(Array.isArray(body.deliveries)).toBe(true);
  });

  it('returns 404 for non-existent webhook', async () => {
    const res = await apiGet('/api/webhooks/00000000-0000-0000-0000-000000000000/deliveries');
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/webhooks/:id', () => {
  it('deletes the webhook', async () => {
    const res = await apiDelete(`/api/webhooks/${createdWebhookId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: boolean };
    expect(body.deleted).toBe(true);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiDelete('/api/webhooks/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
