import { describe, expect, it } from 'vitest';
import { BaileysEngine, authStateFrom, type SocketLike } from '../lib/whatsapp-linked/baileys-engine.js';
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
  const calls = { sent: [] as unknown[], presence: [] as string[], codes: [] as string[], ended: 0 };
  const socket: SocketLike & {
    fire: (e: string, u: unknown) => void;
    groups: Record<string, unknown>;
    channels: Record<string, string[]> | Error;
    channelNames: Record<string, string>;
    failWith: unknown;
  } = {
    ev: { on: (event, handler) => void handlers.set(event, handler) },
    user: { id: '2348000000000:12@s.whatsapp.net' },
    groups: {},
    channels: {},
    channelNames: {},
    failWith: null,
    async sendMessage(jid, content, options) {
      if (this.failWith) throw this.failWith;
      calls.sent.push({ jid, content, options });
      return { key: { id: `wamid-${calls.sent.length}` } };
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
  const engine = new BaileysEngine({
    authFor: async () => store,
    makeSocket: async () => socket,
    now: () => new Date('2027-01-05T10:00:00Z'),
  });
  engine.onEvent((e) => events.push(e));
  await engine.start({ connectionId: CONN, method, ...(phoneNumber ? { phoneNumber } : {}) });
  return { engine, socket, calls, events, store };
}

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
