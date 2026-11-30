import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, scheduledReports } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-scheduled-reports-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';

let sessionCookie = '';
let createdUserId = '';
let createdOrgId = '';
let createdReportId = '';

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
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Scheduled Reports User' }),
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
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  await db.delete(scheduledReports).where(eq(scheduledReports.orgId, createdOrgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
  await db.delete(spaces).where(eq(spaces.orgId, createdOrgId));
  await db.delete(users).where(eq(users.orgId, createdOrgId));
  await db.delete(orgs).where(eq(orgs.id, createdOrgId));
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/scheduled-reports', () => {
  it('returns empty list initially', async () => {
    const res = await apiGet('/api/scheduled-reports');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reports: unknown[] };
    expect(Array.isArray(body.reports)).toBe(true);
    expect(body.reports).toHaveLength(0);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/scheduled-reports'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/scheduled-reports', () => {
  it('creates a weekly report and returns 201', async () => {
    const res = await apiPost('/api/scheduled-reports', {
      name: 'Weekly Partner Report',
      frequency: 'weekly',
      format: 'csv',
      recipientEmails: ['admin@example.com'],
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      report: {
        id: string;
        name: string;
        frequency: string;
        format: string;
        active: boolean;
        nextSendAt: string;
      };
    };
    expect(body.report.name).toBe('Weekly Partner Report');
    expect(body.report.frequency).toBe('weekly');
    expect(body.report.format).toBe('csv');
    expect(body.report.active).toBe(true);
    expect(body.report.nextSendAt).toBeTruthy();
    createdReportId = body.report.id;
  });

  it('creates a monthly report', async () => {
    const res = await apiPost('/api/scheduled-reports', {
      name: 'Monthly Summary',
      frequency: 'monthly',
      format: 'pdf',
      recipientEmails: ['ceo@example.com', 'cto@example.com'],
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { report: { frequency: string } };
    expect(body.report.frequency).toBe('monthly');
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPost('/api/scheduled-reports', {
      frequency: 'weekly',
      recipientEmails: ['a@b.com'],
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for empty recipientEmails', async () => {
    const res = await apiPost('/api/scheduled-reports', {
      name: 'No Recipients',
      frequency: 'weekly',
      recipientEmails: [],
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid frequency', async () => {
    const res = await apiPost('/api/scheduled-reports', {
      name: 'Bad Frequency',
      frequency: 'daily',
      recipientEmails: ['a@b.com'],
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid recipient email', async () => {
    const res = await apiPost('/api/scheduled-reports', {
      name: 'Bad Email',
      frequency: 'weekly',
      recipientEmails: ['not-an-email'],
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/scheduled-reports (after create)', () => {
  it('lists the created report', async () => {
    const res = await apiGet('/api/scheduled-reports');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reports: Array<{ id: string }> };
    const ids = body.reports.map((r) => r.id);
    expect(ids).toContain(createdReportId);
  });
});

describe('PATCH /api/scheduled-reports/:id', () => {
  it('updates the report name', async () => {
    const res = await apiPatch(`/api/scheduled-reports/${createdReportId}`, {
      name: 'Weekly Partner Report v2',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { report: { name: string } };
    expect(body.report.name).toBe('Weekly Partner Report v2');
  });

  it('deactivates the report', async () => {
    const res = await apiPatch(`/api/scheduled-reports/${createdReportId}`, { active: false });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { report: { active: boolean } };
    expect(body.report.active).toBe(false);
  });

  it('updates frequency and recalculates nextSendAt', async () => {
    const res = await apiPatch(`/api/scheduled-reports/${createdReportId}`, { frequency: 'monthly' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { report: { frequency: string; nextSendAt: string } };
    expect(body.report.frequency).toBe('monthly');
    expect(body.report.nextSendAt).toBeTruthy();
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiPatch('/api/scheduled-reports/00000000-0000-0000-0000-000000000000', {
      name: 'Ghost',
    });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/scheduled-reports/:id', () => {
  it('deletes the report and returns 204', async () => {
    const res = await apiDelete(`/api/scheduled-reports/${createdReportId}`);
    expect(res.status).toBe(204);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiDelete('/api/scheduled-reports/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });

  it('report no longer appears in list', async () => {
    const res = await apiGet('/api/scheduled-reports');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reports: Array<{ id: string }> };
    expect(body.reports.map((r) => r.id)).not.toContain(createdReportId);
  });
});
