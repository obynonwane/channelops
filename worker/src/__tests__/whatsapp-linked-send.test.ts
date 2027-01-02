import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { closeContext, createScenario, openContext, type Ctx, type Options } from './helpers/linked-send-scenario.js';

const h = vi.hoisted(() => ({
  notified: vi.fn(async (..._args: unknown[]) => undefined),
  add: vi.fn(async (..._args: unknown[]) => undefined),
}));
vi.mock('../queues/index.js', () => ({ walSendQueue: { add: h.add }, announcementQueue: { add: vi.fn() } }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: h.notified }));

const dbUrl = process.env['DATABASE_URL'] ?? '';
const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(dbUrl);
const redisUrl = process.env['REDIS_URL'];

describe.skipIf(!local || !redisUrl)('a linked WhatsApp send, against a real database and Redis', () => {
  let schema: typeof import('../db/index.js');
  let db: ReturnType<typeof import('../db/index.js').createDb>;
  let redis: Redis;
  let FakeEngine: typeof import('../lib/whatsapp-linked/fake-engine.js').FakeEngine;
  let LinkedSendError: typeof import('../lib/whatsapp-linked/engine.js').LinkedSendError;
  let processLinkedSend: typeof import('../processors/whatsapp-linked-send.js').processLinkedSend;
  let walKeys: typeof import('../lib/whatsapp-linked/keys.js').walKeys;
  let orgIds: string[];
  const GROUP = '120363000000000001@g.us';
  const production = { NODE_ENV: 'production' } as NodeJS.ProcessEnv;

  beforeAll(async () => {
    const c = await openContext(dbUrl, redisUrl!);
    ({ schema, db, redis, FakeEngine, processLinkedSend, orgIds } = c);
    ({ LinkedSendError } = await import('../lib/whatsapp-linked/engine.js'));
    ({ walKeys } = await import('../lib/whatsapp-linked/keys.js'));
  });

  afterAll(() => closeContext(ctx()));

  const ctx = (): Ctx => ({ schema, db, redis, FakeEngine, processLinkedSend, orgIds, production, GROUP });
  const scenario = (o: Options = {}) => createScenario(ctx(), o);

  it('sends the message, marks it sent and pauses before the next', async () => {
    const s = await scenario();
    await s.run();
    expect(s.engine.sent).toHaveLength(1);
    expect(s.engine.sent[0]!.msg).toEqual({ jid: GROUP, text: 'Hello team' });
    expect((await s.delivery()).status).toBe('sent');
    expect(s.sleeps).toEqual([3000]);
    const [ann] = await db.select().from(schema.announcements).where(eq(schema.announcements.id, s.annId));
    expect(ann?.status).toBe('sent');
    expect(await redis.exists(walKeys(s.orgId, s.connId).sendLock)).toBe(0);
  });

  it('does not send the same message twice', async () => {
    const s = await scenario();
    await s.run();
    await s.run();
    expect(s.engine.sent).toHaveLength(1);
  });

  it('never sends to a single person, whatever the channel row says', async () => {
    const s = await scenario({ jid: '2348000000000@s.whatsapp.net' });
    await s.run();
    expect(s.engine.sent).toHaveLength(0);
    const d = await s.delivery();
    expect(d.status).toBe('failed');
    expect(d.error).toMatch(/groups and channels/);
    const [ann] = await db.select().from(schema.announcements).where(eq(schema.announcements.id, s.annId));
    expect(ann?.status).toBe('sent');
  });

  it('does not post where the number may not post', async () => {
    const s = await scenario({ canPost: false });
    await s.run();
    expect(s.engine.sent).toHaveLength(0);
    expect((await s.delivery()).status).toBe('failed');
  });

  it('outside production only sends to a group on the allow-list', async () => {
    const s = await scenario();
    await s.run({ NODE_ENV: 'development' } as NodeJS.ProcessEnv);
    expect(s.engine.sent).toHaveLength(0);
    expect((await s.delivery()).error).toMatch(/allow-list/);
    const t = await scenario();
    await t.run({ NODE_ENV: 'development', ALLOWED_TEST_JIDS: `other@g.us, ${GROUP}` } as NodeJS.ProcessEnv);
    expect(t.engine.sent).toHaveLength(1);
  });

  it('holds the message when the method is switched off', async () => {
    const s = await scenario({ enabled: false });
    await s.run();
    expect(s.engine.sent).toHaveLength(0);
    const d = await s.delivery();
    expect(d.status).toBe('held');
    expect(d.error).toMatch(/switched off/);
  });

  it('holds the message while the phone is not connected', async () => {
    const s = await scenario();
    s.engine.setState(s.connId, 'needs_relink');
    await s.run();
    expect((await s.delivery()).status).toBe('held');
    expect(s.engine.sent).toHaveLength(0);
  });

  it('holds it and comes back later when the daily cap is reached', async () => {
    const s = await scenario({ settings: { default_daily_cap: '1' } });
    const other = await scenario({ settings: { default_daily_cap: '1' } });
    await s.run();
    await redis.incr(walKeys(other.orgId, other.connId).daily(new Date().toISOString().slice(0, 10)));
    await other.run();
    expect(other.engine.sent).toHaveLength(0);
    expect((await other.delivery()).status).toBe('held');
    expect(other.requeue).toHaveBeenCalledTimes(1);
    const [again, delay] = other.requeue.mock.calls[0] as unknown as [{ round: number }, number];
    expect(again.round).toBe(1);
    expect(delay).toBeGreaterThan(0);
  });

  it('puts the message back when another send holds the number', async () => {
    const s = await scenario();
    await redis.set(walKeys(s.orgId, s.connId).sendLock, 'other-worker', 'PX', 10_000);
    await s.run();
    expect(s.engine.sent).toHaveLength(0);
    expect(s.requeue).toHaveBeenCalledTimes(1);
    expect((await s.delivery()).status).toBe('pending');
    expect((s.requeue.mock.calls[0] as unknown as [unknown])[0]).toMatchObject({ round: 1 });
  });

  it('lets an urgent message through quiet hours', async () => {
    const quiet = () => Date.UTC(2027, 0, 5, 2, 0, 0);
    const calm = await scenario();
    await calm.run(production, quiet);
    expect((await calm.delivery()).status).toBe('held');
    const urgent = await scenario({ urgent: true });
    await urgent.run(production, quiet);
    expect(urgent.engine.sent).toHaveLength(1);
  });

  it('shows typing first only when staff switched it on', async () => {
    const s = await scenario({ settings: { typing_enabled: 'true' } });
    await s.run();
    expect(s.engine.typing).toEqual([{ connectionId: s.connId, jid: GROUP, ms: 1000 }]);
    const t = await scenario();
    await t.run();
    expect(t.engine.typing).toHaveLength(0);
  });

  it('fails the message and pauses the number after repeated errors, telling the admins once', async () => {
    h.notified.mockClear();
    const s = await scenario();
    for (let i = 0; i < 3; i++) {
      await db
        .update(schema.deliveryLog)
        .set({ status: 'pending', error: null })
        .where(eq(schema.deliveryLog.announcementId, s.annId));
      s.engine.failNextSendWith = new LinkedSendError('boom', 'rate_limit');
      await s.run();
    }
    expect((await s.delivery()).status).toBe('failed');
    const paused = h.notified.mock.calls.filter((c) => String(c[1]).includes('is paused'));
    expect(paused).toHaveLength(1);
    await db
      .update(schema.deliveryLog)
      .set({ status: 'pending', error: null })
      .where(eq(schema.deliveryLog.announcementId, s.annId));
    await s.run();
    expect(s.engine.sent).toHaveLength(0);
    expect((await s.delivery()).status).toBe('held');
  });

  it('fails, without trying again, a message WhatsApp never confirmed', async () => {
    const s = await scenario();
    s.engine.failNextSendWith = new LinkedSendError('no answer', 'unconfirmed');
    await s.run(production, () => Date.UTC(2027, 0, 5, 12, 0, 0));
    const d = await s.delivery();
    expect(d.status).toBe('failed');
    expect(d.error).toMatch(/check the group before sending it again/);
  });

  it('marks the link as logged out and holds the message', async () => {
    const s = await scenario();
    s.engine.failNextSendWith = new LinkedSendError('logged out', 'logged_out');
    await s.run();
    expect((await s.delivery()).status).toBe('held');
    const [session] = await db
      .select()
      .from(schema.whatsappLinkedSessions)
      .where(eq(schema.whatsappLinkedSessions.connectionId, s.connId));
    expect(session?.status).toBe('logged_out');
  });

  it('gives up on a message held longer than the staff limit', async () => {
    const s = await scenario({ createdAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) });
    await s.run();
    const d = await s.delivery();
    expect(d.status).toBe('failed');
    expect(d.error).toMatch(/within 7 days/);
    expect(s.engine.sent).toHaveLength(0);
  });

  it('sends a test message at once, even in quiet hours, and again after it was sent', async () => {
    const s = await scenario();
    const quiet = () => Date.UTC(2027, 0, 5, 2, 0, 0);
    const test = { ...s.job, env: 'test' };
    const run = () =>
      processLinkedSend(test, {
        db,
        redis,
        engine: s.engine,
        requeue: s.requeue,
        sleep: async () => undefined,
        random: () => 0,
        environment: production,
        now: quiet,
      });
    await run();
    await run();
    expect(s.engine.sent).toHaveLength(2);
    expect(s.requeue).not.toHaveBeenCalled();
  });

  it('keeps a message marked sent when only its counts could not be saved', async () => {
    const s = await scenario();
    const broken = {
      ...redis,
      multi: () => {
        throw new Error('redis down');
      },
    } as unknown as Redis;
    const real = Object.create(redis, { multi: { value: broken.multi } }) as Redis;
    await processLinkedSend(s.job, {
      db,
      redis: real,
      engine: s.engine,
      requeue: s.requeue,
      sleep: async () => undefined,
      random: () => 0,
      environment: production,
    });
    expect(s.engine.sent).toHaveLength(1);
    expect((await s.delivery()).status).toBe('sent');
  });

  describe('handing a message over from the dispatcher', () => {
    it('queues it once, under one job id per message, when the method is on and the phone is linked', async () => {
      h.add.mockClear();
      const { handOffLinkedSend, requeueLinkedSend } = await import('../lib/whatsapp-linked/handoff.js');
      const s = await scenario();
      await handOffLinkedSend(db, { orgId: s.orgId, connectionId: s.connId, job: s.job });
      expect(h.add).toHaveBeenCalledWith(
        'send',
        s.job,
        expect.objectContaining({ jobId: `wal:${s.annId}:${s.channelId}:live` }),
      );
      expect((await s.delivery()).status).toBe('pending');
      await requeueLinkedSend({ ...s.job, round: 2 }, 5000);
      expect(h.add).toHaveBeenLastCalledWith(
        'send',
        expect.objectContaining({ round: 2 }),
        expect.objectContaining({ delay: 5000, jobId: `wal:${s.annId}:${s.channelId}:live:r2` }),
      );
    });

    it('holds it, and queues nothing, when the method is off or the phone is not linked', async () => {
      h.add.mockClear();
      const { handOffLinkedSend } = await import('../lib/whatsapp-linked/handoff.js');
      const off = await scenario({ enabled: false });
      await handOffLinkedSend(db, { orgId: off.orgId, connectionId: off.connId, job: off.job });
      expect((await off.delivery()).error).toMatch(/switched off/);
      const unlinked = await scenario();
      await db
        .update(schema.whatsappLinkedSessions)
        .set({ status: 'needs_relink' })
        .where(eq(schema.whatsappLinkedSessions.connectionId, unlinked.connId));
      await handOffLinkedSend(db, { orgId: unlinked.orgId, connectionId: unlinked.connId, job: unlinked.job });
      const d = await unlinked.delivery();
      expect(d.status).toBe('held');
      expect(d.error).toMatch(/Link it again/);
      expect(h.add).not.toHaveBeenCalled();
    });
  });
});
