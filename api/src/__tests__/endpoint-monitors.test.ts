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
  endpointMonitorResults,
  endpointMonitorMaintenanceWindows,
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

const TEST_EMAIL = `vitest-monitors-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdMonitorId = '';
let createdWindowId = '';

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

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Monitors User' }),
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
    // Rules have FK to monitors, so delete conditions/destinations first
    const monitors = await db.query.endpointMonitors.findMany({
      where: eq(endpointMonitors.orgId, appUser.orgId),
    });
    for (const m of monitors) {
      const rules = await db.query.endpointMonitorRules.findMany({
        where: eq(endpointMonitorRules.monitorId, m.id),
      });
      for (const r of rules) {
        await db.delete(endpointMonitorRuleConditions).where(eq(endpointMonitorRuleConditions.ruleId, r.id));
        await db.delete(endpointMonitorRuleDestinations).where(eq(endpointMonitorRuleDestinations.ruleId, r.id));
      }
      await db.delete(endpointMonitorRules).where(eq(endpointMonitorRules.monitorId, m.id));
      await db.delete(endpointMonitorMaintenanceWindows).where(eq(endpointMonitorMaintenanceWindows.monitorId, m.id));
      await db.delete(endpointMonitorResults).where(eq(endpointMonitorResults.monitorId, m.id));
    }
    await db.delete(endpointMonitors).where(eq(endpointMonitors.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/endpoint-monitors', () => {
  it('returns 200 with empty monitors array initially', async () => {
    const res = await apiGet('/api/endpoint-monitors');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { monitors: unknown[] };
    expect(Array.isArray(body.monitors)).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/endpoint-monitors'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/endpoint-monitors', () => {
  it('creates a monitor and returns 201', async () => {
    const res = await apiPost('/api/endpoint-monitors', {
      name: 'Test Monitor',
      url: 'https://example.com',
      method: 'GET',
      intervalSeconds: 60,
      timeoutMs: 5000,
      expectedStatus: 200,
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { monitor: { id: string; name: string; url: string } };
    expect(body.monitor.id).toBeTruthy();
    expect(body.monitor.name).toBe('Test Monitor');
    expect(body.monitor.url).toBe('https://example.com');
    createdMonitorId = body.monitor.id;
  });

  it('returns 400 for invalid URL', async () => {
    const res = await apiPost('/api/endpoint-monitors', {
      name: 'Bad Monitor',
      url: 'not-a-url',
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for intervalSeconds below minimum', async () => {
    const res = await apiPost('/api/endpoint-monitors', {
      name: 'Too Fast',
      url: 'https://example.com',
      intervalSeconds: 5,
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/endpoint-monitors/:id', () => {
  it('returns monitor with results and maintenanceWindows', async () => {
    const res = await apiGet(`/api/endpoint-monitors/${createdMonitorId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { monitor: { id: string }; results: unknown[]; maintenanceWindows: unknown[] };
    expect(body.monitor.id).toBe(createdMonitorId);
    expect(Array.isArray(body.results)).toBe(true);
    expect(Array.isArray(body.maintenanceWindows)).toBe(true);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiGet('/api/endpoint-monitors/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/endpoint-monitors/:id', () => {
  it('updates the monitor name', async () => {
    const res = await apiPatch(`/api/endpoint-monitors/${createdMonitorId}`, { name: 'Updated Monitor' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { monitor: { name: string } };
    expect(body.monitor.name).toBe('Updated Monitor');
  });
});

describe('POST /api/endpoint-monitors/:id/pause', () => {
  it('pauses the monitor', async () => {
    const res = await apiPost(`/api/endpoint-monitors/${createdMonitorId}/pause`, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; paused: boolean };
    expect(body.ok).toBe(true);
    expect(body.paused).toBe(true);
  });
});

describe('POST /api/endpoint-monitors/:id/resume', () => {
  it('resumes the monitor', async () => {
    const res = await apiPost(`/api/endpoint-monitors/${createdMonitorId}/resume`, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; paused: boolean };
    expect(body.ok).toBe(true);
    expect(body.paused).toBe(false);
  });
});

describe('GET /api/endpoint-monitors/:id/history', () => {
  it('returns empty history for a fresh monitor', async () => {
    const res = await apiGet(`/api/endpoint-monitors/${createdMonitorId}/history`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { history: unknown[] };
    expect(Array.isArray(body.history)).toBe(true);
  });
});

describe('GET /api/endpoint-monitors/:id/incidents', () => {
  it('returns empty incidents for a fresh monitor', async () => {
    const res = await apiGet(`/api/endpoint-monitors/${createdMonitorId}/incidents`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { incidents: unknown[] };
    expect(Array.isArray(body.incidents)).toBe(true);
  });
});

describe('POST /api/endpoint-monitors/:id/maintenance', () => {
  it('creates a maintenance window', async () => {
    const startsAt = new Date().toISOString();
    const endsAt = new Date(Date.now() + 3600000).toISOString();
    const res = await apiPost(`/api/endpoint-monitors/${createdMonitorId}/maintenance`, {
      label: 'Planned downtime',
      startsAt,
      endsAt,
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { window: { id: string } };
    expect(body.window.id).toBeTruthy();
    createdWindowId = body.window.id;
  });

  it('returns 400 when endsAt is before startsAt', async () => {
    const now = new Date();
    const res = await apiPost(`/api/endpoint-monitors/${createdMonitorId}/maintenance`, {
      startsAt: new Date(now.getTime() + 3600000).toISOString(),
      endsAt: now.toISOString(),
    });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/endpoint-monitors/:id/maintenance/:windowId', () => {
  it('deletes the maintenance window', async () => {
    const res = await apiDelete(`/api/endpoint-monitors/${createdMonitorId}/maintenance/${createdWindowId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });
});

describe('POST /api/endpoint-monitors/:id/test', () => {
  it('runs a test check with mocked fetch and returns isUp', async () => {
    // Mock global fetch so no real HTTP is made
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'text/plain' },
      text: async () => 'OK',
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await apiPost(`/api/endpoint-monitors/${createdMonitorId}/test`, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { isUp: boolean; statusCode: number; checkResults: unknown[] };
    expect(typeof body.isUp).toBe('boolean');
    expect(Array.isArray(body.checkResults)).toBe(true);

    vi.unstubAllGlobals();
  });
});

describe('DELETE /api/endpoint-monitors/:id', () => {
  it('deletes the monitor', async () => {
    const res = await apiDelete(`/api/endpoint-monitors/${createdMonitorId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiDelete('/api/endpoint-monitors/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
