import { afterEach, describe, expect, it, vi } from 'vitest';
import { BaileysEngine, authStateFrom, type SocketLike } from '../lib/whatsapp-linked/baileys-engine.js';
import { versionSource, type WaVersion } from '../lib/whatsapp-linked/timing.js';
import { LinkedSendError, type LinkedEvent } from '../lib/whatsapp-linked/engine.js';
import type { AuthStore } from '../lib/whatsapp-linked/auth-state.js';

const CONN = '22222222-2222-4222-8222-222222222222';

function memoryStore(): AuthStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getCreds: async () => data.get('creds') ?? null,
    setCreds: async (v) => void data.set('creds', v),
    getKey: async (t, id) => data.get(`${t}:${id}`) ?? null,
    setKey: async (t, id, v) => void (v === null ? data.delete(`${t}:${id}`) : data.set(`${t}:${id}`, v)),
    clear: async () => data.clear(),
    resetCache: async () => undefined,
  };
}

function fakeSocket() {
  const handlers = new Map<string, (u: never) => void>();
  const calls = {
    sent: [] as unknown[],
    presence: [] as string[],
    codes: [] as string[],
    ended: 0,
    probes: 0,
    uploads: [] as unknown[],
    relayed: [] as unknown[],
  };
  const socket: SocketLike & {
    fire: (e: string, u: unknown) => void;
    groups: Record<string, unknown>;
    channels: Record<string, string[]> | Error;
    channelNames: Record<string, string>;
    failWith: unknown;
    hang: boolean;
    probe: 'ok' | 'hang' | 'fail';
  } = {
    ev: { on: (event, handler) => void handlers.set(event, handler) },
    user: { id: '2348000000000:12@s.whatsapp.net' },
    groups: {},
    channels: {},
    channelNames: {},
    failWith: null,
    hang: false,
    probe: 'ok',
    async fetchPrivacySettings() {
      calls.probes++;
      if (this.probe === 'hang') return new Promise(() => undefined);
      if (this.probe === 'fail') throw new Error('not connected');
      return {};
    },
    async sendMessage(jid, content, options) {
      if (this.hang) return new Promise<never>(() => undefined);
      if (this.failWith) throw this.failWith;
      calls.sent.push({ jid, content, options });
      return { key: { id: `wamid-${calls.sent.length}` } };
    },
    async waUploadToServer(_path, opts) {
      calls.uploads.push(opts);
      return { mediaUrl: 'https://mmg.whatsapp.net/file', directPath: '/v/file' };
    },
    async relayMessage(jid, message, options) {
      calls.relayed.push({ jid, message, options });
      return options.messageId ?? '';
    },
    async sendPresenceUpdate(type) {
      calls.presence.push(type);
    },
    async groupFetchAllParticipating() {
      return this.groups as never;
    },
    async newsletterAdminCapabilities() {
      if (this.channels instanceof Error) throw this.channels;
      return this.channels;
    },
    async newsletterMetadata(_type, key) {
      const name = this.channelNames[key];
      if (name === undefined) throw new Error('not found');
      return { name };
    },
    async requestPairingCode(phone) {
      calls.codes.push(phone);
      return 'ABCD-1234';
    },
    end() {
      calls.ended++;
    },
    fire: (event, update) => handlers.get(event)?.(update as never),
  };
  return { socket, calls };
}

async function started(method: 'qr' | 'code' = 'qr', phoneNumber?: string) {
  const store = memoryStore();
  const { socket, calls } = fakeSocket();
  const events: LinkedEvent[] = [];
  const clock = { ms: new Date('2027-01-05T10:00:00Z').getTime() };
  const configs: Array<{ version?: WaVersion }> = [];
  const engine = new BaileysEngine({
    authFor: async () => store,
    makeSocket: async (config) => (configs.push(config), socket),
    latestVersion: async () => [2, 3000, 42],
    now: () => new Date(clock.ms),
    sendTimeoutMs: 20,
    health: { everyMs: 3_600_000, idleMs: 60_000, probeMs: 20 },
  });
  engine.onEvent((e) => events.push(e));
  await engine.start({ connectionId: CONN, method, ...(phoneNumber ? { phoneNumber } : {}) });
  return { engine, socket, calls, events, store, clock, configs };
}

afterEach(() => vi.restoreAllMocks());

describe('the WhatsApp Web version', () => {
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

  it('is read from WhatsApp, kept for an hour, then read again', async () => {
    const fetchVersion = vi.fn(async () => ({ version: [2, 3000, 1] as WaVersion, isLatest: true }));
    const clock = { ms: 0 };
    const get = versionSource(fetchVersion, () => new Date(clock.ms));
    expect(await get()).toEqual([2, 3000, 1]);
    clock.ms = 59 * 60_000;
    await get();
    expect(fetchVersion).toHaveBeenCalledTimes(1);
    clock.ms = 61 * 60_000;
    await get();
    expect(fetchVersion).toHaveBeenCalledTimes(2);
  });

  it('falls back to the built-in version, and says so, when WhatsApp does not give a current one', async () => {
    const log = quiet();
    const stale = versionSource(async () => ({ version: [2, 1, 1], isLatest: false }));
    expect(await stale()).toBeUndefined();
    const broken = versionSource(async () => {
      throw new Error('offline');
    });
    expect(await broken()).toBeUndefined();
    expect(log).toHaveBeenCalledTimes(2);
  });

  it('is not asked for again for a minute after it could not be read', async () => {
    quiet();
    const clock = { ms: 0 };
    const fetchVersion = vi.fn(async () => {
      throw new Error('offline');
    });
    const get = versionSource(fetchVersion, () => new Date(clock.ms));
    await get();
    clock.ms = 30_000;
    await get();
    expect(fetchVersion).toHaveBeenCalledTimes(1);
    clock.ms = 61_000;
    await get();
    expect(fetchVersion).toHaveBeenCalledTimes(2);
  });

  it('is handed to the socket when it is opened', async () => {
    const { configs } = await started();
    expect(configs[0]?.version).toEqual([2, 3000, 42]);
  });
});

describe('the auth state', () => {
  it('stores credentials and keys as text, and reads binary values back as they were', async () => {
    const store = memoryStore();
    const { state, saveCreds } = await authStateFrom(store);
    await saveCreds();
    await state.keys.set({ session: { 'a.1': new Uint8Array([1, 2, 3]) as never, 'b.2': null as never } });
    const again = await authStateFrom(store);
    expect(again.state.creds.noiseKey.private).toEqual(state.creds.noiseKey.private);
    const got = await again.state.keys.get('session', ['a.1', 'b.2']);
    expect(Array.from(got['a.1'] as Uint8Array)).toEqual([1, 2, 3]);
    expect(got['b.2']).toBeUndefined();
    expect(JSON.stringify([...store.data.values()])).not.toContain('undefined');
  });

  it('removes a key written as null', async () => {
    const store = memoryStore();
    const { state } = await authStateFrom(store);
    await state.keys.set({ session: { x: new Uint8Array([9]) as never } });
    await state.keys.set({ session: { x: null as never } });
    expect(store.data.has('session:x')).toBe(false);
  });
});

describe('the engine, with the library replaced by a fake socket', () => {
  it('shows each new QR code, then goes active when the connection opens', async () => {
    const { engine, socket, events } = await started();
    socket.fire('connection.update', { qr: 'qr-1' });
    socket.fire('connection.update', { connection: 'open' });
    expect(events).toEqual([
      { type: 'qr', connectionId: CONN, qr: 'qr-1' },
      { type: 'state', connectionId: CONN, state: 'active' },
    ]);
    expect(engine.state(CONN)).toBe('active');
  });

  it('asks for a pairing code once, with digits only, when linking by code', async () => {
    const { socket, calls, events } = await started('code', '+234 800 000 0000');
    socket.fire('connection.update', { qr: 'qr-1' });
    socket.fire('connection.update', { qr: 'qr-2' });
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.codes).toEqual(['2348000000000']);
    expect(events).toEqual([{ type: 'pairing_code', connectionId: CONN, code: 'ABCD-1234' }]);
  });

  it.each([
    [401, 'logged_out', 'logged_out'],
    [403, 'refused', 'logged_out'],
    [440, 'replaced', 'needs_relink'],
    [515, 'restart', 'linking'],
    [408, 'lost', 'linking'],
  ])('maps a close with code %i to %s', async (code, reason, state) => {
    const { engine, socket, events } = await started();
    socket.fire('connection.update', { connection: 'open' });
    events.length = 0;
    socket.fire('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: code } } },
    });
    expect(events.at(-1)).toEqual({ type: 'closed', connectionId: CONN, reason });
    expect(events[0]).toEqual({ type: 'state', connectionId: CONN, state });
    expect(events.some((e) => e.type === 'logout')).toBe(reason === 'logged_out');
    expect(engine.state(CONN)).toBe('needs_relink');
  });

  it('turns incoming messages and receipts into events, and ignores the number’s own messages', async () => {
    const { socket, events } = await started();
    socket.fire('messages.upsert', {
      type: 'notify',
      messages: [
        { key: { remoteJid: 'g@g.us', id: 'm1', fromMe: false }, messageTimestamp: 1_800_000_000 },
        { key: { remoteJid: 'g@g.us', id: 'm2', fromMe: true } },
      ],
    });
    socket.fire('messages.upsert', { type: 'append', messages: [{ key: { remoteJid: 'g@g.us', id: 'm3' } }] });
    socket.fire('message-receipt.update', [{ key: { remoteJid: 'g@g.us', id: 'm1' } }]);
    expect(events.map((e) => e.type)).toEqual(['message', 'receipt']);
    expect(events[0]).toMatchObject({ jid: 'g@g.us', messageId: 'm1', at: '2027-01-15T08:00:00.000Z' });
  });

  it('saves updated credentials', async () => {
    const { socket, store } = await started();
    socket.fire('creds.update', {});
    await new Promise((r) => setTimeout(r, 0));
    expect(store.data.get('creds')).toBeTruthy();
  });

  it('lists groups, and only where the number may post', async () => {
    const { engine, socket } = await started();
    socket.fire('connection.update', { connection: 'open' });
    socket.groups = {
      open: { id: 'open@g.us', subject: 'Open group', announce: false },
      adminOnlyMine: {
        id: 'a@g.us',
        subject: 'Admins, me',
        announce: true,
        participants: [{ id: '2348000000000@s.whatsapp.net', admin: 'admin' }],
      },
      adminOnlyNotMine: {
        id: 'b@g.us',
        subject: 'Admins, not me',
        announce: true,
        participants: [{ id: '2349999999999@s.whatsapp.net', admin: 'admin' }, { id: '2348000000000@s.whatsapp.net' }],
      },
      news: { id: 'c@g.us', subject: 'Announcements', announce: true, isCommunityAnnounce: true, participants: [] },
    };
    const { targets, channelsUnavailable } = await engine.listTargets(CONN);
    expect(targets.map((t) => [t.jid, t.kind, t.canPost])).toEqual([
      ['open@g.us', 'group', true],
      ['a@g.us', 'group', true],
      ['b@g.us', 'group', false],
      ['c@g.us', 'community_announcement', false],
    ]);
  });

  it('lists every channel the number manages beside the groups, with a readable name when the lookup fails', async () => {
    const { engine, socket } = await started();
    socket.fire('connection.update', { connection: 'open' });
    socket.groups = { open: { id: 'open@g.us', subject: 'Open group', announce: false } };
    socket.channels = { '120363@newsletter': ['EDIT'], '120364@newsletter': [] };
    socket.channelNames = { '120363@newsletter': 'Partner news' };
    const { targets, channelsUnavailable } = await engine.listTargets(CONN);
    expect(targets.map((t) => [t.jid, t.kind, t.name, t.canPost])).toEqual([
      ['open@g.us', 'group', 'Open group', true],
      ['120363@newsletter', 'newsletter', 'Partner news', true],
      ['120364@newsletter', 'newsletter', 'WhatsApp channel', true],
    ]);
    expect(channelsUnavailable).toBe(false);
  });

  it('still lists the groups when the channel lookup fails', async () => {
    const { engine, socket } = await started();
    socket.fire('connection.update', { connection: 'open' });
    socket.groups = { open: { id: 'open@g.us', subject: 'Open group', announce: false } };
    socket.channels = new Error('timed out');
    const { targets, channelsUnavailable } = await engine.listTargets(CONN);
    expect(targets.map((t) => t.jid)).toEqual(['open@g.us']);
    expect(channelsUnavailable).toBe(true);
  });

  it('sends text, quoting the original when replying, and returns the message id', async () => {
    const { engine, socket, calls } = await started();
    socket.fire('connection.update', { connection: 'open' });
    await expect(engine.send(CONN, { jid: 'g@g.us', text: 'hi' })).resolves.toEqual({ messageId: 'wamid-1' });
    await engine.send(CONN, { jid: 'g@g.us', text: 'fix', replyToMessageId: 'old' });
    expect(calls.sent[1]).toMatchObject({
      options: { quoted: { key: { id: 'old', remoteJid: 'g@g.us', fromMe: true } } },
    });
  });

  it('ends a send that is never answered and reports it as unconfirmed, so it is not sent again', async () => {
    const { engine, socket, calls } = await started();
    socket.fire('connection.update', { connection: 'open' });
    socket.hang = true;
    await expect(engine.send(CONN, { jid: 'g@g.us', text: 'x' })).rejects.toMatchObject({ kind: 'unconfirmed' });
    expect(calls.ended).toBe(1);
  });

  it('probes a socket that has been silent, and leaves it alone when it answers', async () => {
    const { engine, socket, calls, clock } = await started();
    socket.fire('connection.update', { connection: 'open' });
    clock.ms += 30_000;
    await engine.checkHealth();
    expect(calls.probes).toBe(0);
    clock.ms += 40_000;
    await engine.checkHealth();
    expect(calls.probes).toBe(1);
    expect(calls.ended).toBe(0);
    clock.ms += 30_000;
    await engine.checkHealth();
    expect(calls.probes).toBe(1);
  });

  it('ends a silent socket whose probe is not answered, or fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const hung = await started();
    hung.socket.fire('connection.update', { connection: 'open' });
    hung.socket.probe = 'hang';
    hung.clock.ms += 120_000;
    await hung.engine.checkHealth();
    expect(hung.calls.ended).toBe(1);

    const failed = await started();
    failed.socket.fire('connection.update', { connection: 'open' });
    failed.socket.probe = 'fail';
    failed.clock.ms += 120_000;
    await failed.engine.checkHealth();
    expect(failed.calls.ended).toBe(1);
  });

  it('probes every silent socket at once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const a = await started();
    const b = await started();
    for (const x of [a, b]) {
      x.socket.fire('connection.update', { connection: 'open' });
      x.socket.probe = 'hang';
      x.clock.ms += 120_000;
    }
    const began = Date.now();
    await Promise.all([a.engine.checkHealth(), b.engine.checkHealth()]);
    expect(Date.now() - began).toBeLessThan(35);
    expect([a.calls.ended, b.calls.ended]).toEqual([1, 1]);
  });

  it('does not probe a number that is not connected', async () => {
    const { engine, calls, clock } = await started();
    clock.ms += 120_000;
    await engine.checkHealth();
    expect(calls.probes).toBe(0);
  });

  it('refuses to send when not active, and maps library errors to plain kinds', async () => {
    const { engine, socket } = await started();
    await expect(engine.send(CONN, { jid: 'g@g.us', text: 'x' })).rejects.toMatchObject({ kind: 'not_connected' });
    socket.fire('connection.update', { connection: 'open' });
    socket.failWith = Object.assign(new Error('rate-overlimit'), { output: { statusCode: 429 } });
    await expect(engine.send(CONN, { jid: 'g@g.us', text: 'x' })).rejects.toMatchObject({ kind: 'rate_limit' });
    socket.failWith = Object.assign(new Error('Connection Closed'), { output: { statusCode: 428 } });
    await expect(engine.send(CONN, { jid: 'g@g.us', text: 'x' })).rejects.toMatchObject({ kind: 'not_connected' });
    socket.failWith = Object.assign(new Error('logged out'), { output: { statusCode: 401 } });
    await expect(engine.send(CONN, { jid: 'g@g.us', text: 'x' })).rejects.toBeInstanceOf(LinkedSendError);
    socket.failWith = new Error('weird');
    await expect(engine.send(CONN, { jid: 'g@g.us', text: 'x' })).rejects.toMatchObject({ kind: 'other' });
  });

  it('shows typing and then stops', async () => {
    const { engine, socket, calls } = await started();
    socket.fire('connection.update', { connection: 'open' });
    await engine.showTyping(CONN, 'g@g.us', 1);
    expect(calls.presence).toEqual(['composing', 'paused']);
  });

  it('ends the socket on stop and ignores what it says afterwards', async () => {
    const { engine, socket, calls, events } = await started();
    await engine.stop(CONN);
    socket.fire('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    });
    expect(calls.ended).toBe(1);
    expect(events).toEqual([]);
  });

  it('logs and ends the socket when credentials cannot be saved, so the supervisor reconnects', async () => {
    const { socket, calls, store } = await started();
    store.setCreds = async () => {
      throw new Error('pooler error');
    };
    socket.fire('creds.update', {});
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.ended).toBe(1);
  });

  it('ends the socket and allows another try when the pairing code cannot be requested', async () => {
    const { socket, calls } = await started('code', '2348000000000');
    socket.requestPairingCode = async () => {
      throw new Error('boom');
    };
    socket.fire('connection.update', { qr: 'qr-1' });
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.ended).toBe(1);
  });

  it('ignores messages from a socket that was stopped', async () => {
    const { engine, socket, events } = await started();
    await engine.stop(CONN);
    socket.fire('messages.upsert', {
      type: 'notify',
      messages: [{ key: { remoteJid: 'g@g.us', id: 'm1', fromMe: false } }],
    });
    expect(events).toEqual([]);
  });
});

async function open() {
  const run = await started();
  run.socket.fire('connection.update', { connection: 'open' });
  return run;
}

describe('sending files', () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );

  it('uploads a photo once, as encrypted media for a group and as plain media for a channel', async () => {
    const { engine, calls } = await open();
    const group = await engine.prepareMedia(
      CONN,
      { data: PNG, name: 'a.png', mimeType: 'image/png', kind: 'image' },
      'group',
    );
    const channel = await engine.prepareMedia(
      CONN,
      { data: PNG, name: 'a.png', mimeType: 'image/png', kind: 'image' },
      'channel',
    );
    expect(calls.uploads).toHaveLength(2);
    expect(calls.uploads[0]).not.toMatchObject({ newsletter: true });
    expect(calls.uploads[1]).toMatchObject({ newsletter: true });
    expect(group).not.toBe(channel);
  });

  it('sends a prepared photo with the caption, and the same upload to a second target', async () => {
    const { engine, calls } = await open();
    const media = await engine.prepareMedia(
      CONN,
      { data: PNG, name: 'a.png', mimeType: 'image/png', kind: 'image' },
      'group',
    );
    const one = await engine.sendPrepared(CONN, { jid: '120363000000000001@g.us', media, caption: 'Hello' });
    const two = await engine.sendPrepared(CONN, { jid: '120363000000000002@g.us', media });
    expect(one.messageId).not.toBe(two.messageId);
    expect(calls.uploads).toHaveLength(1);
    const [first, second] = calls.relayed as Array<{ jid: string; message: { imageMessage?: { caption?: string } } }>;
    expect(first?.jid).toBe('120363000000000001@g.us');
    expect(first?.message.imageMessage?.caption).toBe('Hello');
    expect(second?.message.imageMessage?.caption ?? '').toBe('');
  });

  it('sends a voice note as a voice note, and a document with its name', async () => {
    const { engine, calls } = await open();
    const voice = await engine.prepareMedia(
      CONN,
      { data: Buffer.from('OggS'), name: 'n.ogg', mimeType: 'audio/ogg', kind: 'voice' },
      'group',
    );
    const doc = await engine.prepareMedia(
      CONN,
      { data: Buffer.from('%PDF'), name: 'Plan Q1.pdf', mimeType: 'application/pdf', kind: 'document' },
      'group',
    );
    await engine.sendPrepared(CONN, { jid: '120363000000000001@g.us', media: voice });
    await engine.sendPrepared(CONN, { jid: '120363000000000001@g.us', media: doc, caption: 'Read this' });
    const [a, b] = calls.relayed as Array<{
      message: { audioMessage?: { ptt?: boolean }; documentMessage?: { fileName?: string; caption?: string } };
    }>;
    expect(a?.message.audioMessage?.ptt).toBe(true);
    expect(b?.message.documentMessage).toMatchObject({ fileName: 'Plan Q1.pdf', caption: 'Read this' });
  });

  it('will not send when the phone is not connected', async () => {
    const { engine } = await open();
    await engine.stop(CONN);
    await expect(engine.sendPrepared(CONN, { jid: '1@g.us', media: 'AA==' })).rejects.toMatchObject({
      kind: 'not_connected',
    });
  });
});
