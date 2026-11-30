import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, announcementTemplates } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-templates-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdTemplateId = '';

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
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Templates User' }),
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
    await db.delete(announcementTemplates).where(eq(announcementTemplates.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/announcement-templates', () => {
  it('returns 200 with empty templates array initially', async () => {
    const res = await apiGet('/api/announcement-templates');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { templates: unknown[] };
    expect(Array.isArray(body.templates)).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/announcement-templates'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/announcement-templates', () => {
  it('creates a template and returns 201', async () => {
    const res = await apiPost('/api/announcement-templates', {
      name: 'Monthly Maintenance',
      source: 'We will be performing maintenance on **{date}** from {start} to {end}.',
      category: 'maintenance',
      description: 'Standard maintenance notification template',
      visibility: 'org',
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { template: { id: string; name: string; visibility: string } };
    expect(body.template.name).toBe('Monthly Maintenance');
    expect(body.template.visibility).toBe('org');
    createdTemplateId = body.template.id;
  });

  it('creates a personal visibility template', async () => {
    const res = await apiPost('/api/announcement-templates', {
      name: 'My Personal Template',
      source: 'Personal message content.',
      visibility: 'personal',
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { template: { visibility: string } };
    expect(body.template.visibility).toBe('personal');
  });

  it('defaults visibility to org when not specified', async () => {
    const res = await apiPost('/api/announcement-templates', {
      name: 'Default Visibility',
      source: 'Some content.',
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { template: { visibility: string } };
    expect(body.template.visibility).toBe('org');
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPost('/api/announcement-templates', { source: 'No name.' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for missing source', async () => {
    const res = await apiPost('/api/announcement-templates', { name: 'No source' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/announcement-templates/:id', () => {
  it('returns the template by id', async () => {
    const res = await apiGet(`/api/announcement-templates/${createdTemplateId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { template: { id: string; name: string } };
    expect(body.template.id).toBe(createdTemplateId);
    expect(body.template.name).toBe('Monthly Maintenance');
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiGet('/api/announcement-templates/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/announcement-templates/:id', () => {
  it('updates the template name', async () => {
    const res = await apiPatch(`/api/announcement-templates/${createdTemplateId}`, {
      name: 'Monthly Maintenance v2',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { template: { name: string } };
    expect(body.template.name).toBe('Monthly Maintenance v2');
  });

  it('updates the source content', async () => {
    const res = await apiPatch(`/api/announcement-templates/${createdTemplateId}`, {
      source: 'Updated maintenance message content.',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { template: { source: string } };
    expect(body.template.source).toBe('Updated maintenance message content.');
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiPatch('/api/announcement-templates/00000000-0000-0000-0000-000000000000', {
      name: 'Ghost',
    });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/announcement-templates/:id', () => {
  it('deletes the template', async () => {
    const res = await apiDelete(`/api/announcement-templates/${createdTemplateId}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 404 for non-existent id', async () => {
    const res = await apiDelete('/api/announcement-templates/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });
});
