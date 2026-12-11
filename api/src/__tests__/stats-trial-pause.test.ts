import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgs } from '../db/index.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;
let operator: TestMember;

beforeAll(async () => {
  org = await signUpTestOrg('stats-pause');
  operator = await addTestMember(org, 'stats-pause-op', 'space_operator');
});

afterAll(async () => {
  await operator.remove();
  await removeTestOrg(org);
});

const pauseOf = async (who: Pick<TestOrg, 'call'>) =>
  ((await (await who.call('GET', '/api/stats')).json()) as { trialPause: unknown }).trialPause;

describe('the trial pause on the dashboard numbers', () => {
  it('is empty when the trial is running', async () => {
    expect(await pauseOf(org)).toBeNull();
  });

  it('says why the trial clock is waiting and how many days are left, to every member', async () => {
    await db
      .update(orgs)
      .set({ trialPausedAt: new Date(), trialPausedReason: 'whatsapp_verification', trialDaysRemainingAtPause: 9 })
      .where(eq(orgs.id, org.orgId));
    expect(await pauseOf(operator)).toEqual({ reason: 'whatsapp_verification', daysLeft: 9 });
  });

  it('gives no number of days when none was saved, instead of inventing one', async () => {
    await db.update(orgs).set({ trialDaysRemainingAtPause: null }).where(eq(orgs.id, org.orgId));
    expect(await pauseOf(org)).toEqual({ reason: 'whatsapp_verification', daysLeft: null });
  });
});
