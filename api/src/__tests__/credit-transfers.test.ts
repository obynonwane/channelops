import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { creditLedger, creditWallets } from '../db/index.js';
import { getWallet, grantCredits } from '../services/credits.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let ann: TestMember;
let bob: TestMember;
const db = getDb();
const PERIOD_END = new Date(Date.now() + 10 * 24 * 3600 * 1000);

beforeAll(async () => {
  org = await signUpTestOrg('transfer-a');
  other = await signUpTestOrg('transfer-b');
  ann = await addTestMember(org, 'transfer-ann', 'space_operator');
  bob = await addTestMember(org, 'transfer-bob', 'space_operator');
});

afterAll(async () => {
  await ann.remove();
  await bob.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
});

async function reserve(amount: number) {
  await grantCredits(db, { orgId: org.orgId, userId: null, type: 'sms', bucket: 'topup', amount, reason: 'purchase' });
}

async function giveAllowance(userId: string, amount: number, periodEnd: Date) {
  await grantCredits(db, {
    orgId: org.orgId,
    userId,
    type: 'sms',
    bucket: 'allowance',
    amount,
    reason: 'allowance_reset',
  });
  await db
    .update(creditWallets)
    .set({ allowancePeriodEnd: periodEnd })
    .where(
      and(eq(creditWallets.orgId, org.orgId), eq(creditWallets.userId, userId), eq(creditWallets.creditType, 'sms')),
    );
}

async function setPeriodEnd(userId: string, end: Date) {
  await db
    .update(creditWallets)
    .set({ allowancePeriodEnd: end })
    .where(
      and(eq(creditWallets.orgId, org.orgId), eq(creditWallets.userId, userId), eq(creditWallets.creditType, 'sms')),
    );
}

const allowance = (fromUserId: string, toUserId: string, amount: number) => ({
  kind: 'allowance',
  fromUserId,
  toUserId,
  type: 'sms',
  amount,
});

const fromReserve = (userId: string, amount: number) => ({ kind: 'reserve_to_person', userId, type: 'sms', amount });

describe('POST /api/credits/transfers: reserve to a person', () => {
  it('moves top-up credits from the reserve and writes a ledger row on each side', async () => {
    await reserve(40);
    const res = await org.call('POST', '/api/credits/transfers', fromReserve(ann.userId, 15));
    expect(res.status).toBe(200);
    expect(await getWallet(db, org.orgId, null, 'sms')).toEqual({ allowance: 0, topup: 25 });
    expect(await getWallet(db, org.orgId, ann.userId, 'sms')).toEqual({ allowance: 0, topup: 15 });
    const rows = await db.select().from(creditLedger).where(eq(creditLedger.orgId, org.orgId));
    const reasons = rows.filter((r) => r.reason === 'transfer_out' || r.reason === 'transfer_in');
    expect(reasons.map((r) => `${r.reason}:${r.amount}`).sort()).toEqual(['transfer_in:15', 'transfer_out:-15']);
    expect(reasons.every((r) => r.actorUserId === org.userId)).toBe(true);
    expect(new Set(reasons.map((r) => r.reference)).size).toBe(1);
  });

  it('refuses when the reserve is short and changes nothing', async () => {
    const res = await org.call('POST', '/api/credits/transfers', fromReserve(ann.userId, 500));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/hold 25.*short by 475/i);
    expect(await getWallet(db, org.orgId, null, 'sms')).toEqual({ allowance: 0, topup: 25 });
  });

  it('refuses someone who is not in the organisation', async () => {
    const res = await org.call('POST', '/api/credits/transfers', fromReserve(other.userId, 1));
    expect(res.status).toBe(404);
  });

  it('is for Org Owners and Org Admins only', async () => {
    const res = await ann.call('POST', '/api/credits/transfers', fromReserve(ann.userId, 1));
    expect(res.status).toBe(403);
    expect(await getWallet(db, org.orgId, ann.userId, 'sms')).toEqual({ allowance: 0, topup: 15 });
  });

  it('rejects an amount that is not a whole number above zero', async () => {
    expect((await org.call('POST', '/api/credits/transfers', fromReserve(ann.userId, 0))).status).toBe(400);
    expect((await org.call('POST', '/api/credits/transfers', fromReserve(ann.userId, 1.5))).status).toBe(400);
  });
});

describe('POST /api/credits/transfers: allowance between people', () => {
  it('moves unspent allowance and keeps the current period end', async () => {
    await giveAllowance(ann.userId, 20, PERIOD_END);
    const res = await org.call('POST', '/api/credits/transfers', {
      kind: 'allowance',
      fromUserId: ann.userId,
      toUserId: bob.userId,
      type: 'sms',
      amount: 8,
    });
    expect(res.status).toBe(200);
    expect(await getWallet(db, org.orgId, ann.userId, 'sms')).toEqual({ allowance: 12, topup: 15 });
    expect(await getWallet(db, org.orgId, bob.userId, 'sms')).toEqual({ allowance: 8, topup: 0 });
    const [bobWallet] = await db
      .select()
      .from(creditWallets)
      .where(and(eq(creditWallets.userId, bob.userId), eq(creditWallets.creditType, 'sms')));
    expect(bobWallet?.allowancePeriodEnd?.getTime()).toBe(PERIOD_END.getTime());
    const moved = await db
      .select()
      .from(creditLedger)
      .where(eq(creditLedger.walletId, bobWallet?.id ?? ''));
    expect(moved[0]).toMatchObject({ reason: 'transfer_in', bucket: 'allowance', amount: 8 });
    expect(moved[0]?.allowancePeriodEnd?.getTime()).toBe(PERIOD_END.getTime());
  });

  it('cannot take back a purchased top-up: only allowance moves', async () => {
    const res = await org.call('POST', '/api/credits/transfers', {
      kind: 'allowance',
      fromUserId: ann.userId,
      toUserId: bob.userId,
      type: 'sms',
      amount: 13,
    });
    expect(res.status).toBe(409);
    expect(await getWallet(db, org.orgId, ann.userId, 'sms')).toEqual({ allowance: 12, topup: 15 });
  });

  it('has no way to move a top-up from a person back to the reserve', async () => {
    const res = await org.call('POST', '/api/credits/transfers', {
      kind: 'person_to_reserve',
      userId: ann.userId,
      type: 'sms',
      amount: 1,
    });
    expect(res.status).toBe(400);
    expect(await getWallet(db, org.orgId, ann.userId, 'sms')).toEqual({ allowance: 12, topup: 15 });
  });

  it('refuses a move into a wallet whose allowance ends on a different day', async () => {
    await setPeriodEnd(bob.userId, new Date(PERIOD_END.getTime() + 24 * 3600 * 1000));
    const res = await org.call('POST', '/api/credits/transfers', allowance(ann.userId, bob.userId, 1));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/different day/i);
  });

  it('keeps the other person own period: an empty wallet that is still in a different period is refused', async () => {
    await setPeriodEnd(bob.userId, new Date(PERIOD_END.getTime() + 2 * 24 * 3600 * 1000));
    await db
      .update(creditWallets)
      .set({ allowanceBalance: 0 })
      .where(and(eq(creditWallets.userId, bob.userId), eq(creditWallets.creditType, 'sms')));
    const res = await org.call('POST', '/api/credits/transfers', allowance(ann.userId, bob.userId, 1));
    expect(res.status).toBe(409);
  });

  it('refuses allowance that has already expired', async () => {
    await setPeriodEnd(bob.userId, new Date(Date.now() - 1000));
    const res = await org.call('POST', '/api/credits/transfers', allowance(bob.userId, ann.userId, 8));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/expired/i);
  });

  it('is for Org Owners and Org Admins only', async () => {
    const res = await bob.call('POST', '/api/credits/transfers', {
      kind: 'allowance',
      fromUserId: ann.userId,
      toUserId: bob.userId,
      type: 'sms',
      amount: 1,
    });
    expect(res.status).toBe(403);
  });
});
