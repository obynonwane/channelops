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
  partnerFieldDefinitions,
  partnerSegments,
  auditLog,
} from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-persona-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let createdSpaceId = '';
let createdFieldDefId = '';
let createdSegmentId = '';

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
    new Request(`http://localhost${path}`, { method: 'DELETE', headers: { Cookie: sessionCookie } }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Persona User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = await signUpRes.json() as { user: { id: string } };
  createdUserId = signUpBody.user.id;
  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;

  // Get the spaceId created by the signup hook
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    const space = await db.query.spaces.findFirst({ where: eq(spaces.orgId, appUser.orgId) });
    createdSpaceId = space?.id ?? '';
  }
  expect(createdSpaceId, 'spaceId must be set from beforeAll').toBeTruthy();
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    if (createdSpaceId) {
      await db.delete(partnerSegments).where(eq(partnerSegments.spaceId, createdSpaceId));
      await db.delete(partnerFieldDefinitions).where(eq(partnerFieldDefinitions.spaceId, createdSpaceId));
    }
    await db.delete(auditLog).where(eq(auditLog.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

// ── Field Definitions ──────────────────────────────────────────────────────────

describe('GET /api/personalization/spaces/:spaceId/field-definitions', () => {
  it('returns empty field definitions initially', async () => {
    const res = await apiGet(`/api/personalization/spaces/${createdSpaceId}/field-definitions`);
    expect(res.status).toBe(200);
    const body = await res.json() as { fieldDefinitions: unknown[] };
    expect(Array.isArray(body.fieldDefinitions)).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(
      new Request(`http://localhost/api/personalization/spaces/${createdSpaceId}/field-definitions`),
    );
    expect(res.status).toBe(401);
  });

  it('returns 404 for non-existent space', async () => {
    const res = await apiGet('/api/personalization/spaces/00000000-0000-0000-0000-000000000000/field-definitions');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/personalization/spaces/:spaceId/field-definitions', () => {
  it('creates a field definition and returns 201', async () => {
    const res = await apiPost(`/api/personalization/spaces/${createdSpaceId}/field-definitions`, {
      slug: 'tier',
      label: 'Tier',
      fieldType: 'text',
      required: false,
    });
    expect(res.status).toBe(201);
    const body = await res.json() as { fieldDefinition: { id: string; slug: string; label: string } };
    expect(body.fieldDefinition.id).toBeTruthy();
    expect(body.fieldDefinition.slug).toBe('tier');
    expect(body.fieldDefinition.label).toBe('Tier');
    createdFieldDefId = body.fieldDefinition.id;
  });

  it('returns 409 for duplicate slug in same space', async () => {
    const res = await apiPost(`/api/personalization/spaces/${createdSpaceId}/field-definitions`, {
      slug: 'tier',
      label: 'Tier Duplicate',
      fieldType: 'text',
      required: false,
    });
    expect(res.status).toBe(409);
  });

  it('returns 400 for invalid slug (uppercase)', async () => {
    const res = await apiPost(`/api/personalization/spaces/${createdSpaceId}/field-definitions`, {
      slug: 'InvalidSlug',
      label: 'Bad',
      fieldType: 'text',
      required: false,
    });
    expect(res.status).toBe(400);
  });

  it('returns 400 for missing label', async () => {
    const res = await apiPost(`/api/personalization/spaces/${createdSpaceId}/field-definitions`, {
      slug: 'nolabel',
      fieldType: 'text',
    });
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/personalization/spaces/:spaceId/field-definitions/:id', () => {
  it('updates the field label', async () => {
    const res = await apiPut(
      `/api/personalization/spaces/${createdSpaceId}/field-definitions/${createdFieldDefId}`,
      { label: 'Customer Tier', required: true },
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { fieldDefinition: { label: string; required: boolean } };
    expect(body.fieldDefinition.label).toBe('Customer Tier');
    expect(body.fieldDefinition.required).toBe(true);
  });

  it('returns 404 for non-existent field def', async () => {
    const res = await apiPut(
      `/api/personalization/spaces/${createdSpaceId}/field-definitions/00000000-0000-0000-0000-000000000000`,
      { label: 'Ghost', required: false },
    );
    expect(res.status).toBe(404);
  });
});

// ── Segments ──────────────────────────────────────────────────────────────────

describe('GET /api/personalization/spaces/:spaceId/segments', () => {
  it('returns empty segments initially', async () => {
    const res = await apiGet(`/api/personalization/spaces/${createdSpaceId}/segments`);
    expect(res.status).toBe(200);
    const body = await res.json() as { segments: unknown[] };
    expect(Array.isArray(body.segments)).toBe(true);
  });
});

describe('POST /api/personalization/spaces/:spaceId/segments', () => {
  it('creates a segment and returns 201', async () => {
    const res = await apiPost(`/api/personalization/spaces/${createdSpaceId}/segments`, {
      name: 'Enterprise',
      rules: [],
    });
    expect(res.status).toBe(201);
    const body = await res.json() as { segment: { id: string; name: string } };
    expect(body.segment.id).toBeTruthy();
    expect(body.segment.name).toBe('Enterprise');
    createdSegmentId = body.segment.id;
  });

  it('returns 400 for missing name', async () => {
    const res = await apiPost(`/api/personalization/spaces/${createdSpaceId}/segments`, {
      rules: [],
    });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/personalization/spaces/:spaceId/segments/:id/partners', () => {
  it('returns empty partner match for a fresh segment with no rules', async () => {
    const res = await apiGet(
      `/api/personalization/spaces/${createdSpaceId}/segments/${createdSegmentId}/partners`,
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { partnerIds: string[]; count: number };
    expect(Array.isArray(body.partnerIds)).toBe(true);
    expect(typeof body.count).toBe('number');
  });

  it('returns 404 for non-existent segment', async () => {
    const res = await apiGet(
      `/api/personalization/spaces/${createdSpaceId}/segments/00000000-0000-0000-0000-000000000000/partners`,
    );
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/personalization/spaces/:spaceId/segments/:id', () => {
  it('updates the segment name and rules', async () => {
    const res = await apiPut(
      `/api/personalization/spaces/${createdSpaceId}/segments/${createdSegmentId}`,
      {
        name: 'Enterprise Updated',
        rules: [{ field: 'tier', op: 'is', value: 'enterprise' }],
      },
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { segment: { name: string } };
    expect(body.segment.name).toBe('Enterprise Updated');
  });
});

describe('DELETE /api/personalization/spaces/:spaceId/segments/:id', () => {
  it('deletes the segment', async () => {
    const res = await apiDelete(
      `/api/personalization/spaces/${createdSpaceId}/segments/${createdSegmentId}`,
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean };
    expect(body.ok).toBe(true);
  });
});

describe('DELETE /api/personalization/spaces/:spaceId/field-definitions/:id', () => {
  it('deletes the field definition', async () => {
    const res = await apiDelete(
      `/api/personalization/spaces/${createdSpaceId}/field-definitions/${createdFieldDefId}`,
    );
    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean };
    expect(body.ok).toBe(true);
  });
});
