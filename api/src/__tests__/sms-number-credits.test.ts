import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { getDb } from '../database.js';
import { creditLedger, creditRates, creditWallets, smsNumbers } from '../db/index.js';
import { getWallet, grantCredits } from '../services/credits.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;
let operator: TestMember;
let savedRates: Array<typeof creditRates.$inferSelect> = [];
const fetchMock = vi.fn();

const sharedSms = async () => {
  const w = await getWallet(db, org.orgId, null, 'sms');
  return w.allowance + w.topup;
};
const giveShared = (amount: number) =>
  grantCredits(db, { orgId: org.orgId, userId: null, type: 'sms', bucket: 'topup', amount, reason: 'purchase' });
const numbers = () => db.select().from(smsNumbers).where(eq(smsNumbers.orgId, org.orgId));

beforeAll(async () => {
  org = await signUpTestOrg('sms-number');
  operator = await addTestMember(org, 'sms-number-op', 'space_operator');
  savedRates = await db.select().from(creditRates).where(eq(creditRates.creditType, 'sms'));
});

beforeEach(async () => {
  await db.delete(creditRates).where(like(creditRates.category, 'number_%'));
  await db.insert(creditRates).values({ creditType: 'sms', country: 'XX', category: 'number_3mo', creditsPerSend: 45 });
  vi.stubEnv('TWILIO_ACCOUNT_SID', 'AC123');
  vi.stubEnv('TWILIO_AUTH_TOKEN', 'tok');
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async () => new Response(JSON.stringify({ sid: 'PN1', phone_number: '+14155550100' }), { status: 201 }),
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.delete(smsNumbers).where(eq(smsNumbers.orgId, org.orgId));
  await db.delete(creditLedger).where(eq(creditLedger.orgId, org.orgId));
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
});

afterAll(async () => {
  await db.delete(creditRates).where(like(creditRates.category, 'number_%'));
  const old = savedRates.filter((r) => r.category.startsWith('number_'));
  if (old.length > 0) await db.insert(creditRates).values(old);
  await operator.remove();
  await removeTestOrg(org);
});

describe('renting a dedicated SMS number', () => {
  it('is paid from the team shared SMS credits', async () => {
    await giveShared(100);
    const res = await org.call('POST', '/api/sms/number/activate', { months: 3 });
    expect(res.status).toBe(200);
    expect(await sharedSms()).toBe(55);
    expect((await numbers())[0]?.phoneNumber).toBe('+14155550100');
  });

  it('is refused with a plain message, and nothing is rented, when the shared credits are short', async () => {
    await giveShared(10);
    const res = await org.call('POST', '/api/sms/number/activate', { months: 3 });
    expect(res.status).toBe(402);
    expect(((await res.json()) as { error: string }).error).toMatch(/Not enough SMS credits.*short by 35/);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await sharedSms()).toBe(10);
  });

  it('gives the credits back when the phone company cannot provide a number', async () => {
    await giveShared(100);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: 'No numbers' }), { status: 400 }));
    const res = await org.call('POST', '/api/sms/number/activate', { months: 3 });
    expect(res.status).toBe(502);
    expect(await sharedSms()).toBe(100);
    expect(await numbers()).toHaveLength(0);
  });

  it('says so when staff have not set a price for that length', async () => {
    await giveShared(100);
    const res = await org.call('POST', '/api/sms/number/activate', { months: 6 });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/No credit price is set for SMS numbers/);
    expect(await sharedSms()).toBe(100);
  });

  it('is for owners and admins only', async () => {
    await giveShared(100);
    const res = await operator.call('POST', '/api/sms/number/activate', { months: 3 });
    expect(res.status).toBe(403);
    expect(await sharedSms()).toBe(100);
  });

  it('is paid again on renewal, and the number keeps counting from its end date', async () => {
    await giveShared(100);
    await org.call('POST', '/api/sms/number/activate', { months: 3 });
    const before = (await numbers())[0]!.expiresAt.getTime();
    const res = await org.call('POST', '/api/sms/number/renew', { months: 3 });
    expect(res.status).toBe(200);
    expect(await sharedSms()).toBe(10);
    expect((await numbers())[0]!.expiresAt.getTime()).toBeGreaterThan(before);
  });

  it('shows the price of each length and the shared SMS credits left', async () => {
    await giveShared(100);
    const res = await org.call('GET', '/api/sms/number');
    const body = (await res.json()) as { prices: Record<string, number | null>; credits: number };
    expect(body.prices['3']).toBe(45);
    expect(body.prices['6']).toBeNull();
    expect(body.credits).toBe(100);
  });
});

describe('renting a number, more cases', () => {
  it('never rents two numbers, or charges twice, when two requests arrive together', async () => {
    await giveShared(100);
    const [a, b] = await Promise.all([
      org.call('POST', '/api/sms/number/activate', { months: 3 }),
      org.call('POST', '/api/sms/number/activate', { months: 3 }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await numbers()).toHaveLength(1);
    expect(await sharedSms()).toBe(55);
  });

  it('adds the months of each renewal when two arrive together', async () => {
    await giveShared(200);
    await org.call('POST', '/api/sms/number/activate', { months: 3 });
    const before = (await numbers())[0]!.expiresAt;
    await Promise.all([
      org.call('POST', '/api/sms/number/renew', { months: 3 }),
      org.call('POST', '/api/sms/number/renew', { months: 3 }),
    ]);
    const after = (await numbers())[0]!.expiresAt;
    const monthsAdded =
      (after.getUTCFullYear() - before.getUTCFullYear()) * 12 + after.getUTCMonth() - before.getUTCMonth();
    expect(monthsAdded).toBe(6);
    expect(await sharedSms()).toBe(65);
  });

  it('shows the phone company error in plain words, not its own text', async () => {
    await giveShared(100);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: 'Unable to create record: code 21452' }), { status: 400 }),
    );
    const res = await org.call('POST', '/api/sms/number/activate', { months: 3 });
    expect(((await res.json()) as { error: string }).error).toBe(
      'We could not get a phone number right now. Your credits were not used.',
    );
  });

  it('tells the page whether the person can rent a number', async () => {
    const owner = (await (await org.call('GET', '/api/sms/number')).json()) as { canManage: boolean };
    const member = (await (await operator.call('GET', '/api/sms/number')).json()) as { canManage: boolean };
    expect(owner.canManage).toBe(true);
    expect(member.canManage).toBe(false);
  });
});
