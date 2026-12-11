import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  channels,
  creditLedger,
  creditRates,
  creditWallets,
  monitoredMessages,
  platformConnections,
  systemSettings,
} from '../db/index.js';

const anthropic = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: anthropic.create };
  },
}));

const { ingestMessage } = await import('../services/monitoring.js');
const { getWallet, grantCredits } = await import('../services/credits.js');
const { removeTestOrg, signUpTestOrg } = await import('./helpers/test-org.js');
import type { TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;
let channelExternalId = '';
let savedSetting: string | undefined;
let savedRates: Array<typeof creditRates.$inferSelect> = [];

const setEnforced = (value: string) =>
  db
    .insert(systemSettings)
    .values({ key: 'credits_enforced', value, description: 'test' })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value } });

const reserve = async () => {
  const w = await getWallet(db, org.orgId, null, 'ai');
  return w.allowance + w.topup;
};
const ingest = (body: string) =>
  ingestMessage(db, { orgId: org.orgId, platform: 'whatsapp', externalChannelId: channelExternalId, body });
const messages = () => db.select().from(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));

beforeAll(async () => {
  savedSetting = (await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, 'credits_enforced') }))
    ?.value;
  savedRates = await db.select().from(creditRates).where(eq(creditRates.creditType, 'ai'));
  org = await signUpTestOrg('monitoring-credits');
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'whatsapp', name: 'wa', meta: {} })
    .returning();
  channelExternalId = `+1415555${Date.now() % 10000}`;
  await db.insert(channels).values({
    orgId: org.orgId,
    platformConnectionId: conn!.id,
    platform: 'whatsapp',
    externalId: channelExternalId,
    name: 'Partner',
    env: 'live',
    monitor: true,
    noiseThreshold: 'strict',
  });
});

beforeEach(async () => {
  await db.delete(creditRates).where(eq(creditRates.creditType, 'ai'));
  await db.insert(creditRates).values({ creditType: 'ai', country: 'XX', category: 'haiku', creditsPerSend: 2 });
  await setEnforced('true');
  anthropic.create.mockReset();
  anthropic.create.mockResolvedValue({
    content: [{ type: 'text', text: '{"classification":"question","confidence":90,"priority":"normal"}' }],
  });
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
});

afterEach(async () => {
  await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await db.delete(creditLedger).where(eq(creditLedger.orgId, org.orgId));
  await db.delete(creditWallets).where(and(eq(creditWallets.orgId, org.orgId), eq(creditWallets.creditType, 'ai')));
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.delete(creditRates).where(eq(creditRates.creditType, 'ai'));
  if (savedRates.length > 0) await db.insert(creditRates).values(savedRates);
  if (savedSetting === undefined) await db.delete(systemSettings).where(eq(systemSettings.key, 'credits_enforced'));
  else await setEnforced(savedSetting);
  await db.delete(channels).where(eq(channels.orgId, org.orgId));
  await removeTestOrg(org);
});

describe('classifying a partner message', () => {
  it('takes the price from the team shared credits', async () => {
    await grantCredits(db, { orgId: org.orgId, userId: null, type: 'ai', bucket: 'topup', amount: 6, reason: 'gift' });
    const result = await ingest('When does the order ship?');
    expect(result.stored).toBe(true);
    expect(await reserve()).toBe(4);
    expect((await messages())[0]?.classification).toBe('question');
  });

  it('keeps the message for a person to read, and does not call the model, when the shared credits are empty', async () => {
    const result = await ingest('When does the order ship?');
    expect(result.stored).toBe(true);
    expect(anthropic.create).not.toHaveBeenCalled();
    expect((await messages())[0]?.status).toBe('pending');
  });

  it('takes nothing while credits are not switched on', async () => {
    await setEnforced('false');
    await grantCredits(db, { orgId: org.orgId, userId: null, type: 'ai', bucket: 'topup', amount: 6, reason: 'gift' });
    await ingest('When does the order ship?');
    expect(await reserve()).toBe(6);
  });

  it('gives the price back when the model fails', async () => {
    await grantCredits(db, { orgId: org.orgId, userId: null, type: 'ai', bucket: 'topup', amount: 6, reason: 'gift' });
    anthropic.create.mockRejectedValue(new Error('overloaded'));
    await ingest('When does the order ship?');
    expect(await reserve()).toBe(6);
  });
});

describe('classifying a partner message, more cases', () => {
  it('gives the price back when the answer is not usable', async () => {
    await grantCredits(db, { orgId: org.orgId, userId: null, type: 'ai', bucket: 'topup', amount: 6, reason: 'gift' });
    anthropic.create.mockResolvedValue({ content: [{ type: 'text', text: 'Sure! not json' }] });
    await ingest('When does the order ship?');
    expect(await reserve()).toBe(6);
  });

  it('marks a message nobody could pay to sort as unsorted, not noise at 50', async () => {
    await ingest('When does the order ship?');
    const [row] = await messages();
    expect(row?.confidence).toBe(0);
    expect(row?.status).toBe('pending');
  });
});
