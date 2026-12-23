import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// Mock fetch globally before app import — prevents real Resend API calls from email-domain endpoints
vi.stubGlobal('fetch', vi.fn());

vi.mock('../lib/object-storage.js', () => ({
  storageConfigured: () => true,
  putObject: vi.fn().mockResolvedValue(undefined),
  deleteObject: vi.fn().mockResolvedValue(undefined),
  getObjectBytes: vi.fn(),
  publicUrlFor: (key: string) => `https://files.example.test/${key}`,
}));

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, platformConnections } from '../db/index.js';
import { eq } from 'drizzle-orm';

const TEST_EMAIL = `vitest-branding-logo-${Date.now()}@example.com`;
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
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Branding Logo User' }),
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
    await db.delete(platformConnections).where(eq(platformConnections.orgId, appUser.orgId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

async function upload(type: string, bytes: Uint8Array): Promise<Response> {
  const form = new FormData();
  form.set('file', new File([bytes as BlobPart], 'logo', { type }));
  return app.fetch(
    new Request('http://localhost/api/branding/logo', {
      method: 'POST',
      headers: { Cookie: sessionCookie },
      body: form,
    }),
  );
}

type BrandingBody = { branding: { logoUrl: string | null; logoIsJpeg: boolean; slackNeedsReconnect: boolean } };

describe('logo routes', () => {
  it('rejects a type that is not PNG or JPG', async () => {
    const res = await upload('image/gif', new Uint8Array([1, 2]));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('Use a PNG or JPG picture.');
  });

  it('rejects a file over 1 MB', async () => {
    const res = await upload('image/png', new Uint8Array(1024 * 1024 + 1));
    expect(res.status).toBe(400);
  });

  it('requires a signed-in session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/branding/logo', { method: 'POST' }));
    expect(res.status).toBe(401);
  });

  it('saves a JPG, reports it as a JPG, then removes it', async () => {
    const res = await upload('image/jpeg', new Uint8Array([1, 2, 3]));
    expect(res.status).toBe(201);
    const { logoUrl } = (await res.json()) as { logoUrl: string };
    expect(logoUrl).toMatch(/^https:\/\/files\.example\.test\/logos\/.+\.jpg$/);

    const read = (await (await apiGet('/api/branding')).json()) as BrandingBody;
    expect(read.branding.logoUrl).toBe(logoUrl);
    expect(read.branding.logoIsJpeg).toBe(true);

    expect((await apiDelete('/api/branding/logo')).status).toBe(204);
    const after = (await (await apiGet('/api/branding')).json()) as BrandingBody;
    expect(after.branding.logoUrl).toBeNull();
    expect(after.branding.logoIsJpeg).toBe(false);
  });
});

describe('GET /api/branding slackNeedsReconnect', () => {
  it('is false with no Slack connection, true for one without the permission, false once it has it', async () => {
    const read = async () =>
      ((await (await apiGet('/api/branding')).json()) as BrandingBody).branding.slackNeedsReconnect;
    expect(await read()).toBe(false);

    const db = getDb();
    const appUser = await db.query.users.findFirst({ where: eq(users.id, createdUserId) });
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: appUser!.orgId!, platform: 'slack', name: 'Slack', meta: { grantedScopes: ['chat:write'] } })
      .returning();
    expect(await read()).toBe(true);

    await db
      .update(platformConnections)
      .set({ meta: { grantedScopes: ['chat:write', 'chat:write.customize'] } })
      .where(eq(platformConnections.id, conn!.id));
    expect(await read()).toBe(false);
  });
});
