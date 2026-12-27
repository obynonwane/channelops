import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb } from '../database.js';
import { creditLedger, creditWallets } from '../db/index.js';
import { chargeCreditsAllowingDebt, closeSeatWallets, getWallet, grantCredits } from '../services/credits.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('in-credits');
});
afterAll(async () => {
  await removeTestOrg(org);
});

const owner = () => ({ orgId: org.orgId, userId: org.userId, type: 'email' as const });

describe('charging for a received reply', () => {
  it('uses the allowance first, then goes below zero on the top-up balance', async () => {
    await grantCredits(db, { ...owner(), bucket: 'topup', amount: 1, reason: 'gift' });
    await chargeCreditsAllowingDebt(db, { ...owner(), amount: 3, reference: 'inbound-email:one' });
    expect(await getWallet(db, org.orgId, org.userId, 'email')).toEqual({ allowance: 0, topup: -2 });
    const rows = await db.query.creditLedger.findMany({
      where: and(eq(creditLedger.orgId, org.orgId), eq(creditLedger.reference, 'inbound-email:one')),
    });
    expect(rows).toEqual([expect.objectContaining({ amount: -3, balanceAfter: -2, reason: 'spend' })]);
  });

  it('charges one received email once, even when it is delivered again', async () => {
    await chargeCreditsAllowingDebt(db, { ...owner(), amount: 3, reference: 'inbound-email:one' });
    expect((await getWallet(db, org.orgId, org.userId, 'email')).topup).toBe(-2);
  });

  it('is settled by the next purchase or gift, because that adds to the same balance', async () => {
    await grantCredits(db, { ...owner(), bucket: 'topup', amount: 10, reason: 'purchase' });
    expect((await getWallet(db, org.orgId, org.userId, 'email')).topup).toBe(8);
  });

  it('still refuses an ordinary send from a wallet that is below zero', async () => {
    await chargeCreditsAllowingDebt(db, { ...owner(), amount: 20, reference: 'inbound-email:two' });
    const { spendCredits } = await import('../services/credits.js');
    const result = await spendCredits(db, { ...owner(), amount: 1, reference: 'send:1' });
    expect(result).toMatchObject({ ok: false });
    const wallet = await db.query.creditWallets.findFirst({
      where: and(
        eq(creditWallets.orgId, org.orgId),
        eq(creditWallets.userId, org.userId),
        eq(creditWallets.creditType, 'email'),
      ),
    });
    expect(wallet?.topupBalance).toBe(-12);
  });
});

describe('a seat that is removed while its balance is below zero', () => {
  it('moves the debt to the reserve, with ledger rows on both sides', async () => {
    const reserveBefore = (await getWallet(db, org.orgId, null, 'email')).topup;
    const before = (await getWallet(db, org.orgId, org.userId, 'email')).topup;
    expect(before).toBeLessThan(0);
    await db.transaction((tx) => closeSeatWallets(tx, { orgId: org.orgId, userId: org.userId }));
    expect(await getWallet(db, org.orgId, org.userId, 'email')).toEqual({ allowance: 0, topup: 0 });
    expect((await getWallet(db, org.orgId, null, 'email')).topup).toBe(reserveBefore + before);
    const rows = await db.query.creditLedger.findMany({
      where: and(eq(creditLedger.orgId, org.orgId), eq(creditLedger.reason, 'seat_removed')),
    });
    expect(rows.map((r) => r.amount).sort((a, b) => a - b)).toEqual([before, -before]);
  });
});

describe('chargeForReply', () => {
  const creditsEnforced = vi.fn();
  const getRate = vi.fn();
  const getAnnouncement = vi.fn();
  const charge = vi.fn();
  const getUserInOrg = vi.fn();

  async function load() {
    vi.resetModules();
    vi.doMock('../services/send-credits.js', () => ({
      creditsEnforced,
      payerOf: (a: { createdBy: string; payerUserId: string | null }) => a.payerUserId ?? a.createdBy,
    }));
    vi.doMock('../services/pricing.js', () => ({ FALLBACK_COUNTRY: 'XX', getRate }));
    vi.doMock('../repositories/announcements.js', () => ({ getAnnouncement }));
    vi.doMock('../repositories/users.js', () => ({ getUserInOrg }));
    vi.doMock('../services/credits.js', () => ({ chargeCreditsAllowingDebt: charge }));
    return (await import('../services/inbound-email/credits.js')).chargeForReply;
  }

  const thread = { orgId: 'org-1', announcementId: 'ann-1' };
  const visible = { conversationId: 'conv-1', automatic: false };

  it.each([
    ['no conversation was made for it', { conversationId: null, automatic: false }],
    ['it is an automatic answer', { conversationId: 'conv-1', automatic: true }],
  ])('charges nothing when %s', async (_name, reply) => {
    charge.mockClear();
    creditsEnforced.mockResolvedValue(true);
    getRate.mockResolvedValue(1);
    getAnnouncement.mockResolvedValue({ createdBy: 'u1', payerUserId: null });
    await (
      await load()
    )({} as never, thread, { ...reply, inboundEmailId: 'ie-5' });
    expect(charge).not.toHaveBeenCalled();
  });

  it('charges the payer of the announcement the staff-set price', async () => {
    creditsEnforced.mockResolvedValue(true);
    getRate.mockResolvedValue(2);
    getAnnouncement.mockResolvedValue({ createdBy: 'u-creator', payerUserId: 'u-payer' });
    getUserInOrg.mockResolvedValue({ id: 'u-payer', deactivatedAt: null });
    await (
      await load()
    )({} as never, thread, { ...visible, inboundEmailId: 'ie-1' });
    expect(getRate).toHaveBeenCalledWith(expect.anything(), {
      creditType: 'email',
      country: 'XX',
      category: 'inbound',
    });
    expect(charge).toHaveBeenCalledWith(expect.anything(), {
      orgId: 'org-1',
      userId: 'u-payer',
      type: 'email',
      amount: 2,
      reference: 'inbound-email:ie-1',
    });
  });

  it.each([
    ['credits are not switched on', () => creditsEnforced.mockResolvedValue(false)],
    ['the price is zero', () => getRate.mockResolvedValue(0)],
    ['the announcement is gone', () => getAnnouncement.mockResolvedValue(undefined)],
  ])('charges nothing when %s', async (_name, arrange) => {
    charge.mockClear();
    creditsEnforced.mockResolvedValue(true);
    getRate.mockResolvedValue(1);
    getAnnouncement.mockResolvedValue({ createdBy: 'u1', payerUserId: null });
    arrange();
    await (
      await load()
    )({} as never, thread, { ...visible, inboundEmailId: 'ie-2' });
    expect(charge).not.toHaveBeenCalled();
  });

  it.each([
    ['has left the org', undefined],
    ['is deactivated', { id: 'u-payer', deactivatedAt: new Date() }],
  ])('charges the org reserve when the payer %s', async (_name, user) => {
    charge.mockClear();
    creditsEnforced.mockResolvedValue(true);
    getRate.mockResolvedValue(1);
    getAnnouncement.mockResolvedValue({ createdBy: 'u-payer', payerUserId: null });
    getUserInOrg.mockResolvedValue(user);
    await (
      await load()
    )({} as never, thread, { ...visible, inboundEmailId: 'ie-4' });
    expect(charge).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: null }));
  });

  it('charges nothing when the thread has no announcement', async () => {
    charge.mockClear();
    creditsEnforced.mockResolvedValue(true);
    await (
      await load()
    )({} as never, { orgId: 'org-1', announcementId: null }, { ...visible, inboundEmailId: 'ie-3' });
    expect(charge).not.toHaveBeenCalled();
  });
});
