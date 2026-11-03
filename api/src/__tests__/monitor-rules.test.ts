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
  endpointMonitors,
  endpointMonitorRules,
  endpointMonitorRuleConditions,
  endpointMonitorRuleDestinations,
} from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-mon-rules-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdMonitorId = '';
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
  return app.fetch(
    new Request(`http://localhost${path}`, { method: 'DELETE', headers: { Cookie: sessionCookie } }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Monitor Rules User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = await signUpRes.json() as { user: { id: string } };
  createdUserId = signUpBody.user.id;
  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;

  // Create an endpoint monitor to use as FK for rules
  const monitorRes = await apiPost('/api/endpoint-monitors', {
    name: 'Rules Test Monitor',
    url: 'https://example.com',
    method: 'GET',
    intervalSeconds: 60,
    timeoutMs: 5000,
    expectedStatus: 200,
  });
  expect(monitorRes.status, 'monitor creation must succeed in beforeAll').toBe(201);
  const monitorBody = await monitorRes.json() as { monitor: { id: string } };
  createdMonitorId = monitorBody.monitor.id;
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    // Clean up rules
    if (createdMonitorId) {
      const rules = await db.query.endpointMonitorRules.findMany({
        where: eq(endpointMonitorRules.monitorId, createdMonitorId),
      });
      for (const r of rules) {
        await db.delete(endpointMonitorRuleConditions).where(eq(endpointMonitorRuleConditions.ruleId, r.id));
        await db.delete(endpointMonitorRuleDestinations).where(eq(endpointMonitorRuleDestinations.ruleId, r.id));
      }
      await db.delete(endpointMonitorRules).where(eq(endpointMonitorRules.monitorId, createdMonitorId));
      await db.delete(endpointMonitors).where(eq(endpointMonitors.id, createdMonitorId));
    }
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/monitors/:monitorId/rules', () => {
  it('returns empty rules array initially', async () => {
    const res = await apiGet(`/api/monitors/${createdMonitorId}/rules`);
    expect(res.status).toBe(200);
    const body = await res.json() as { rules: unknown[] };
    expect(Array.isArray(body.rules)).toBe(true);
    expect(body.rules).toHaveLength(0);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(
      new Request(`http://localhost/api/monitors/${createdMonitorId}/rules`),
    );
    expect(res.status).toBe(401);
  });
});

describe('POST /api/monitors/:monitorId/rules', () => {
  it('creates a rule with conditions and destinations', async () => {
    const res = await apiPost(`/api/monitors/${createdMonitorId}/rules`, {
      name: 'High latency alert',
      enabled: true,
      conditions: [
        { field: 'response_time_ms', operator: 'gt', value: '5000' },
      ],
      destinations: [
        { type: 'email', config: { to: 'admin@example.com' } },
      ],
    });
    expect(res.status).toBe(201);
    const body = await res.json() as {
      rule: {
        id: string;
        name: string;
        enabled: boolean;
        conditions: { field: string }[];
        destinations: { type: string }[];
      }
    };
    expect(body.rule.id).toBeTruthy();
    expect(body.rule.name).toBe('High latency alert');
    expect(body.rule.enabled).toBe(true);
    expect(body.rule.conditions).toHaveLength(1);
    expect(body.rule.destinations).toHaveLength(1);
    createdRuleId = body.rule.id;
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPost(`/api/monitors/${createdMonitorId}/rules`, {
      conditions: [{ field: 'status_code', operator: 'eq', value: '500' }],
      destinations: [{ type: 'email', config: { to: 'x@example.com' } }],
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for empty conditions array', async () => {
    const res = await apiPost(`/api/monitors/${createdMonitorId}/rules`, {
      name: 'No conditions',
      conditions: [],
      destinations: [{ type: 'email', config: { to: 'x@example.com' } }],
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/monitors/:monitorId/rules (after create)', () => {
  it('returns the created rule', async () => {
    const res = await apiGet(`/api/monitors/${createdMonitorId}/rules`);
    expect(res.status).toBe(200);
    const body = await res.json() as { rules: { id: string }[] };
    const ids = body.rules.map(r => r.id);
    expect(ids).toContain(createdRuleId);
  });
});

describe('PATCH /api/monitors/:monitorId/rules/:ruleId', () => {
  it('updates the rule name', async () => {
    const res = await apiPatch(`/api/monitors/${createdMonitorId}/rules/${createdRuleId}`, {
      name: 'Updated High Latency',
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { rule: { name: string } };
    expect(body.rule.name).toBe('Updated High Latency');
  });

  it('disables the rule', async () => {
    const res = await apiPatch(`/api/monitors/${createdMonitorId}/rules/${createdRuleId}`, {
      enabled: false,
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { rule: { enabled: boolean } };
    expect(body.rule.enabled).toBe(false);
  });

  it('returns 404 for non-existent rule', async () => {
    const res = await apiPatch(
      `/api/monitors/${createdMonitorId}/rules/00000000-0000-0000-0000-000000000000`,
      { name: 'Ghost' },
    );
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/monitors/:monitorId/rules/:ruleId', () => {
  it('deletes the rule', async () => {
    const res = await apiDelete(`/api/monitors/${createdMonitorId}/rules/${createdRuleId}`);
    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 404 for already-deleted rule', async () => {
    const res = await apiDelete(`/api/monitors/${createdMonitorId}/rules/${createdRuleId}`);
    expect(res.status).toBe(404);
  });
});
