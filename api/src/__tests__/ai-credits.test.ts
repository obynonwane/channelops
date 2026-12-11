import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, creditLedger, creditRates, creditWallets, systemSettings } from '../db/index.js';

const anthropic = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: anthropic.create };
  },
}));

const { AiCreditsError, withAiCredits } = await import('../services/ai-credits.js');
const { getWallet, grantCredits } = await import('../services/credits.js');
const { formatForPlatforms } = await import('../services/formatter.js');
const { removeTestOrg, signUpTestOrg } = await import('./helpers/test-org.js');
import type { TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;
let savedSetting: string | undefined;
let savedRates: Array<typeof creditRates.$inferSelect> = [];

const setEnforced = (value: string) =>
  db
    .insert(systemSettings)
    .values({ key: 'credits_enforced', value, description: 'test' })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value } });

const setRate = (category: string, creditsPerSend: number) =>
  db
    .insert(creditRates)
    .values({ creditType: 'ai', country: 'XX', category, creditsPerSend })
    .onConflictDoUpdate({
      target: [creditRates.creditType, creditRates.country, creditRates.category],
      set: { creditsPerSend },
    });

const ai = async (userId: string | null) => {
  const w = await getWallet(db, org.orgId, userId, 'ai');
  return w.allowance + w.topup;
};
const give = (userId: string | null, amount: number) =>
  grantCredits(db, { orgId: org.orgId, userId, type: 'ai', bucket: 'topup', amount, reason: 'gift' });

beforeAll(async () => {
  savedSetting = (await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, 'credits_enforced') }))
    ?.value;
  savedRates = await db.select().from(creditRates).where(eq(creditRates.creditType, 'ai'));
  org = await signUpTestOrg('ai-credits');
});

beforeEach(async () => {
  await db.delete(creditRates).where(eq(creditRates.creditType, 'ai'));
  await setEnforced('true');
  await setRate('haiku', 2);
  await setRate('sonnet', 5);
  anthropic.create.mockReset();
  anthropic.create.mockResolvedValue({ content: [{ type: 'text', text: 'Hello there' }] });
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
});

afterEach(async () => {
  await db.delete(creditLedger).where(eq(creditLedger.orgId, org.orgId));
  await db.delete(creditWallets).where(and(eq(creditWallets.orgId, org.orgId), eq(creditWallets.creditType, 'ai')));
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.delete(creditRates).where(eq(creditRates.creditType, 'ai'));
  if (savedRates.length > 0) await db.insert(creditRates).values(savedRates);
  if (savedSetting === undefined) await db.delete(systemSettings).where(eq(systemSettings.key, 'credits_enforced'));
  else await setEnforced(savedSetting);
  await removeTestOrg(org);
});

describe('withAiCredits', () => {
  it('runs the call and spends nothing while credits are not switched on', async () => {
    await setEnforced('false');
    const run = vi.fn().mockResolvedValue('ok');
    expect(await withAiCredits(db, { orgId: org.orgId, userId: org.userId }, 'chat', run)).toBe('ok');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('takes the price of the cheaper kind of call from the person before the call', async () => {
    await give(org.userId, 10);
    const run = vi.fn().mockImplementation(async () => await ai(org.userId));
    expect(await withAiCredits(db, { orgId: org.orgId, userId: org.userId }, 'chat', run)).toBe(8);
    expect(await ai(org.userId)).toBe(8);
  });

  it('charges the dearer kind of call for the writing tiers', async () => {
    await give(org.userId, 10);
    await withAiCredits(db, { orgId: org.orgId, userId: org.userId }, 'compose', async () => 'ok');
    expect(await ai(org.userId)).toBe(5);
  });

  it('refuses, naming the shortfall, and does not make the call when the wallet is short', async () => {
    await give(org.userId, 1);
    const run = vi.fn();
    const err = await withAiCredits(db, { orgId: org.orgId, userId: org.userId }, 'chat', run).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiCreditsError);
    expect((err as Error).message).toMatch(/AI credits.*short by 1/i);
    expect(run).not.toHaveBeenCalled();
    expect(await ai(org.userId)).toBe(1);
  });

  it('gives the credits back when the call fails', async () => {
    await give(org.userId, 10);
    await expect(
      withAiCredits(db, { orgId: org.orgId, userId: org.userId }, 'chat', async () => {
        throw new Error('provider down');
      }),
    ).rejects.toThrow('provider down');
    expect(await ai(org.userId)).toBe(10);
  });

  it('charges the shared credits for a call nobody asked for', async () => {
    await give(null, 6);
    await withAiCredits(db, { orgId: org.orgId, userId: null }, 'monitor', async () => 'ok');
    expect(await ai(null)).toBe(4);
  });

  it('says plainly when no price is set', async () => {
    await db.delete(creditRates).where(eq(creditRates.creditType, 'ai'));
    await give(org.userId, 10);
    await expect(withAiCredits(db, { orgId: org.orgId, userId: org.userId }, 'chat', async () => 1)).rejects.toThrow(
      /No credit price is set for AI/,
    );
  });
});

describe('POST /api/ai/compose', () => {
  const compose = () => org.call('POST', '/api/ai/compose', { mode: 'draft', brief: 'Office closed Friday' });

  it('refuses with a plain message and does not call the model when the person has no AI credits', async () => {
    const res = await compose();
    expect(res.status).toBe(402);
    expect(((await res.json()) as { error: string }).error).toMatch(/AI credits/);
    expect(anthropic.create).not.toHaveBeenCalled();
  });

  it('writes the draft and takes the credits when the person has enough', async () => {
    await give(org.userId, 10);
    const res = await compose();
    expect(res.status).toBe(200);
    expect(await ai(org.userId)).toBe(8);
  });

  it('gives the credits back when the model fails', async () => {
    await give(org.userId, 10);
    anthropic.create.mockRejectedValue(new Error('overloaded'));
    const res = await compose();
    expect(res.status).toBe(500);
    expect(await ai(org.userId)).toBe(10);
  });
});

describe('formatting for several platforms', () => {
  const payer = () => ({ db, orgId: org.orgId, userId: org.userId });

  it('charges one price for the whole batch, not one per platform', async () => {
    await give(org.userId, 10);
    const results = await formatForPlatforms('Hello', 'Title', ['slack', 'telegram'], payer());
    expect(results).toHaveLength(2);
    expect(await ai(org.userId)).toBe(5);
  });

  it('refuses, with the plain message, when the payer cannot pay', async () => {
    await give(org.userId, 1);
    await expect(formatForPlatforms('Hello', 'Title', ['slack'], payer())).rejects.toBeInstanceOf(AiCreditsError);
    expect(anthropic.create).not.toHaveBeenCalled();
  });

  it('gives the price back when the model formatted nothing, and returns the original text', async () => {
    await give(org.userId, 10);
    anthropic.create.mockRejectedValue(new Error('overloaded'));
    const results = await formatForPlatforms('Hello', 'Title', ['slack', 'telegram'], payer());
    expect(results.map((r) => r.text)).toEqual(['Hello', 'Hello']);
    expect(await ai(org.userId)).toBe(10);
  });
});

describe('POST /api/announcements/:id/lang-variants/translate', () => {
  it('refuses with a plain message and does not call the model when the person has no AI credits', async () => {
    const [a] = await db
      .insert(announcements)
      .values({ orgId: org.orgId, spaceId: org.spaceId, title: 'T', source: 'Hello', createdBy: org.userId })
      .returning();
    const res = await org.call('POST', `/api/announcements/${a!.id}/lang-variants/translate`, { targetLanguage: 'fr' });
    expect(res.status).toBe(402);
    expect(((await res.json()) as { error: string }).error).toMatch(/AI credits/);
    expect(anthropic.create).not.toHaveBeenCalled();
    await db.delete(announcements).where(eq(announcements.id, a!.id));
  });
});
