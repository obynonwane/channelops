/**
 * The same partner message reaching ChannelOps twice is stored once: two bots in one group each receive it, and
 * platforms retry a webhook they think failed. Real app and test database; no classifier key.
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

vi.stubEnv('ANTHROPIC_API_KEY', '');

let userId = '';
let orgId = '';
let connectionId = '';

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `vitest-dup-${Date.now()}@example.com`,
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

const send = (externalChannelId: string, externalMsgId?: string) =>
  ingestMessage(getDb(), {
    orgId,
    platform: 'line',
    externalChannelId,
    ...(externalMsgId && { externalMsgId }),
    body: 'Is the delivery on time?',
  });

const rowsOf = async (channelId: string) =>
  getDb().select().from(monitoredMessages).where(eq(monitoredMessages.channelId, channelId));

describe('ingestMessage and a message it has already stored', () => {
  it('stores the same message once when a second bot or a retry delivers it again', async () => {
    const ch = await channel('dup-1');
    expect((await send('dup-1', '42')).stored).toBe(true);
    const again = await send('dup-1', '42');
    expect(again).toEqual({ stored: false, skipped: 'duplicate' });
    expect(await rowsOf(ch.id)).toHaveLength(1);
  });

  it('stores it once when two deliveries arrive at the same moment', async () => {
    const ch = await channel('dup-2');
    const results = await Promise.all([send('dup-2', '7'), send('dup-2', '7')]);
    expect(results.filter((r) => r.stored)).toHaveLength(1);
    expect(await rowsOf(ch.id)).toHaveLength(1);
  });

  it('keeps different messages, and the same id in another channel', async () => {
    const a = await channel('dup-3a');
    const b = await channel('dup-3b');
    await send('dup-3a', '1');
    await send('dup-3a', '2');
    await send('dup-3b', '1');
    expect(await rowsOf(a.id)).toHaveLength(2);
    expect(await rowsOf(b.id)).toHaveLength(1);
  });

  it('keeps messages that carry no id, since nothing says they are the same', async () => {
    const ch = await channel('dup-4');
    await send('dup-4');
    await send('dup-4');
    expect(await rowsOf(ch.id)).toHaveLength(2);
  });
});
