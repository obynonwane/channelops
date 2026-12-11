import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { notificationPreferences, users } from '../db/index.js';
import { getWallet, grantCredits } from '../services/credits.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const sent = vi.hoisted(() => [] as { to: string; subject: string; text?: string }[]);
vi.mock('../services/mailer.js', () => ({
  sendEmail: vi.fn(async (payload: { to: string; subject: string; text?: string }) => {
    sent.push(payload);
    return 'id';
  }),
}));

type RequestRow = { id: string; status: string; amount: number; approvedAmount: number | null; creditType: string };
type Listing = { pendingCount: number; requests: RequestRow[] };

let org: TestOrg;
let admin: TestMember;
let ann: TestMember;
let bob: TestMember;
const db = getDb();

beforeAll(async () => {
  org = await signUpTestOrg('request-a');
  ann = await addTestMember(org, 'request-ann', 'space_operator');
  bob = await addTestMember(org, 'request-bob', 'space_operator');
  admin = await addTestMember(org, 'request-admin', 'space_operator');
  await db.update(users).set({ orgRole: 'org_admin' }).where(eq(users.id, admin.userId));
  await grantCredits(db, {
    orgId: org.orgId,
    userId: null,
    type: 'sms',
    bucket: 'topup',
    amount: 50,
    reason: 'purchase',
  });
});

afterAll(async () => {
  await admin.remove();
  await ann.remove();
  await bob.remove();
  await removeTestOrg(org);
});

beforeEach(() => {
  sent.length = 0;
});

const ask = (who: TestMember, amount = 10, type = 'sms') =>
  who.call('POST', '/api/credits/requests', { type, amount, note: 'Launch week' });

async function listFor(who: { call: TestOrg['call'] }): Promise<Listing> {
  return (await (await who.call('GET', '/api/credits/requests')).json()) as Listing;
}

describe('asking for credits', () => {
  it('creates a pending request and emails the Org Owner and every Org Admin', async () => {
    const res = await ask(ann, 10);
    expect(res.status).toBe(201);
    expect(((await res.json()) as { request: RequestRow }).request).toMatchObject({ status: 'pending', amount: 10 });
    expect(sent).toHaveLength(2);
    expect(sent[0]?.subject).toMatch(/credits/i);
    expect(sent[0]?.text).toMatch(/Launch week/);
  });

  it('leaves out an admin who switched the credit request email off, and keeps the request', async () => {
    await db
      .insert(notificationPreferences)
      .values({ orgId: org.orgId, userId: admin.userId, emailOn: ['send_failed'], slackOn: [] });
    const res = await ask(bob, 5);
    expect(res.status).toBe(201);
    expect(sent).toHaveLength(1);
    await db.delete(notificationPreferences).where(eq(notificationPreferences.userId, admin.userId));
  });

  it('allows one waiting request per person and credit type', async () => {
    const again = await ask(ann, 4);
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: string }).error).toMatch(/already have a request/i);
    expect((await ask(ann, 4, 'email')).status).toBe(201);
    const [email] = (await listFor(ann)).requests.filter((r) => r.creditType === 'email');
    await org.call('POST', `/api/credits/requests/${email?.id}/decline`, {});
  });

  it('refuses an amount that is not a whole number above zero and an unknown credit type', async () => {
    expect((await ask(ann, 0)).status).toBe(400);
    expect((await ask(ann, 2.5)).status).toBe(400);
    expect((await ask(ann, 5, 'fax')).status).toBe(400);
  });

  it('shows an admin the count and every request, and a member only their own', async () => {
    const asAdmin = await listFor(org);
    expect(asAdmin.pendingCount).toBe(2);
    expect(asAdmin.requests).toHaveLength(3);
    const asAnn = await listFor(ann);
    expect(asAnn.requests).toHaveLength(2);
    expect(asAnn.pendingCount).toBe(1);
  });
});

describe('deciding a request', () => {
  it('approving moves the credits from the reserve to the person', async () => {
    const [first] = (await listFor(org)).requests.filter((r) => r.amount === 10);
    const res = await admin.call('POST', `/api/credits/requests/${first?.id}/approve`, {});
    expect(res.status).toBe(200);
    expect(await getWallet(db, org.orgId, ann.userId, 'sms')).toEqual({ allowance: 0, topup: 10 });
    expect(await getWallet(db, org.orgId, null, 'sms')).toEqual({ allowance: 0, topup: 40 });
    expect((await listFor(org)).pendingCount).toBe(1);
  });

  it('cannot be approved twice', async () => {
    const approved = (await listFor(org)).requests.find((r) => r.status === 'approved');
    const res = await admin.call('POST', `/api/credits/requests/${approved?.id}/approve`, {});
    expect(res.status).toBe(409);
    expect(await getWallet(db, org.orgId, ann.userId, 'sms')).toEqual({ allowance: 0, topup: 10 });
  });

  it('approves with a different amount', async () => {
    const pending = (await listFor(org)).requests.find((r) => r.status === 'pending');
    const res = await org.call('POST', `/api/credits/requests/${pending?.id}/approve`, { amount: 3 });
    expect(res.status).toBe(200);
    expect(await getWallet(db, org.orgId, bob.userId, 'sms')).toEqual({ allowance: 0, topup: 3 });
    const done = (await listFor(org)).requests.find((r) => r.id === pending?.id);
    expect(done).toMatchObject({ status: 'approved', amount: 5, approvedAmount: 3 });
  });

  it('declines without moving anything', async () => {
    const created = (await (await ask(ann, 7)).json()) as { request: RequestRow };
    const res = await org.call('POST', `/api/credits/requests/${created.request.id}/decline`, {});
    expect(res.status).toBe(200);
    expect(await getWallet(db, org.orgId, ann.userId, 'sms')).toEqual({ allowance: 0, topup: 10 });
    expect((await listFor(org)).requests.find((r) => r.id === created.request.id)?.status).toBe('declined');
  });

  it('tells the admin how far the reserve is short and leaves the request pending', async () => {
    const created = (await (await ask(ann, 900)).json()) as { request: RequestRow };
    const res = await org.call('POST', `/api/credits/requests/${created.request.id}/approve`, {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/hold 37.*short by 863/i);
    expect((await listFor(org)).requests.find((r) => r.id === created.request.id)?.status).toBe('pending');
  });

  it('says so when the person has left the team, and leaves the request to be declined', async () => {
    const leaver = await addTestMember(org, 'request-leaver', 'space_operator');
    const created = (await (await ask(leaver, 2)).json()) as { request: RequestRow };
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, leaver.userId));
    const res = await org.call('POST', `/api/credits/requests/${created.request.id}/approve`, {});
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/no longer on the team/i);
    expect((await org.call('POST', `/api/credits/requests/${created.request.id}/decline`, {})).status).toBe(200);
    await leaver.remove();
  });

  it('is for Org Owners and Org Admins only', async () => {
    const pending = (await listFor(org)).requests.find((r) => r.status === 'pending');
    expect((await ann.call('POST', `/api/credits/requests/${pending?.id}/approve`, {})).status).toBe(403);
    expect((await ann.call('POST', `/api/credits/requests/${pending?.id}/decline`, {})).status).toBe(403);
  });

  it('never lets one organisation decide another organisation request', async () => {
    const outsider = await signUpTestOrg('request-outsider');
    const pending = (await listFor(org)).requests.find((r) => r.status === 'pending');
    const res = await outsider.call('POST', `/api/credits/requests/${pending?.id}/decline`, {});
    expect(res.status).toBe(404);
    await removeTestOrg(outsider);
  });
});
