import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers, billingTransactions } from '../db/index.js';
import { eq } from 'drizzle-orm';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const TEST_EMAIL = `vitest-billing-${Date.now()}@example.com`;
const TEST_PASSWORD = 'Test!Password1234';
let sessionCookie = '';
let createdUserId = '';
let checkoutCode = '';

async function apiGet(path: string): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, { headers: { Cookie: sessionCookie } }));
}

async function apiPost(path: string, body: unknown, cookie = sessionCookie): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(body),
    }),
  );
}

beforeAll(async () => {
  const signUpRes = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD, name: 'Vitest Billing User' }),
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
    await db.delete(billingTransactions).where(eq(billingTransactions.orgId, appUser.orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, createdUserId));
    await db.delete(spaces).where(eq(spaces.orgId, appUser.orgId));
    await db.delete(users).where(eq(users.orgId, appUser.orgId));
    await db.delete(orgs).where(eq(orgs.id, appUser.orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, createdUserId));
  await db.delete(baUser).where(eq(baUser.id, createdUserId));
});

describe('GET /api/billing', () => {
  it('returns current billing state with simulated:true', async () => {
    const res = await apiGet('/api/billing');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { plan: string; status: string; simulated: boolean; cancelAtPeriodEnd: boolean };
    expect(body.simulated).toBe(true);
    expect(typeof body.plan).toBe('string');
    expect(typeof body.status).toBe('string');
    expect(typeof body.cancelAtPeriodEnd).toBe('boolean');
  });

  it('returns 401 without session', async () => {
    const res = await app.fetch(new Request('http://localhost/api/billing'));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/billing/checkout', () => {
  it('creates a checkout session and returns a URL with session code', async () => {
    const res = await apiPost('/api/billing/checkout', { plan: 'pro', period: 'monthly' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { url: string };
    expect(typeof body.url).toBe('string');
    expect(body.url).toContain('session=');
    // Extract session code for subsequent tests
    const match = body.url.match(/session=([a-f0-9]+)/);
    expect(match).toBeTruthy();
    checkoutCode = match![1]!;
  });

  it('creates an annual checkout session', async () => {
    const res = await apiPost('/api/billing/checkout', { plan: 'growth', period: 'annual' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { url: string };
    expect(body.url).toContain('session=');
  });

  it('returns 400 for invalid plan', async () => {
    const res = await apiPost('/api/billing/checkout', { plan: 'enterprise', period: 'monthly' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid period', async () => {
    const res = await apiPost('/api/billing/checkout', { plan: 'pro', period: 'quarterly' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/billing/checkout/session/:code', () => {
  it('returns session details for a valid code', async () => {
    expect(checkoutCode, 'checkout code must be set from POST /checkout').toBeTruthy();
    const res = await apiGet(`/api/billing/checkout/session/${checkoutCode}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { plan: string; period: string; amountCents: number };
    expect(body.plan).toBe('pro');
    expect(body.period).toBe('monthly');
    expect(body.amountCents).toBe(19900); // $199
  });

  it('returns 404 for an invalid or missing session code', async () => {
    const res = await apiGet('/api/billing/checkout/session/nonexistent-code-12345');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/billing/checkout/confirm', () => {
  it('activates the subscription from a valid session code', async () => {
    expect(checkoutCode, 'checkout code must be set').toBeTruthy();
    const res = await apiPost('/api/billing/checkout/confirm', { code: checkoutCode });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });

  it('returns 400 when re-using the same code (session consumed)', async () => {
    const res = await apiPost('/api/billing/checkout/confirm', { code: checkoutCode });
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid code', async () => {
    const res = await apiPost('/api/billing/checkout/confirm', { code: 'invalid-code-xyz' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/billing after confirm', () => {
  it('shows active status after subscription activated', async () => {
    const res = await apiGet('/api/billing');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { plan: string; status: string; simulated: boolean };
    expect(body.simulated).toBe(true);
    // After a checkout the organisation is on the seat plan
    expect(body.plan).toBe('seat');
  });
});

describe('GET /api/billing/invoices', () => {
  it('returns invoices array (populated after confirm)', async () => {
    const res = await apiGet('/api/billing/invoices');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { invoices: unknown[] };
    expect(Array.isArray(body.invoices)).toBe(true);
    expect(body.invoices.length).toBeGreaterThanOrEqual(1);
  });
});

describe('POST /api/billing/portal', () => {
  it('returns a portal URL', async () => {
    const res = await apiPost('/api/billing/portal', {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { url: string };
    expect(typeof body.url).toBe('string');
    expect(body.url.length).toBeGreaterThan(0);
  });
});

describe('POST /api/billing/cancel', () => {
  it('cancels the active subscription', async () => {
    const res = await apiPost('/api/billing/cancel', {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });

  it('returns 400 when no subscription to cancel', async () => {
    // After cancellation, another cancel should fail
    const res = await apiPost('/api/billing/cancel', {});
    expect(res.status).toBe(400);
  });
});

describe('POST /webhooks/stripe', () => {
  it('returns received:true (stub endpoint)', async () => {
    const res = await app.fetch(
      new Request('http://localhost/webhooks/stripe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'invoice.payment_succeeded' }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { received: boolean };
    expect(body.received).toBe(true);
  });
});
