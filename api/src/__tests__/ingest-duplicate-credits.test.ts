/**
 * Two bots in one group receive the same message at the same moment. It is sorted by the model, and paid for from the
 * team's AI credits, once. Real app and test database; the model and the credit wallet are stubbed.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { ingestMessage } from '../services/monitoring.js';
import { markChannelDisconnected } from '../repositories/channels.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  channels,
  channelHealth,
  monitoredMessages,
  platformConnections,
} from '../db/index.js';

const paid = vi.hoisted(() => ({ calls: 0 }));
vi.mock('../services/ai-credits.js', () => ({
  withAiCredits: async (_db: unknown, _who: unknown, _kind: string, run: () => Promise<unknown>) => {
    paid.calls += 1;
    await new Promise((r) => setTimeout(r, 30));
    return run();
  },
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async () => ({
        content: [{ type: 'text', text: '{"classification":"question","confidence":90,"priority":"normal"}' }],
      }),
    };
  },
}));
vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');

let userId = '';
let orgId = '';
let connectionId = '';

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `vitest-dupcredit-${Date.now()}@example.com`,
        password: 'Test!Password1234',
        name: 'Dup Test',
      }),
    }),
  );
  expect(res.status).toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  orgId = (await getDb().query.users.findFirst({ where: eq(users.id, userId) }))?.orgId ?? '';
  const [conn] = await getDb()
    .insert(platformConnections)
    .values({ orgId, platform: 'line', name: 'line', status: 'active', meta: { token: 't' } })
    .returning();
  connectionId = conn!.id;
}, 60_000);

afterAll(async () => {
  const db = getDb();
  const owned = await db.select({ id: channels.id }).from(channels).where(eq(channels.orgId, orgId));
  for (const c of owned) await db.delete(channelHealth).where(eq(channelHealth.channelId, c.id));
  await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, orgId));
  await db.delete(channels).where(eq(channels.orgId, orgId));
  await db.delete(platformConnections).where(eq(platformConnections.orgId, orgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
  await db.delete(spaces).where(eq(spaces.orgId, orgId));
  await db.delete(users).where(eq(users.orgId, orgId));
  await db.delete(orgs).where(eq(orgs.id, orgId));
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
});

async function channel(externalId: string) {
  const [row] = await getDb()
    .insert(channels)
    .values({
      orgId,
      platformConnectionId: connectionId,
      platform: 'line',
      externalId,
      name: externalId,
      env: 'live',
      monitor: true,
      noiseThreshold: 'permissive',
    })
    .returning();
  return row!;
}

describe('ingestMessage and the AI credits', () => {
  it('pays for sorting a message once when two deliveries arrive at the same moment', async () => {
    const ch = await channel('credit-1');
    const deliver = () =>
      ingestMessage(getDb(), {
        orgId,
        platform: 'line',
        externalChannelId: 'credit-1',
        externalMsgId: '99',
        body: 'Is the delivery on time?',
      });
    const results = await Promise.all([deliver(), deliver()]);
    expect(results.filter((r) => r.stored)).toHaveLength(1);
    expect(paid.calls).toBe(1);
    const rows = await getDb().select().from(monitoredMessages).where(eq(monitoredMessages.channelId, ch.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.classification).toBe('question');
  });
});
