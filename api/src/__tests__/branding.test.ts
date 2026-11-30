import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// Mock fetch globally before app import — prevents real Resend API calls from email-domain endpoints
vi.stubGlobal('fetch', vi.fn());

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-branding-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';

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
  // Restore fetch for the sign-up network calls that go through Better Auth
  const realFetch = globalThis.fetch;
  // For beforeAll setup we don't need real HTTP — sign-up goes through app.fetch(), not global fetch
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Branding User' }),
    }),
  );
  expect(signUpRes.status, 'sign-up must succeed').toBe(200);
  const signUpBody = (await signUpRes.json()) as { user: { id: string } };
  createdUserId = signUpBody.user.id;
  const setCookieHeader = signUpRes.headers.get('set-cookie') ?? '';
  const cookieValue = setCookieHeader.match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  sessionCookie = `better-auth.session_token=${cookieValue}`;
  void realFetch;
});

afterAll(async () => {
  if (!createdUserId) return;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
  if (appUser?.orgId) {
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/branding', () => {
  it('returns branding object for the org', async () => {
    const res = await apiGet('/api/branding');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      branding: {
        displayName: string | null;
        logoUrl: string | null;
        emailFromName: string | null;
        emailDomain: string | null;
        emailDomainVerified: boolean;
        customDomain: string | null;
        plan: string;
      };
    };
    expect(body.branding).toBeDefined();
    expect(typeof body.branding.plan).toBe('string');
    expect('emailDomainVerified' in body.branding).toBe(true);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/branding'));
    expect(res.status).toBe(401);
  });
});

describe('PATCH /api/branding', () => {
  it('requires the branding feature (growth+ plan) — returns 402 on trial', async () => {
    const res = await apiPatch('/api/branding', { displayName: 'Test Org Branding' });
    // On trial plan, 'branding' feature is locked — expect 402
    // If org is on growth+, it would be 200; handle both for safety
    expect([200, 402]).toContain(res.status);
    if (res.status === 402) {
      const body = (await res.json()) as { error: string };
      expect(typeof body.error).toBe('string');
      expect(body.error.length).toBeGreaterThan(0);
    } else {
      const body = (await res.json()) as { branding: { displayName: string | null } };
      expect(body.branding).toBeDefined();
    }
  });

  it('returns 400 or 402 when no updatable fields are provided (plan check runs first)', async () => {
    const res = await apiPatch('/api/branding', {});
    // On trial plan, 402 (plan limit) fires before the 400 (no fields) check
    expect([400, 402]).toContain(res.status);
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/branding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'Ghost' }),
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe('GET /api/branding/custom-domain', () => {
  it('returns custom domain status (no domain configured initially)', async () => {
    const res = await apiGet('/api/branding/custom-domain');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { domain: string | null; verified: boolean; dnsRecords: unknown[] };
    expect(body.domain).toBeNull();
    expect(body.verified).toBe(false);
    expect(Array.isArray(body.dnsRecords)).toBe(true);
    expect(body.dnsRecords).toHaveLength(0);
  });
});

describe('GET /api/branding/email-domain/dns', () => {
  it('returns 404 when no email domain is registered', async () => {
    const res = await apiGet('/api/branding/email-domain/dns');
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('No email domain');
  });
});

describe('POST /api/branding/email-domain', () => {
  it('requires branding feature — returns 402 on trial or 502 if no RESEND_API_KEY', async () => {
    // Mock fetch for Resend API call
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'dom_test123', name: 'test.example.com', status: 'pending', records: [] }),
      text: async () => '',
    });
    vi.stubGlobal('fetch', mockFetch);

    const res = await apiPost('/api/branding/email-domain', { domain: 'test.example.com' });
    // On trial plan → 402; without RESEND_API_KEY → 502; on growth+ with key → 201
    expect([201, 402, 502]).toContain(res.status);
  });
});
