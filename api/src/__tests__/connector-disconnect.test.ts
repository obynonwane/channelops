/**
 * Disconnecting a connection through the real app and the test database. A connection that has channels cannot be
 * deleted (channels and their history refer to it), so it keeps its row, loses its credentials and is marked
 * disconnected; one with no channels is deleted. A route only touches connections of its own platform and organisation.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { upsertChannel } from '../repositories/channels.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  channels,
  channelHealth,
  platformConnections,
} from '../db/index.js';
import { testAudienceId } from './helpers/test-org.js';

const PASSWORD = 'Test!Password1234';
const ROUTES = [
  { platform: 'google_chat', path: 'google-chat' },
  { platform: 'viber', path: 'viber' },
  { platform: 'line', path: 'line' },
  { platform: 'teams', path: 'teams' },
  { platform: 'mattermost', path: 'mattermost' },
  { platform: 'rocketchat', path: 'rocketchat' },
  { platform: 'slack', path: 'slack' },
  { platform: 'discord', path: 'discord' },
  { platform: 'whatsapp', path: 'whatsapp' },
  { platform: 'sms', path: 'sms' },
  { platform: 'email', path: 'email' },
] as const;
const SECRETS = {
  token: 'secret-token-value',
  webhookUrl: 'https://hooks.example.com/secret-hook',
  accessToken: 'secret-access',
};

interface Tenant {
  userId: string;
  orgId: string;
  cookie: string;
}
let mine: Tenant;
let other: Tenant;

async function signUp(label: string): Promise<Tenant> {
  const email = `vitest-disconnect-${label}-${Date.now()}@example.com`;
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, name: `Disconnect ${label}` }),
    }),
  );
  expect(res.status, 'sign-up must succeed').toBe(200);
  const userId = ((await res.json()) as { user: { id: string } }).user.id;
  const token = (res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  const row = await getDb().query.users.findFirst({ where: eq(users.id, userId) });
  return { userId, orgId: row?.orgId ?? '', cookie: `better-auth.session_token=${token}` };
}

async function seed(tenant: Tenant, platform: string, withChannel: boolean) {
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: tenant.orgId, platform, name: `${platform} test`, status: 'active', meta: { ...SECRETS } })
    .returning();
  let channelId: string | undefined;
  if (withChannel) {
    const [ch] = await db
      .insert(channels)
      .values({
        orgId: tenant.orgId,
        platformConnectionId: conn!.id,
        platform,
        externalId: `ext-${Date.now()}-${platform}`,
        name: 'group',
        env: 'test',
      })
      .returning();
    channelId = ch!.id;
  }
  return { connectionId: conn!.id, channelId };
}

const disconnect = (tenant: Tenant, path: string, connectionId: string) =>
  app.fetch(
    new Request(`http://localhost/api/connectors/${path}/connections/${connectionId}`, {
      method: 'DELETE',
      headers: { Cookie: tenant.cookie },
    }),
  );

const row = (id: string) => getDb().query.platformConnections.findFirst({ where: eq(platformConnections.id, id) });

async function cleanup(tenant: Tenant | undefined) {
  if (!tenant) return;
  const db = getDb();
  const owned = await db.select({ id: channels.id }).from(channels).where(eq(channels.orgId, tenant.orgId));
  if (owned.length > 0) {
    await db.delete(channelHealth).where(
      inArray(
        channelHealth.channelId,
        owned.map((c) => c.id),
      ),
    );
  }
  await db.delete(channels).where(eq(channels.orgId, tenant.orgId));
  await db.delete(platformConnections).where(eq(platformConnections.orgId, tenant.orgId));
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, tenant.userId));
  await db.delete(spaces).where(eq(spaces.orgId, tenant.orgId));
  await db.delete(users).where(eq(users.orgId, tenant.orgId));
  await db.delete(orgs).where(eq(orgs.id, tenant.orgId));
  await db.delete(baSession).where(eq(baSession.userId, tenant.userId));
  await db.delete(baUser).where(eq(baUser.id, tenant.userId));
}

beforeAll(async () => {
  mine = await signUp('mine');
  other = await signUp('other');
}, 60_000);

afterAll(async () => {
  await cleanup(mine);
  await cleanup(other);
});

describe.each(ROUTES)('DELETE /api/connectors/$path/connections/:id', ({ platform, path }) => {
  it('keeps a connection that has channels, removes its credentials, and marks it and its channels disconnected', async () => {
    const { connectionId, channelId } = await seed(mine, platform, true);
    const res = await disconnect(mine, path, connectionId);
    expect(res.status).toBe(200);

    const saved = await row(connectionId);
    expect(saved?.status).toBe('disconnected');
    const meta = JSON.stringify(saved?.meta ?? {});
    for (const secret of Object.values(SECRETS)) expect(meta).not.toContain(secret);

    const health = await getDb().query.channelHealth.findFirst({ where: eq(channelHealth.channelId, channelId!) });
    expect(health?.status).toBe('disconnected');
  });

  it('deletes a connection that has no channels', async () => {
    const { connectionId } = await seed(mine, platform, false);
    expect((await disconnect(mine, path, connectionId)).status).toBe(200);
    expect(await row(connectionId)).toBeUndefined();
  });

  it('does not touch a connection on another platform', async () => {
    const otherPlatform = ROUTES.find((r) => r.platform !== platform)!.platform;
    const { connectionId } = await seed(mine, otherPlatform, false);
    expect((await disconnect(mine, path, connectionId)).status).toBe(404);
    expect((await row(connectionId))?.status).toBe('active');
  });

  it('does not touch another organisation’s connection', async () => {
    const { connectionId } = await seed(other, platform, false);
    expect((await disconnect(mine, path, connectionId)).status).toBe(404);
    expect((await row(connectionId))?.status).toBe('active');
  });
});

describe.each(ROUTES)('after a disconnect: $path', ({ platform, path }) => {
  it('disconnecting twice is harmless and keeps the connection disconnected', async () => {
    const { connectionId } = await seed(mine, platform, true);
    expect((await disconnect(mine, path, connectionId)).status).toBe(200);
    expect((await disconnect(mine, path, connectionId)).status).toBe(200);
    expect((await row(connectionId))?.status).toBe('disconnected');
  });

  it('does not list a disconnected connection', async () => {
    const { connectionId } = await seed(mine, platform, true);
    await disconnect(mine, path, connectionId);
    const res = await app.fetch(
      new Request(`http://localhost/api/connectors/${path}/connections`, { headers: { Cookie: mine.cookie } }),
    );
    const listed = ((await res.json()) as { connections: { id: string }[] }).connections;
    expect(listed.map((c) => c.id)).not.toContain(connectionId);
  });

  it('adding the same chat again moves the channel to the new connection and marks it connected', async () => {
    const old = await seed(mine, platform, true);
    await disconnect(mine, path, old.connectionId);
    const [fresh] = await getDb()
      .insert(platformConnections)
      .values({ orgId: mine.orgId, platform, name: 'again', status: 'active', meta: { token: 'new' } })
      .returning();
    const channel = await getDb().query.channels.findFirst({ where: eq(channels.id, old.channelId!) });
    await upsertChannel(
      getDb(),
      {
        orgId: mine.orgId,
        platformConnectionId: fresh!.id,
        platform,
        externalId: channel!.externalId,
        name: 'group',
      },
      { audienceIds: [await testAudienceId(mine.orgId)] },
    );
    const moved = await getDb().query.channels.findFirst({ where: eq(channels.id, old.channelId!) });
    expect(moved?.platformConnectionId).toBe(fresh!.id);
    const health = await getDb().query.channelHealth.findFirst({ where: eq(channelHealth.channelId, old.channelId!) });
    expect(health?.status).toBe('connected');
  });
});
