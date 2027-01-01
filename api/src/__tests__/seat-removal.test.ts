/** Removing a seat: every scheduled send and reminder gets an answer, and the removal takes effect at the end of the paid period. Requires a live DATABASE_URL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcements,
  billingCustomers,
  creditLedger,
  creditWallets,
  invoices,
  reminderConfigs,
  seatRemovals,
  subscriptions,
  users,
} from '../db/index.js';
import { reminderQueue } from '../queues.js';
import { runBillingCycle } from '../services/billing-cycle.js';
import { getWallet, grantCredits } from '../services/credits.js';
import { clearProviders, registerProvider } from '../services/payments/registry.js';
import {
  applyDueRemovals,
  cancelRemoval,
  previewRemoval,
  RemovalError,
  requestRemoval,
  type RemovalAnswer,
} from '../services/seat-removal.js';
import { FakePaymentProvider } from './helpers/fake-payment-provider.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn(), removeRepeatable: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));
vi.mock('../services/mailer.js', () => ({ sendEmail: vi.fn(async () => 'id') }));

const db = getDb();
const NOW = new Date('2026-12-20T10:00:00Z');
const PERIOD_END = new Date('2027-01-01T00:00:00Z');
let org: TestOrg;
let leaver: TestMember;
let heir: TestMember;

const addScheduled = async (userId: string, title: string) =>
  (
    await db
      .insert(announcements)
      .values({
        orgId: org.orgId,
        spaceId: org.spaceId,
        title,
        source: 'Hello',
        status: 'scheduled',
        sendAt: new Date('2027-01-05T09:00:00Z'),
        createdBy: userId,
        payerUserId: userId,
      })
      .returning()
  )[0]!;
const addReminder = async (userId: string, title: string) =>
  (
    await db
      .insert(reminderConfigs)
      .values({
        orgId: org.orgId,
        spaceId: org.spaceId,
        title,
        message: 'Please confirm',
        status: 'active',
        createdBy: userId,
        payerUserId: userId,
      })
      .returning()
  )[0]!;
const announcementOf = (id: string) => db.query.announcements.findFirst({ where: eq(announcements.id, id) });
const reminderOf = (id: string) => db.query.reminderConfigs.findFirst({ where: eq(reminderConfigs.id, id) });
const userOf = (id: string) => db.query.users.findFirst({ where: eq(users.id, id) });
const removals = () => db.select().from(seatRemovals).where(eq(seatRemovals.orgId, org.orgId));
const ask = (answers: RemovalAnswer[], over: Partial<Parameters<typeof requestRemoval>[1]> = {}) =>
  requestRemoval(db, { orgId: org.orgId, userId: leaver.userId, requestedBy: org.userId, answers, now: NOW, ...over });

beforeAll(async () => {
  vi.stubEnv('INTERNAL_JOB_TOKEN', 'x');
  org = await signUpTestOrg('removal-owner');
  leaver = await addTestMember(org, 'removal-leaver', 'space_operator');
  heir = await addTestMember(org, 'removal-heir', 'space_operator');
  // The billing period in these tests ends on a fixed date, so the clock is held before it (the date only; timers stay real).
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterAll(async () => {
  vi.useRealTimers();
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(seatRemovals).where(eq(seatRemovals.orgId, org.orgId));
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
  await leaver.remove();
  await heir.remove();
  await removeTestOrg(org);
  clearProviders();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  await db.delete(invoices).where(eq(invoices.orgId, org.orgId));
  await db.delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(seatRemovals).where(eq(seatRemovals.orgId, org.orgId));
  await db.delete(creditWallets).where(eq(creditWallets.orgId, org.orgId));
  await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
  await db.delete(billingCustomers).where(eq(billingCustomers.orgId, org.orgId));
  await db.update(users).set({ deactivatedAt: null }).where(eq(users.orgId, org.orgId));
  await db.insert(subscriptions).values({
    orgId: org.orgId,
    provider: 'fake',
    interval: 'month',
    seats: 3,
    anchorDay: 1,
    unitPriceCents: 1000,
    periodStart: new Date('2026-12-01T00:00:00Z'),
    periodEnd: PERIOD_END,
  });
});

describe('what a removal asks about', () => {
  it("lists the person's scheduled sends and active reminders, and says when the removal takes effect", async () => {
    const send = await addScheduled(leaver.userId, 'Holiday hours');
    const reminder = await addReminder(leaver.userId, 'Confirm rota');
    await addScheduled(org.userId, 'Not theirs');
    const preview = await previewRemoval(db, org.orgId, leaver.userId);
    expect(preview.takeEffectAt).toEqual(PERIOD_END);
    expect(preview.items.map((i) => [i.kind, i.id, i.title]).sort()).toEqual(
      [
        ['announcement', send.id, 'Holiday hours'],
        ['reminder', reminder.id, 'Confirm rota'],
      ].sort(),
    );
  });

  it('takes effect straight away when there is no paid period, as on a trial', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    const preview = await previewRemoval(db, org.orgId, leaver.userId, NOW);
    expect(preview.takeEffectAt).toEqual(NOW);
  });
});

describe('asking for a removal', () => {
  it('is refused until every item has an answer, and changes nothing', async () => {
    const send = await addScheduled(leaver.userId, 'A');
    const reminder = await addReminder(leaver.userId, 'B');
    const error = await ask([{ kind: 'announcement', id: send.id, action: 'cancel' }]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RemovalError);
    expect((error as RemovalError).message).toMatch(/B/);
    expect((await announcementOf(send.id))?.status).toBe('scheduled');
    expect((await reminderOf(reminder.id))?.status).toBe('active');
    expect(await removals()).toHaveLength(0);
  });

  it('refuses an answer for something that is not theirs, a handover to someone who is not in the team, or to themselves', async () => {
    const send = await addScheduled(leaver.userId, 'A');
    const other = await addScheduled(org.userId, 'Not theirs');
    const to = (toUserId: string): RemovalAnswer => ({
      kind: 'announcement',
      id: send.id,
      action: 'reassign',
      toUserId,
    });
    await expect(
      ask([{ kind: 'announcement', id: other.id, action: 'cancel' }, to(heir.userId)]),
    ).rejects.toBeInstanceOf(RemovalError);
    await expect(ask([to('00000000-0000-4000-8000-000000000000')])).rejects.toBeInstanceOf(RemovalError);
    await expect(ask([to(leaver.userId)])).rejects.toBeInstanceOf(RemovalError);
    await db.update(users).set({ deactivatedAt: NOW }).where(eq(users.id, heir.userId));
    await expect(ask([to(heir.userId)])).rejects.toBeInstanceOf(RemovalError);
    expect(await removals()).toHaveLength(0);
  });

  it('hands over what is reassigned, cancels what is cancelled, and leaves the person in the team until the period ends', async () => {
    const send = await addScheduled(leaver.userId, 'A');
    const reminder = await addReminder(leaver.userId, 'B');
    const result = await ask([
      { kind: 'announcement', id: send.id, action: 'reassign', toUserId: heir.userId },
      { kind: 'reminder', id: reminder.id, action: 'cancel' },
    ]);
    expect(result).toEqual({ takeEffectAt: PERIOD_END, immediate: false });
    expect(await announcementOf(send.id)).toMatchObject({ status: 'scheduled', payerUserId: heir.userId });
    expect((await reminderOf(reminder.id))?.status).toBe('ended');
    expect((await userOf(leaver.userId))?.deactivatedAt).toBeNull();
    expect(await removals()).toMatchObject([{ userId: leaver.userId, status: 'pending', takeEffectAt: PERIOD_END }]);
  });

  it('cannot remove the owner, oneself, a person already leaving, or someone from another team', async () => {
    await expect(ask([], { userId: org.userId, requestedBy: heir.userId })).rejects.toBeInstanceOf(RemovalError);
    await expect(ask([], { requestedBy: leaver.userId })).rejects.toBeInstanceOf(RemovalError);
    await ask([]);
    await expect(ask([])).rejects.toMatchObject({ status: 409 });
    await expect(
      requestRemoval(db, {
        orgId: '00000000-0000-4000-8000-000000000000',
        userId: heir.userId,
        requestedBy: org.userId,
        answers: [],
        now: NOW,
      }),
    ).rejects.toBeInstanceOf(RemovalError);
  });

  it('removes at once, and moves the credits, when there is no paid period', async () => {
    await db.delete(subscriptions).where(eq(subscriptions.orgId, org.orgId));
    await grantCredits(db, {
      orgId: org.orgId,
      userId: leaver.userId,
      type: 'sms',
      bucket: 'topup',
      amount: 6,
      reason: 'purchase',
    });
    const result = await ask([]);
    expect(result.immediate).toBe(true);
    expect((await userOf(leaver.userId))?.deactivatedAt).not.toBeNull();
    expect((await getWallet(db, org.orgId, null, 'sms')).topup).toBe(6);
  });

  it('cannot be handed to someone who is also leaving', async () => {
    const send = await addScheduled(leaver.userId, 'A');
    await requestRemoval(db, { orgId: org.orgId, userId: heir.userId, requestedBy: org.userId, answers: [], now: NOW });
    await expect(
      ask([{ kind: 'announcement', id: send.id, action: 'reassign', toUserId: heir.userId }]),
    ).rejects.toThrow(RemovalError);
    expect(await removals()).toHaveLength(1);
  });

  it('can be taken back before it takes effect', async () => {
    await ask([]);
    await cancelRemoval(db, org.orgId, leaver.userId);
    await applyDueRemovals(db, new Date(PERIOD_END.getTime() + 3600_000));
    expect((await userOf(leaver.userId))?.deactivatedAt).toBeNull();
    expect(await removals()).toMatchObject([{ status: 'cancelled' }]);
    await expect(cancelRemoval(db, org.orgId, leaver.userId)).rejects.toMatchObject({ status: 404 });
  });
});

describe('items the person pays for without an answer being asked', () => {
  it('asks about an item whose payer was never stored, as the creator pays for it', async () => {
    const send = await addScheduled(leaver.userId, 'Duplicated');
    await db.update(announcements).set({ payerUserId: null }).where(eq(announcements.id, send.id));
    const preview = await previewRemoval(db, org.orgId, leaver.userId, NOW);
    expect(preview.items.map((i) => i.id)).toEqual([send.id]);
  });

  it('moves drafts and sends waiting for approval to whoever asked when the seat closes', async () => {
    await ask([]);
    const draft = await addScheduled(leaver.userId, 'Draft');
    const waiting = await addScheduled(leaver.userId, 'Waiting');
    await db.update(announcements).set({ status: 'draft' }).where(eq(announcements.id, draft.id));
    await db
      .update(announcements)
      .set({ status: 'pending_approval', payerUserId: null })
      .where(eq(announcements.id, waiting.id));
    await applyDueRemovals(db, new Date('2027-01-02T00:00:00Z'));
    expect((await announcementOf(draft.id))?.payerUserId).toBe(org.userId);
    expect((await announcementOf(waiting.id))?.payerUserId).toBe(org.userId);
  });
});

describe('ending a reminder when its owner leaves', () => {
  it('stops its repeating job as well as marking it ended', async () => {
    const reminder = await addReminder(leaver.userId, 'B');
    await ask([{ kind: 'reminder', id: reminder.id, action: 'cancel' }]);
    expect(reminderQueue.removeRepeatable).toHaveBeenCalledWith(
      `reminder:${reminder.id}`,
      { every: 24 * 3600000 },
      `reminder:${reminder.id}`,
    );
  });
});

describe('when the period ends', () => {
  const after = new Date(PERIOD_END.getTime() + 3600_000);

  it('does nothing before the day', async () => {
    await ask([]);
    expect(await applyDueRemovals(db, new Date(PERIOD_END.getTime() - 1000))).toMatchObject({ removed: 0 });
    expect((await userOf(leaver.userId))?.deactivatedAt).toBeNull();
  });

  it('closes the wallets: top-ups go to the shared reserve and the allowance ends, each with its ledger rows', async () => {
    await grantCredits(db, {
      orgId: org.orgId,
      userId: leaver.userId,
      type: 'sms',
      bucket: 'topup',
      amount: 7,
      reason: 'purchase',
    });
    await grantCredits(db, {
      orgId: org.orgId,
      userId: leaver.userId,
      type: 'sms',
      bucket: 'allowance',
      amount: 4,
      reason: 'allowance_reset',
    });
    await ask([]);
    expect(await applyDueRemovals(db, after)).toMatchObject({ removed: 1 });
    expect((await userOf(leaver.userId))?.deactivatedAt).not.toBeNull();
    expect(await getWallet(db, org.orgId, leaver.userId, 'sms')).toEqual({ allowance: 0, topup: 0 });
    expect(await getWallet(db, org.orgId, null, 'sms')).toEqual({ allowance: 0, topup: 7 });
    const rows = await db
      .select()
      .from(creditLedger)
      .where(and(eq(creditLedger.orgId, org.orgId), eq(creditLedger.creditType, 'sms')));
    const seen = rows.map((r) => [r.reason, r.bucket, r.amount]);
    expect(seen).toEqual(
      expect.arrayContaining([
        ['seat_removed', 'topup', -7],
        ['seat_removed', 'topup', 7],
        ['allowance_expiry', 'allowance', -4],
      ]),
    );
    await expect(removals()).resolves.toMatchObject([{ status: 'done' }]);
  });

  it('hands what they scheduled in the meantime to the person who asked for the removal', async () => {
    await ask([]);
    const late = await addScheduled(leaver.userId, 'Scheduled after the question');
    const lateReminder = await addReminder(leaver.userId, 'Started after the question');
    await applyDueRemovals(db, after);
    expect((await announcementOf(late.id))?.payerUserId).toBe(org.userId);
    expect((await reminderOf(lateReminder.id))?.payerUserId).toBe(org.userId);
  });

  it('happens once, however often the job runs', async () => {
    await grantCredits(db, {
      orgId: org.orgId,
      userId: leaver.userId,
      type: 'sms',
      bucket: 'topup',
      amount: 7,
      reason: 'purchase',
    });
    await ask([]);
    await applyDueRemovals(db, after);
    expect(await applyDueRemovals(db, after)).toMatchObject({ removed: 0 });
    expect((await getWallet(db, org.orgId, null, 'sms')).topup).toBe(7);
  });

  it('comes before the renewal, so the next period is charged for one seat fewer', async () => {
    const provider = new FakePaymentProvider('fake');
    clearProviders();
    registerProvider(provider);
    await db
      .insert(billingCustomers)
      .values({ orgId: org.orgId, provider: 'fake', customerRef: 'cus_1', methodRef: 'mth_1' });
    await ask([]);
    await runBillingCycle(db, after, { orgId: org.orgId, retryDays: [1, 3], graceDays: 14 });
    const renewal = await db.query.invoices.findFirst({
      where: and(eq(invoices.orgId, org.orgId), eq(invoices.kind, 'renewal')),
    });
    expect(renewal?.seats).toBe(2);
  });
});

describe('the routes', () => {
  const base = () => `/api/team/members/${leaver.userId}/removal`;

  it('are for owners and admins only', async () => {
    expect((await heir.call('GET', base())).status).toBe(403);
    expect((await heir.call('POST', base(), { answers: [] })).status).toBe(403);
    expect((await heir.call('DELETE', base())).status).toBe(403);
  });

  it('show what needs an answer, take the answers, and let the removal be taken back', async () => {
    const send = await addScheduled(leaver.userId, 'A');
    const preview = (await (await org.call('GET', base())).json()) as { items: { id: string }[]; takeEffectAt: string };
    expect(preview.items.map((i) => i.id)).toEqual([send.id]);
    expect(preview.takeEffectAt).toBe(PERIOD_END.toISOString());
    const refused = await org.call('POST', base(), { answers: [] });
    expect(refused.status).toBe(400);
    const ok = await org.call('POST', base(), { answers: [{ kind: 'announcement', id: send.id, action: 'cancel' }] });
    expect(ok.status).toBe(200);
    expect((await org.call('DELETE', base())).status).toBe(200);
    expect((await announcementOf(send.id))?.status).toBe('cancelled');
  });

  it('answer 404 for a person id that is not an id', async () => {
    expect((await org.call('GET', '/api/team/members/abc/removal')).status).toBe(404);
    expect((await org.call('POST', '/api/team/members/abc/removal', { answers: [] })).status).toBe(404);
    expect((await org.call('DELETE', '/api/team/members/abc/removal')).status).toBe(404);
  });

  it('answer 400 for an answer that says reassign without saying to whom', async () => {
    const send = await addScheduled(leaver.userId, 'A');
    const res = await org.call('POST', base(), {
      answers: [{ kind: 'announcement', id: send.id, action: 'reassign' }],
    });
    expect(res.status).toBe(400);
  });
});

describe('a person who has been removed', () => {
  it('can no longer use the workspace', async () => {
    expect((await leaver.call('GET', '/api/team')).status).toBe(200);
    await db.update(users).set({ deactivatedAt: NOW }).where(eq(users.id, leaver.userId));
    expect((await leaver.call('GET', '/api/team')).status).toBe(403);
  });
});
