import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';

const validatePostResponseAsync = vi.fn();
vi.mock('@node-saml/node-saml', () => ({
  SAML: class {
    validatePostResponseAsync = validatePostResponseAsync;
  },
}));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const { app } = await import('../app.js');
const { getDb } = await import('../database.js');
const { baUser, baSession, users, orgs, spaces, spaceMembers, ssoConfigs } = await import('../db/index.js');

const TS = Date.now();
const DOMAIN = `sso-${TS}.test`;
const EMAIL = `vitest-saml-${TS}@${DOMAIN}`;
let userId = '';
let orgId = '';

async function waitForAppUser(id: string) {
  for (let i = 0; i < 100; i++) {
    const row = await getDb().query.users.findFirst({ where: eq(users.id, id) });
    if (row) return row;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('app user was not created');
}

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.9.0.1' },
      body: JSON.stringify({ email: EMAIL, password: 'Test!Password1234', firstName: 'Sam', lastName: 'Lee' }),
    }),
  );
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  orgId = (await waitForAppUser(userId)).orgId as string;
  const db = getDb();
  await db.update(orgs).set({ plan: 'enterprise' }).where(eq(orgs.id, orgId));
  await db.insert(ssoConfigs).values({
    orgId,
    idpSsoUrl: 'https://idp.example.com/sso',
    idpCertificate: 'CERT',
    emailDomain: DOMAIN,
    emailDomainVerified: true,
  });
});

afterAll(async () => {
  const db = getDb();
  await db.delete(ssoConfigs).where(eq(ssoConfigs.orgId, orgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
  await db.delete(spaces).where(eq(spaces.orgId, orgId));
  await db.delete(users).where(eq(users.orgId, orgId));
  await db.delete(orgs).where(eq(orgs.id, orgId));
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
});

describe('SAML sign-in session', () => {
  it('sets a cookie that Better Auth accepts, so the person is signed in', async () => {
    validatePostResponseAsync.mockResolvedValueOnce({ profile: { nameID: EMAIL } });
    const res = await app.fetch(
      new Request(`http://localhost/api/auth/saml/callback/${orgId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-forwarded-for': '10.9.0.2' },
        body: new URLSearchParams({ SAMLResponse: 'resp' }).toString(),
      }),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('/dashboard');
    const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect(cookie).toContain('session_token=');

    const session = await app.fetch(
      new Request('http://localhost/api/auth/get-session', {
        headers: { Cookie: cookie, 'x-forwarded-for': '10.9.0.3' },
      }),
    );
    const body = (await session.json()) as { user?: { email: string } } | null;
    expect(body?.user?.email).toBe(EMAIL);
  });
});
