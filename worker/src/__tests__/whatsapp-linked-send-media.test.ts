import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createScenario, closeContext, openContext, type Ctx, type Options } from './helpers/linked-send-scenario.js';

vi.mock('../queues/index.js', () => ({ walSendQueue: { add: vi.fn() }, announcementQueue: { add: vi.fn() } }));
vi.mock('../lib/notify-org.js', () => ({ notifyOrgAdmins: vi.fn(async () => undefined) }));

const dbUrl = process.env['DATABASE_URL'] ?? '';
const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(dbUrl);
const redisUrl = process.env['REDIS_URL'];

describe.skipIf(!local || !redisUrl)('a linked WhatsApp send with files, against a real database and Redis', () => {
  let ctx: Ctx;
  let db: Ctx['db'];
  let redis: Ctx['redis'];
  let schema: Ctx['schema'];
  let processLinkedSend: Ctx['processLinkedSend'];
  let production: NodeJS.ProcessEnv;
  let GROUP: string;
  const scenario = (o: Options = {}) => createScenario(ctx, o);

  beforeAll(async () => {
    ctx = await openContext(dbUrl, redisUrl!);
    ({ schema, db, redis, processLinkedSend, production, GROUP } = ctx);
  });
  afterAll(() => closeContext(ctx));

  const file = (name: string, mimeType: string, kind: string, size = 1000) => ({
    url: `https://files.test/${name}`,
    name,
    mimeType,
    size,
    kind,
  });
  const PHOTO = file('photo.jpg', 'image/jpeg', 'image');
  const PDF = file('plan.pdf', 'application/pdf', 'document');
  const VOICE = file('note.ogg', 'audio/ogg', 'voice');
  const CHANNEL = '120363000000000099@newsletter';
  const daytime = () => Date.UTC(2027, 0, 5, 12, 0, 0);
  let fetched: string[];

  beforeEach(() => {
    fetched = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        fetched.push(url);
        return new Response(new Uint8Array([1, 2, 3]));
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  async function anotherGroup(s: Awaited<ReturnType<typeof scenario>>, jid: string) {
    const [source] = await db.select().from(schema.channels).where(eq(schema.channels.id, s.channelId));
    const [channel] = await db
      .insert(schema.channels)
      .values({ ...source!, id: undefined, externalId: jid, name: 'Other' } as never)
      .returning();
    await db.insert(schema.deliveryLog).values({ announcementId: s.annId, channelId: channel!.id });
    await db.insert(schema.whatsappLinkedTargets).values({
      channelId: channel!.id,
      connectionId: s.connId,
      orgId: s.orgId,
      jid,
      kind: 'group',
      canPost: true,
    });
    return { ...s.job, channelId: channel!.id };
  }

  const deps = (s: Awaited<ReturnType<typeof scenario>>) => ({
    db,
    redis,
    engine: s.engine,
    requeue: s.requeue,
    sleep: async () => undefined,
    random: () => 0,
    environment: production,
    now: daytime,
  });

  it('sends the text as the caption of the first photo, and nothing else', async () => {
    const s = await scenario({ attachments: [PHOTO] });
    await s.run(production, daytime);
    expect(s.engine.sent).toHaveLength(0);
    expect(s.engine.sentMedia).toHaveLength(1);
    expect(s.engine.sentMedia[0]!.msg).toMatchObject({ jid: GROUP, caption: 'Hello team' });
    expect(s.engine.prepared[0]).toMatchObject({ audience: 'group', file: { name: 'photo.jpg', kind: 'image' } });
    expect((await s.delivery()).status).toBe('sent');
  });

  it('sends the text first when the first file is a voice note, then a second file without a caption, each paced', async () => {
    const s = await scenario({ attachments: [VOICE, PDF] });
    await s.run(production, daytime);
    expect(s.engine.sent.map((m) => m.msg.text)).toEqual(['Hello team']);
    expect(s.engine.sentMedia.map((m) => m.msg.caption)).toEqual([undefined, undefined]);
    expect(s.sleeps).toHaveLength(3);
    expect((await s.delivery()).status).toBe('sent');
  });

  it('uploads a file once for every group of the same number, and downloads it once', async () => {
    const s = await scenario({ attachments: [PHOTO] });
    const second = await anotherGroup(s, '120363000000000002@g.us');
    const third = await anotherGroup(s, '120363000000000003@g.us');
    await s.run(production, daytime);
    await processLinkedSend(second, deps(s));
    await processLinkedSend(third, deps(s));
    expect(s.engine.sentMedia).toHaveLength(3);
    expect(s.engine.prepared).toHaveLength(1);
    expect(fetched).toHaveLength(1);
    expect(await redis.keys(`wal:${s.orgId}:${s.connId}:media:*`)).toHaveLength(1);
    expect((await redis.get((await redis.keys(`wal:${s.orgId}:${s.connId}:media:*`))[0]!))!).not.toContain('prepared-');
  });

  it('carries on at the part that failed and never sends a part twice', async () => {
    const s = await scenario({ attachments: [PHOTO, PDF] });
    s.engine.failMediaSendAt = 1;
    await s.run(production, daytime);
    const failed = await s.delivery();
    expect(failed.status).toBe('failed');
    expect(failed.error).toMatch(/Only 1 of 2 messages went out/);
    await db
      .update(schema.deliveryLog)
      .set({ status: 'pending', error: null })
      .where(eq(schema.deliveryLog.announcementId, s.annId));
    await s.run(production, daytime);
    expect(s.engine.sentMedia.map((m) => m.messageId)).toEqual(['fake-media-1', 'fake-media-2']);
    expect(s.engine.sentMedia.map((m) => m.msg.media.split(':')[1])).toEqual(['photo.jpg', 'plan.pdf']);
    expect((await s.delivery()).status).toBe('sent');
  });

  it('takes a photo to a channel as plain media, and refuses a document there with the reason', async () => {
    const photo = await scenario({ jid: CHANNEL, attachments: [PHOTO] });
    await photo.run(production, daytime);
    expect(photo.engine.prepared[0]?.audience).toBe('channel');
    expect((await photo.delivery()).status).toBe('sent');
    const doc = await scenario({ jid: CHANNEL, attachments: [PDF] });
    await doc.run(production, daytime);
    expect(doc.engine.sentMedia).toHaveLength(0);
    expect((await doc.delivery()).error).toBe(
      'Channel Group takes photos and videos only. Remove plan.pdf or choose groups instead.',
    );
  });

  it('fails a file over the limit, and one a linked number cannot send, without reading or sending anything', async () => {
    const big = await scenario({ attachments: [file('huge.jpg', 'image/jpeg', 'image', 17 * 1024 * 1024)] });
    await big.run(production, daytime);
    expect((await big.delivery()).error).toBe('huge.jpg is larger than the 16 MB limit for this kind of file.');
    const gif = await scenario({ attachments: [file('fun.gif', 'image/gif', 'image')] });
    await gif.run(production, daytime);
    expect((await gif.delivery()).error).toMatch(/fun\.gif cannot be sent from a linked WhatsApp number/);
    expect(fetched).toHaveLength(0);
  });

  it('refuses a download that turns out larger than the limit', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array(17 * 1024 * 1024))),
    );
    const s = await scenario({ attachments: [file('lie.jpg', 'image/jpeg', 'image', 100)] });
    await s.run(production, daytime);
    expect(s.engine.sentMedia).toHaveLength(0);
    expect((await s.delivery()).status).toBe('failed');
  });
});
