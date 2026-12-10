import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { grantCredits } from '../services/credits.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

type Wallet = { type: string; allowance: number; topup: number };
type Body = { wallets: Wallet[]; reserve?: Wallet[] };

let org: TestOrg;
let other: TestOrg;
let member: TestMember;
const db = getDb();

beforeAll(async () => {
  org = await signUpTestOrg('credits-route-a');
  other = await signUpTestOrg('credits-route-b');
  member = await addTestMember(org, 'credits-route-member', 'space_operator');
  await grantCredits(db, {
    orgId: org.orgId,
    userId: org.userId,
    type: 'sms',
    bucket: 'topup',
    amount: 5,
    reason: 'purchase',
  });
  await grantCredits(db, {
    orgId: org.orgId,
    userId: null,
    type: 'sms',
    bucket: 'topup',
    amount: 70,
    reason: 'purchase',
  });
  await grantCredits(db, {
    orgId: other.orgId,
    userId: other.userId,
    type: 'sms',
    bucket: 'topup',
    amount: 9,
    reason: 'purchase',
  });
});

afterAll(async () => {
  await member.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
});

describe('GET /api/credits', () => {
  it('needs a signed-in user', async () => {
    const res = await app.fetch(new Request('http://localhost/api/credits'));
    expect(res.status).toBe(401);
  });

  it('lists the caller wallets for every credit type, with zeros for the ones never used', async () => {
    const res = await org.call('GET', '/api/credits');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Body;
    expect(body.wallets.map((w) => w.type)).toEqual(['email', 'sms', 'whatsapp', 'line', 'viber', 'ai']);
    expect(body.wallets.find((w) => w.type === 'sms')).toEqual({ type: 'sms', allowance: 0, topup: 5 });
    expect(body.wallets.find((w) => w.type === 'email')).toEqual({ type: 'email', allowance: 0, topup: 0 });
  });

  it('never shows another organisation credits', async () => {
    const body = (await (await other.call('GET', '/api/credits')).json()) as Body;
    expect(body.wallets.find((w) => w.type === 'sms')).toEqual({ type: 'sms', allowance: 0, topup: 9 });
  });

  it('shows the organisation reserve to an owner or admin only', async () => {
    const owner = (await (await org.call('GET', '/api/credits')).json()) as Body;
    expect(owner.reserve?.find((w) => w.type === 'sms')).toEqual({ type: 'sms', allowance: 0, topup: 70 });
    const operator = (await (await member.call('GET', '/api/credits')).json()) as Body;
    expect(operator.reserve).toBeUndefined();
    expect(operator.wallets.find((w) => w.type === 'sms')).toEqual({ type: 'sms', allowance: 0, topup: 0 });
  });
});
