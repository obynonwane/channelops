/**
 * A message for a channel whose connection was disconnected is not stored, even though the channel is still marked
 * as monitored. Real app and test database; no classifier key, so no call to Anthropic.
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
        email: `vitest-ingest-${Date.now()}@example.com`,
        password: 'Test!Password1234',
        name: 'Ingest Test',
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

async function channel(externalId: string, health?: string) {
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
  if (health) await getDb().insert(channelHealth).values({ channelId: row!.id, status: health });
  return row!;
}

const message = (externalChannelId: string) =>
  ingestMessage(getDb(), { orgId, platform: 'line', externalChannelId, body: 'Is the delivery on time?' });

describe('ingestMessage and channel health', () => {
  it('stores a message for a connected channel', async () => {
    await channel('connected-1', 'connected');
    expect((await message('connected-1')).stored).toBe(true);
  });

  it('stores a message for a channel with no health row yet', async () => {
    await channel('new-1');
    expect((await message('new-1')).stored).toBe(true);
  });

  it('does not store a message for a channel marked disconnected', async () => {
    const ch = await channel('gone-1', 'disconnected');
    expect((await message('gone-1')).stored).toBe(false);
    expect(await getDb().query.monitoredMessages.findFirst({ where: eq(monitoredMessages.channelId, ch.id) })).toBe(
      undefined,
    );
  });

  it('does not store a message for a channel with no health row that was then marked disconnected', async () => {
    const ch = await channel('gone-2');
    await markChannelDisconnected(getDb(), ch.id);
    expect((await message('gone-2')).stored).toBe(false);
  });

  it('says why a message was skipped', async () => {
    await channel('gone-3', 'disconnected');
    await channel('off-1');
    await getDb().update(channels).set({ monitor: false }).where(eq(channels.externalId, 'off-1'));
    expect((await message('gone-3')).skipped).toBe('disconnected');
    expect((await message('off-1')).skipped).toBe('not_monitored');
    expect((await message('nobody')).skipped).toBe('unknown_channel');
  });
});
