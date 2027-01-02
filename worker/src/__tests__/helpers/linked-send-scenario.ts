import { eq, inArray } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { vi } from 'vitest';

export type Ctx = {
  schema: typeof import('../../db/index.js');
  db: ReturnType<typeof import('../../db/index.js').createDb>;
  redis: Redis;
  FakeEngine: typeof import('../../lib/whatsapp-linked/fake-engine.js').FakeEngine;
  processLinkedSend: typeof import('../../processors/whatsapp-linked-send.js').processLinkedSend;
  orgIds: string[];
  production: NodeJS.ProcessEnv;
  GROUP: string;
};

/** Opens the local database and Redis for a linked send test, with the method switched on. */
export async function openContext(dbUrl: string, redisUrl: string): Promise<Ctx> {
  vi.stubEnv('WHATSAPP_LINKED_ENABLED', 'true');
  const schema = await import('../../db/index.js');
  return {
    schema,
    db: schema.createDb(dbUrl),
    redis: new Redis(redisUrl),
    FakeEngine: (await import('../../lib/whatsapp-linked/fake-engine.js')).FakeEngine,
    processLinkedSend: (await import('../../processors/whatsapp-linked-send.js')).processLinkedSend,
    orgIds: [],
    production: { NODE_ENV: 'production' } as NodeJS.ProcessEnv,
    GROUP: '120363000000000001@g.us',
  };
}

/** Removes everything the scenarios created. */
export async function closeContext(ctx: Ctx): Promise<void> {
  const { db, schema, redis } = ctx;
  for (const orgId of ctx.orgIds) {
    const anns = await db
      .select({ id: schema.announcements.id })
      .from(schema.announcements)
      .where(eq(schema.announcements.orgId, orgId));
    if (anns.length)
      await db.delete(schema.frequencyLog).where(
        inArray(
          schema.frequencyLog.announcementId,
          anns.map((a) => a.id),
        ),
      );
    await db.delete(schema.announcements).where(eq(schema.announcements.orgId, orgId));
    await db.delete(schema.channels).where(eq(schema.channels.orgId, orgId));
    await db.delete(schema.platformConnections).where(eq(schema.platformConnections.orgId, orgId));
    await db.delete(schema.spaces).where(eq(schema.spaces.orgId, orgId));
    await db.delete(schema.users).where(eq(schema.users.orgId, orgId));
    await db.delete(schema.systemSettings).where(eq(schema.systemSettings.key, `wal_enabled_org_${orgId}`));
    await db.delete(schema.orgs).where(eq(schema.orgs.id, orgId));
    const found = await redis.keys(`wal:${orgId}:*`);
    if (found.length) await redis.del(...found);
  }
  await redis.quit();
  vi.unstubAllEnvs();
}

export type Options = {
  jid?: string;
  canPost?: boolean;
  enabled?: boolean;
  sendAt?: Date;
  createdAt?: Date;
  settings?: Record<string, string>;
  urgent?: boolean;
  sessionStatus?: string;
  attachments?: Array<{ url: string; name: string; mimeType: string; size: number; kind: string }>;
};

async function insertSettings(ctx: Ctx, orgId: string, o: Options) {
  const { db, schema } = ctx;
  if (o.enabled !== false)
    await db
      .insert(schema.systemSettings)
      .values({ key: `wal_enabled_org_${orgId}`, value: 'true', description: 'test' });
  for (const [key, value] of Object.entries(o.settings ?? {}))
    await db.insert(schema.systemSettings).values({ key: `wal_org_${orgId}_${key}`, value, description: 'test' });
}

const sessionStatusOf = (o: Options): string => o.sessionStatus ?? 'active';

export async function createScenario(ctx: Ctx, o: Options = {}) {
  const { db, schema, redis, FakeEngine, processLinkedSend, orgIds, production, GROUP } = ctx;
  const [org] = await db
    .insert(schema.orgs)
    .values({ name: 'wal', slug: `wal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` })
    .returning();
  const orgId = org!.id;
  orgIds.push(orgId);
  const [user] = await db
    .insert(schema.users)
    .values({ orgId, email: `wal-${orgId}@example.test`, name: 'Wal' } as never)
    .returning();
  const [space] = await db
    .insert(schema.spaces)
    .values({ orgId, name: 'Main', createdBy: user!.id } as never)
    .returning();
  const [conn] = await db
    .insert(schema.platformConnections)
    .values({ orgId, platform: 'whatsapp', name: 'Linked', meta: { method: 'linked' } })
    .returning();
  const [channel] = await db
    .insert(schema.channels)
    .values({
      orgId,
      spaceId: space!.id,
      platformConnectionId: conn!.id,
      platform: 'whatsapp',
      externalId: o.jid ?? GROUP,
      name: 'Group',
    } as never)
    .returning();
  const [ann] = await db
    .insert(schema.announcements)
    .values({
      orgId,
      spaceId: space!.id,
      title: 'Hello',
      source: 'Hello',
      createdBy: user!.id,
      urgent: o.urgent ?? false,
      ...(o.attachments ? { attachments: o.attachments } : {}),
      ...(o.sendAt ? { sendAt: o.sendAt } : {}),
      ...(o.createdAt ? { createdAt: o.createdAt } : {}),
    } as never)
    .returning();
  await db.insert(schema.deliveryLog).values({ announcementId: ann!.id, channelId: channel!.id });
  await db.insert(schema.whatsappLinkedSessions).values({ connectionId: conn!.id, orgId, status: sessionStatusOf(o) });
  await db.insert(schema.whatsappLinkedTargets).values({
    channelId: channel!.id,
    connectionId: conn!.id,
    orgId,
    jid: o.jid ?? GROUP,
    kind: 'group',
    canPost: o.canPost ?? true,
  });
  await insertSettings(ctx, orgId, o);
  const engine = new FakeEngine();
  engine.setState(conn!.id, 'active');
  const requeue = vi.fn(async () => undefined);
  const sleeps: number[] = [];
  const job = {
    announcementId: ann!.id,
    channelId: channel!.id,
    env: 'live',
    text: 'Hello team',
    ...(o.urgent ? { urgent: true } : {}),
  };
  const run = (env: NodeJS.ProcessEnv = production, now?: () => number) =>
    processLinkedSend(job, {
      db,
      redis,
      engine,
      requeue,
      sleep: async (ms) => void sleeps.push(ms),
      random: () => 0,
      environment: env,
      ...(now ? { now } : {}),
    });
  const delivery = async () =>
    (await db.select().from(schema.deliveryLog).where(eq(schema.deliveryLog.announcementId, ann!.id)))[0]!;
  return {
    orgId,
    connId: conn!.id,
    channelId: channel!.id,
    annId: ann!.id,
    engine,
    requeue,
    sleeps,
    run,
    delivery,
    job,
  };
}
