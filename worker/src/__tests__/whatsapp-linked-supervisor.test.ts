import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { reconnectDelayMs } from '../lib/whatsapp-linked/backoff.js';

const h = vi.hoisted(() => ({ dispatch: vi.fn(async (..._a: unknown[]) => undefined) }));
vi.mock('../processors/channel-dispatch.js', () => ({ processChannelDispatch: h.dispatch }));

describe('reconnectDelayMs', () => {
  it('doubles up to a minute, with jitter either side', () => {
    expect(reconnectDelayMs(0, () => 0.5)).toBe(1000);
    expect(reconnectDelayMs(3, () => 0.5)).toBe(8000);
    expect(reconnectDelayMs(20, () => 0.5)).toBe(60_000);
    expect(reconnectDelayMs(3, () => 0)).toBe(6000);
    expect(reconnectDelayMs(3, () => 1)).toBe(10_000);
  });
});

const dbUrl = process.env['DATABASE_URL'] ?? '';
const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(dbUrl);
const redisUrl = process.env['REDIS_URL'];

describe.skipIf(!local || !redisUrl)('the linked-phone supervisor, against a real database and Redis', () => {
  let schema: typeof import('../db/index.js');
  let db: ReturnType<typeof import('../db/index.js').createDb>;
  let redis: Redis;
  let FakeEngine: typeof import('../lib/whatsapp-linked/fake-engine.js').FakeEngine;
  let LinkedSupervisor: typeof import('../lib/whatsapp-linked/supervisor.js').LinkedSupervisor;
  let walKeys: typeof import('../lib/whatsapp-linked/keys.js').walKeys;
  let resolveSettings: typeof import('../lib/whatsapp-linked/settings.js').resolveSettings;
  let releaseHeldForConnection: typeof import('../processors/whatsapp-linked-release.js').releaseHeldForConnection;
  const orgIds: string[] = [];

  beforeAll(async () => {
    schema = await import('../db/index.js');
    db = schema.createDb(dbUrl);
    redis = new Redis(redisUrl!);
    ({ FakeEngine } = await import('../lib/whatsapp-linked/fake-engine.js'));
    ({ LinkedSupervisor } = await import('../lib/whatsapp-linked/supervisor.js'));
    ({ walKeys } = await import('../lib/whatsapp-linked/keys.js'));
    ({ resolveSettings } = await import('../lib/whatsapp-linked/settings.js'));
    ({ releaseHeldForConnection } = await import('../processors/whatsapp-linked-release.js'));
  });

  afterAll(async () => {
    for (const orgId of orgIds) {
      const anns = await db
        .select({ id: schema.announcements.id })
        .from(schema.announcements)
        .where(eq(schema.announcements.orgId, orgId));
      for (const a of anns) await db.delete(schema.deliveryLog).where(eq(schema.deliveryLog.announcementId, a.id));
      await db.delete(schema.announcements).where(eq(schema.announcements.orgId, orgId));
      await db.delete(schema.channels).where(eq(schema.channels.orgId, orgId));
      await db.delete(schema.platformConnections).where(eq(schema.platformConnections.orgId, orgId));
      await db.delete(schema.spaces).where(eq(schema.spaces.orgId, orgId));
      await db.delete(schema.users).where(eq(schema.users.orgId, orgId));
      await db.delete(schema.orgs).where(eq(schema.orgs.id, orgId));
      const found = await redis.keys(`wal:${orgId}:*`);
      if (found.length) await redis.del(...found);
    }
    await redis.quit();
  });

  async function numberOf(status: string, lastSeenAt?: Date) {
    const [org] = await db
      .insert(schema.orgs)
      .values({ name: 'sup', slug: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` })
      .returning();
    const orgId = org!.id;
    orgIds.push(orgId);
    const [conn] = await db
      .insert(schema.platformConnections)
      .values({ orgId, platform: 'whatsapp', name: 'Linked', meta: { method: 'linked' } })
      .returning();
    await db
      .insert(schema.whatsappLinkedSessions)
      .values({ connectionId: conn!.id, orgId, status, ...(lastSeenAt ? { lastSeenAt } : {}) });
    return { orgId, connId: conn!.id, keys: walKeys(orgId, conn!.id) };
  }

  function supervisorFor(n: { orgId: string }, over: { enabled?: boolean; now?: () => number } = {}) {
    const engine = new FakeEngine();
    const calls = {
      cleared: [] as string[],
      notified: [] as string[][],
      released: [] as string[],
      published: [] as string[],
      scheduled: [] as number[],
    };
    let now = over.now ?? (() => Date.now());
    const flag = { enabled: over.enabled !== false };
    const sup = new LinkedSupervisor({
      db,
      redis,
      engine,
      clearAuth: async (id) => void calls.cleared.push(id),
      publish: async (e) => void calls.published.push(e.type),
      notify: async (org, subject) => void calls.notified.push([org, subject]),
      releaseHeld: async (id) => void calls.released.push(id),
      readSettings: async (orgId) =>
        resolveSettings(flag.enabled ? [{ key: 'wal_enabled_global', value: 'true' }] : [], orgId, true),
      now: () => now(),
      random: () => 0.5,
      schedule: (_fn, ms) => void calls.scheduled.push(ms),
    });
    return {
      engine,
      sup,
      calls,
      setEnabled: (on: boolean) => (flag.enabled = on),
      setNow: (fn: () => number) => (now = fn),
    };
  }

  const startedOf = (s: { engine: { started: Array<{ connectionId: string }> } }, n: { connId: string }) =>
    s.engine.started.filter((o) => o.connectionId === n.connId);

  const session = async (id: string) =>
    (
      await db.select().from(schema.whatsappLinkedSessions).where(eq(schema.whatsappLinkedSessions.connectionId, id))
    )[0]!;

  it('starts an active number once, and leaves one that another process holds', async () => {
    const n = await numberOf('active');
    const a = supervisorFor(n);
    const b = supervisorFor(n);
    await a.sup.reconcile();
    await a.sup.reconcile();
    await b.sup.reconcile();
    expect(startedOf(a, n)).toEqual([{ connectionId: n.connId, method: 'qr' }]);
    expect(startedOf(b, n)).toHaveLength(0);
    expect(await redis.exists(n.keys.heartbeat)).toBe(1);
  });

  it('starts a number being linked only when the screen asked, using the asked method', async () => {
    const n = await numberOf('linking');
    const s = supervisorFor(n);
    await s.sup.reconcile();
    expect(startedOf(s, n)).toHaveLength(0);
    await redis.set(n.keys.linkRequest, JSON.stringify({ method: 'code', phoneNumber: '2348000000000' }));
    await s.sup.reconcile();
    expect(startedOf(s, n)).toEqual([{ connectionId: n.connId, method: 'code', phoneNumber: '2348000000000' }]);
    expect(await redis.exists(n.keys.linkRequest)).toBe(0);
  });

  it('stops a running number when staff switch the method off', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    await s.sup.reconcile();
    const stopped: string[] = [];
    s.engine.stop = async (id) => void stopped.push(id);
    s.setEnabled(false);
    await s.sup.reconcile();
    expect(stopped).toEqual([n.connId]);
    expect(await redis.exists(n.keys.session)).toBe(0);
    await s.sup.reconcile();
    expect(stopped).toHaveLength(1);
  });

  it('keeps the QR code and the pairing code for a minute or two, and clears them once linked', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    await s.sup.reconcile();
    s.engine.emit({ type: 'qr', connectionId: n.connId, qr: 'qr-1' });
    s.engine.emit({ type: 'pairing_code', connectionId: n.connId, code: 'ABCD-1234' });
    await new Promise((r) => setTimeout(r, 50));
    expect(await redis.get(n.keys.qr)).toBe('qr-1');
    expect(await redis.ttl(n.keys.qr)).toBeLessThanOrEqual(60);
    expect(await redis.get(n.keys.code)).toBe('ABCD-1234');
    s.engine.setState(n.connId, 'active');
    await new Promise((r) => setTimeout(r, 100));
    expect(await redis.exists(n.keys.qr, n.keys.code)).toBe(0);
  });

  it('records the first link with its warm-up end, and releases held messages each time it goes active', async () => {
    const n = await numberOf('linking');
    const s = supervisorFor(n, { now: () => Date.UTC(2027, 0, 5, 12) });
    await redis.set(n.keys.linkRequest, JSON.stringify({ method: 'qr' }));
    await s.sup.reconcile();
    s.engine.setState(n.connId, 'active');
    await new Promise((r) => setTimeout(r, 150));
    const row = await session(n.connId);
    expect(row.status).toBe('active');
    expect(row.linkedAt?.toISOString()).toBe('2027-01-05T12:00:00.000Z');
    expect(row.warmupUntil?.toISOString()).toBe('2027-01-12T12:00:00.000Z');
    expect(s.calls.released).toEqual([n.connId]);
    s.setNow(() => Date.UTC(2027, 0, 9));
    s.engine.setState(n.connId, 'linking');
    s.engine.setState(n.connId, 'active');
    await new Promise((r) => setTimeout(r, 150));
    expect((await session(n.connId)).warmupUntil?.toISOString()).toBe('2027-01-12T12:00:00.000Z');
    expect(s.calls.released).toHaveLength(2);
  });

  it('opens a dropped connection again after a wait that grows, and at once after a restart request', async () => {
    const n = await numberOf('active');
    let t = Date.UTC(2027, 0, 5, 12);
    const s = supervisorFor(n, { now: () => t });
    await s.sup.reconcile();
    s.engine.emit({ type: 'closed', connectionId: n.connId, reason: 'lost' });
    await new Promise((r) => setTimeout(r, 50));
    expect(s.calls.scheduled).toEqual([1050]);
    await s.sup.reconcile();
    expect(startedOf(s, n)).toHaveLength(1);
    t += 1100;
    s.setNow(() => t);
    await s.sup.reconcile();
    expect(startedOf(s, n)).toHaveLength(2);
    s.engine.emit({ type: 'closed', connectionId: n.connId, reason: 'restart' });
    await new Promise((r) => setTimeout(r, 50));
    await s.sup.reconcile();
    expect(startedOf(s, n)).toHaveLength(3);
    expect(startedOf(s, n)[2]).toEqual(startedOf(s, n)[1]);
  });

  it('after a logout, forgets the old session, marks it, tells the admins and stops trying', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    await s.sup.reconcile();
    s.engine.setState(n.connId, 'logged_out');
    s.engine.emit({ type: 'closed', connectionId: n.connId, reason: 'logged_out' });
    await new Promise((r) => setTimeout(r, 150));
    expect((await session(n.connId)).status).toBe('logged_out');
    expect(s.calls.cleared).toEqual([n.connId]);
    expect(s.calls.notified).toHaveLength(1);
    await s.sup.reconcile();
    expect(startedOf(s, n)).toHaveLength(1);
    expect(await redis.exists(n.keys.session)).toBe(0);
  });

  it('shows a message from the phone as activity', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    await s.sup.onQueuedEvent({
      type: 'message',
      connectionId: n.connId,
      jid: 'g@g.us',
      messageId: 'm',
      at: '2027-01-05T08:00:00.000Z',
    });
    expect((await session(n.connId)).lastSeenAt?.toISOString()).toBe('2027-01-05T08:00:00.000Z');
    await s.sup.onQueuedEvent({ type: 'state', connectionId: n.connId, state: 'active' });
  });

  it('does not turn a logged-out number active again when a late message event arrives', async () => {
    const n = await numberOf('logged_out', new Date(Date.UTC(2027, 0, 1)));
    const s = supervisorFor(n);
    await s.sup.onQueuedEvent({
      type: 'receipt',
      connectionId: n.connId,
      jid: 'g@g.us',
      messageId: 'm',
      at: '2027-01-05T08:00:00.000Z',
    });
    const row = await session(n.connId);
    expect(row.status).toBe('logged_out');
    expect(row.lastSeenAt?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('starts a number once when two reconciles run together', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    await Promise.all([s.sup.reconcile(), s.sup.reconcile(), s.sup.reconcile()]);
    expect(startedOf(s, n)).toHaveLength(1);
  });

  it('stops its connection when another process has taken the number', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    await s.sup.reconcile();
    const stopped: string[] = [];
    s.engine.stop = async (id) => void stopped.push(id);
    await redis.set(n.keys.session, 'another-process');
    await s.sup.reconcile();
    expect(stopped).toEqual([n.connId]);
    expect(await redis.get(n.keys.session)).toBe('another-process');
  });

  it('keeps the link request when starting fails, and tries again', async () => {
    const n = await numberOf('linking');
    const s = supervisorFor(n);
    await redis.set(n.keys.linkRequest, JSON.stringify({ method: 'code', phoneNumber: '2348000000000' }));
    const real = s.engine.start.bind(s.engine);
    let fail = true;
    s.engine.start = async (o) => {
      if (o.connectionId === n.connId && fail) throw new Error('database dropped');
      return real(o);
    };
    await s.sup.reconcile();
    fail = false;
    await s.sup.reconcile();
    expect(startedOf(s, n)).toEqual([{ connectionId: n.connId, method: 'code', phoneNumber: '2348000000000' }]);
  });

  it('writes one sign of life in five minutes for a busy number', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    await s.sup.reconcile();
    for (let i = 0; i < 5; i++)
      s.engine.emit({
        type: 'message',
        connectionId: n.connId,
        jid: 'g@g.us',
        messageId: `m${i}`,
        at: '2027-01-05T08:00:00.000Z',
      });
    await new Promise((r) => setTimeout(r, 100));
    expect(s.calls.published).toEqual(['message']);
  });

  it('stops a number whose session is no longer active or linking, such as an unlinked one', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    await s.sup.reconcile();
    const stopped: string[] = [];
    s.engine.stop = async (id) => void stopped.push(id);
    await db
      .update(schema.whatsappLinkedSessions)
      .set({ status: 'logged_out' })
      .where(eq(schema.whatsappLinkedSessions.connectionId, n.connId));
    await s.sup.reconcile();
    expect(stopped).toEqual([n.connId]);
    expect(await redis.exists(n.keys.session)).toBe(0);
  });

  it('lists the groups for the screen only when asked, and keeps the answer for ten minutes', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    s.engine.targets = [{ jid: 'g@g.us', kind: 'group', name: 'Partners', canPost: true }];
    await s.sup.reconcile();
    s.engine.setState(n.connId, 'active');
    await s.sup.reconcile();
    expect(await redis.exists(n.keys.targets)).toBe(0);
    await redis.set(n.keys.targetsRequest, '1');
    await s.sup.reconcile();
    expect(JSON.parse((await redis.get(n.keys.targets))!)).toEqual({
      targets: s.engine.targets,
      channelsUnavailable: false,
    });
    expect(await redis.ttl(n.keys.targets)).toBeGreaterThan(500);
    expect(await redis.exists(n.keys.targetsRequest)).toBe(0);
  });

  it('passes on that the channels could not be listed', async () => {
    const n = await numberOf('active');
    const s = supervisorFor(n);
    s.engine.channelsUnavailable = true;
    await s.sup.reconcile();
    s.engine.setState(n.connId, 'active');
    await s.sup.reconcile();
    await redis.set(n.keys.targetsRequest, '1');
    await s.sup.reconcile();
    expect(JSON.parse((await redis.get(n.keys.targets))!)).toMatchObject({ channelsUnavailable: true });
    expect(await redis.ttl(n.keys.targets)).toBeLessThanOrEqual(30);
  });

  it('reminds the admins once a day about a phone not seen for the staff-set days', async () => {
    const quiet = await numberOf('active', new Date(Date.UTC(2027, 0, 1)));
    const recent = await numberOf('active', new Date(Date.UTC(2027, 0, 9)));
    const now = () => Date.UTC(2027, 0, 12);
    const a = supervisorFor(quiet, { now });
    const b = supervisorFor(recent, { now });
    expect(await a.sup.remindInactive()).toBeGreaterThanOrEqual(1);
    expect(a.calls.notified.some(([org]) => org === quiet.orgId)).toBe(true);
    expect(await a.sup.remindInactive()).toBe(0);
    await b.sup.remindInactive();
    expect(b.calls.notified.some(([org]) => org === recent.orgId)).toBe(false);
  });

  it('hands every message held for a number back to the dispatcher', async () => {
    const n = await numberOf('active');
    const [user] = await db
      .insert(schema.users)
      .values({ orgId: n.orgId, email: `sup-${n.orgId}@example.test`, name: 'S' } as never)
      .returning();
    const [space] = await db
      .insert(schema.spaces)
      .values({ orgId: n.orgId, name: 'Main', createdBy: user!.id } as never)
      .returning();
    const [channel] = await db
      .insert(schema.channels)
      .values({
        orgId: n.orgId,
        spaceId: space!.id,
        platformConnectionId: n.connId,
        platform: 'whatsapp',
        externalId: 'g@g.us',
        name: 'G',
      } as never)
      .returning();
    const [ann] = await db
      .insert(schema.announcements)
      .values({ orgId: n.orgId, spaceId: space!.id, title: 'T', source: 'T', createdBy: user!.id } as never)
      .returning();
    await db.insert(schema.deliveryLog).values({
      announcementId: ann!.id,
      channelId: channel!.id,
      status: 'held',
      error:
        'Waiting to send from the linked WhatsApp number: The linked phone is not connected. Link it again to send.',
    });
    h.dispatch.mockClear();
    expect(await releaseHeldForConnection(db, n.connId)).toBe(1);
    expect(h.dispatch).toHaveBeenCalledWith({ announcementId: ann!.id, channelId: channel!.id, env: 'live' });
    expect(await releaseHeldForConnection(db, '00000000-0000-4000-8000-000000000000')).toBe(0);
  });
});
