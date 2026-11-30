import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, routingRules } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-routing-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdRuleId = '';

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
async function apiPatch(path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
      body: JSON.stringify(body),
    }),
  );
}
async function apiDelete(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { method: 'DELETE', headers: { Cookie: sessionCookie } }));
}

const validDestination = { type: 'ops_channel' as const, webhookUrl: 'https://ops.example.com/hook' };
const validRule = {
  name: 'Incident Escalation',
  conditions: [{ field: 'classification', operator: 'eq' as const, value: 'incident' }],
  destinations: [validDestination],
  enabled: true,
};

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Routing User' }),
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
    await db.delete(routingRules).where(eq(routingRules.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/routing-rules', () => {
  it('returns 200 with empty routingRules array initially', async () => {
    const res = await apiGet('/api/routing-rules');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { routingRules: unknown[] };
    expect(Array.isArray(body.routingRules)).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/routing-rules'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/routing-rules', () => {
  it('creates a routing rule and returns 201', async () => {
    const res = await apiPost('/api/routing-rules', validRule);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { routingRule: { id: string; name: string; enabled: boolean } };
    expect(body.routingRule.name).toBe('Incident Escalation');
    expect(body.routingRule.enabled).toBe(true);
    createdRuleId = body.routingRule.id;
  });

  it('returns 400 for missing destinations', async () => {
    const res = await apiPost('/api/routing-rules', { name: 'Bad', conditions: [], destinations: [] });
    expect(res.status).toBe(400);
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPost('/api/routing-rules', { conditions: [], destinations: [validDestination] });
    expect(res.status).toBe(400);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/routing-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validRule),
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe('GET /api/routing-rules/:id', () => {
  it('returns the rule by id', async () => {
    const res = await apiGet(`/api/routing-rules/${createdRuleId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { routingRule: { id: string; name: string } };
    expect(body.routingRule.id).toBe(createdRuleId);
    expect(body.routingRule.name).toBe('Incident Escalation');
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiGet('/api/routing-rules/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/routing-rules/:id', () => {
  it('updates the rule name', async () => {
    const res = await apiPatch(`/api/routing-rules/${createdRuleId}`, { name: 'Escalation v2' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { routingRule: { name: string } };
    expect(body.routingRule.name).toBe('Escalation v2');
  });

  it('disables the rule', async () => {
    const res = await apiPatch(`/api/routing-rules/${createdRuleId}`, { enabled: false });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { routingRule: { enabled: boolean } };
    expect(body.routingRule.enabled).toBe(false);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiPatch('/api/routing-rules/00000000-0000-0000-0000-000000000000', { name: 'Ghost' });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/routing-rules/:id', () => {
  it('deletes the rule', async () => {
    const res = await apiDelete(`/api/routing-rules/${createdRuleId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { deleted: boolean };
    expect(body.deleted).toBe(true);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiDelete('/api/routing-rules/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
