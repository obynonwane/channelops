/** A customer connects their own Discord bot: the token is checked, a server is chosen, and the token is kept encrypted. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));
vi.mock('../db/index.js', () => ({}));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-new' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn(),
  mergePlatformConnectionMeta: vi.fn().mockResolvedValue(undefined),
  setPlatformConnectionStatus: vi.fn().mockResolvedValue(undefined),
}));

import { checkOwnBot, connectOwnBot, OwnBotError } from '../services/discord-own-bot.js';
import {
  createPlatformConnection,
  getPlatformConnectionsByOrg,
  mergePlatformConnectionMeta,
  setPlatformConnectionStatus,
} from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';

const db = {} as Db;
const TOKEN = 'MTIzNDU2.secret-token-value-for-tests';

const json = (body: unknown) => new Response(JSON.stringify(body));

type Routes = {
  me?: unknown;
  guilds?: unknown;
  app?: unknown;
  channelsStatus?: number;
};

function discord(r: Routes = {}) {
  const answers: Record<string, Response> = {
    '/users/@me':
      'me' in r && r.me === null
        ? new Response('no', { status: 401 })
        : json(r.me ?? { id: 'bot-1', username: 'Acme Updates' }),
    '/users/@me/guilds': json(r.guilds ?? [{ id: 'g1', name: 'Friends' }]),
    '/applications/@me': r.app === null ? new Response('no', { status: 403 }) : json(r.app ?? { flags: 1 << 18 }),
    '/guilds/g1/channels': new Response('[]', { status: r.channelsStatus ?? 200 }),
  };
  return vi.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
    expect((init?.headers as Record<string, string>)['Authorization']).toBe(`Bot ${TOKEN}`);
    const path = new URL(String(url)).pathname.replace('/api/v10', '');
    return answers[path]?.clone() ?? new Response('{}', { status: 404 });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPlatformConnectionsByOrg).mockResolvedValue([]);
  process.env['APP_URL'] = 'http://localhost:3001';
});
afterEach(() => vi.restoreAllMocks());

describe('checking a pasted bot token', () => {
  it('names the bot and lists its servers, and stores nothing', async () => {
    discord();
    const result = await checkOwnBot(TOKEN);
    expect(result.bot).toEqual({ id: 'bot-1', name: 'Acme Updates' });
    expect(result.servers).toEqual([{ id: 'g1', name: 'Friends' }]);
    expect(createPlatformConnection).not.toHaveBeenCalled();
    expect(mergePlatformConnectionMeta).not.toHaveBeenCalled();
  });

  it('builds the install link from the bot id, with the thread permissions and no redirect', async () => {
    discord();
    const url = new URL((await checkOwnBot(TOKEN)).installUrl);
    expect(url.searchParams.get('client_id')).toBe('bot-1');
    expect(url.searchParams.get('scope')).toBe('bot applications.commands');
    expect(url.searchParams.has('redirect_uri')).toBe(false);
    const perms = BigInt(url.searchParams.get('permissions') ?? '0');
    expect(perms & (1n << 35n)).toBe(1n << 35n);
    expect(perms & (1n << 38n)).toBe(1n << 38n);
  });

  it('refuses a token Discord does not accept, in plain words, without repeating the token', async () => {
    discord({ me: null });
    const err = await checkOwnBot(TOKEN).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OwnBotError);
    expect((err as OwnBotError).message).toBe(
      'Discord did not accept that bot token. Copy it again from the Bot tab of your application.',
    );
    expect(JSON.stringify(err)).not.toContain(TOKEN);
    expect((err as OwnBotError).message).not.toContain(TOKEN);
  });

  it.each([
    ['on', { flags: 1 << 18 }, true],
    ['on (limited)', { flags: 1 << 19 }, true],
    ['off', { flags: 0 }, false],
  ])('reports Message Content Intent %s', async (_n, app, expected) => {
    discord({ app });
    expect((await checkOwnBot(TOKEN)).messageContentIntent).toBe(expected);
  });

  it('reports null, and does not block, when Discord does not say', async () => {
    discord({ app: null });
    expect((await checkOwnBot(TOKEN)).messageContentIntent).toBeNull();
  });

  it('logs nothing that holds the token', async () => {
    discord({ me: null });
    const spies = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
    await checkOwnBot(TOKEN).catch(() => undefined);
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toContain(TOKEN);
  });
});

describe('connecting a server', () => {
  it('saves a connection with the encrypted token, the bot and the server', async () => {
    discord();
    const result = await connectOwnBot(db, 'org-1', { token: TOKEN, guildId: 'g1' });
    expect(result).toEqual({ connectionId: 'conn-new' });
    expect(createPlatformConnection).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        orgId: 'org-1',
        platform: 'discord',
        name: 'Friends',
        status: 'active',
        meta: {
          guildId: 'g1',
          guildName: 'Friends',
          token: `enc:${TOKEN}`,
          mode: 'bot',
          own: true,
          botId: 'bot-1',
          botName: 'Acme Updates',
        },
      }),
    );
  });

  it('refuses a server the bot is not in', async () => {
    discord();
    await expect(connectOwnBot(db, 'org-1', { token: TOKEN, guildId: 'other' })).rejects.toThrow(
      'Your bot is not in that server yet. Add it, then check again.',
    );
    expect(createPlatformConnection).not.toHaveBeenCalled();
  });

  it('refuses a server whose channels the bot cannot see', async () => {
    discord({ channelsStatus: 403 });
    await expect(connectOwnBot(db, 'org-1', { token: TOKEN, guildId: 'g1' })).rejects.toThrow(
      'Your bot cannot see the channels of that server. Give it the View Channels permission.',
    );
    expect(createPlatformConnection).not.toHaveBeenCalled();
  });

  it('updates the existing connection for the same server instead of adding a second', async () => {
    discord();
    vi.mocked(getPlatformConnectionsByOrg).mockResolvedValue([
      { id: 'conn-old', meta: { guildId: 'g1', mode: 'bot', own: true, token: 'enc:old' } },
      { id: 'conn-hook', meta: { guildId: 'g1', mode: 'webhook' } },
    ] as never);
    const result = await connectOwnBot(db, 'org-1', { token: TOKEN, guildId: 'g1' });
    expect(result).toEqual({ connectionId: 'conn-old' });
    expect(createPlatformConnection).not.toHaveBeenCalled();
    expect(mergePlatformConnectionMeta).toHaveBeenCalledWith(
      db,
      'conn-old',
      'org-1',
      expect.objectContaining({ token: `enc:${TOKEN}`, own: true, botId: 'bot-1', botName: 'Acme Updates' }),
    );
  });

  it('makes a repaired connection active again', async () => {
    discord();
    vi.mocked(getPlatformConnectionsByOrg).mockResolvedValue([
      { id: 'conn-old', meta: { guildId: 'g1', mode: 'bot', own: true } },
    ] as never);
    await connectOwnBot(db, 'org-1', { token: TOKEN, guildId: 'g1' });
    expect(setPlatformConnectionStatus).toHaveBeenCalledWith(db, 'conn-old', 'org-1', 'active');
  });

  it('does not rewrite a server that is connected through the shared bot', async () => {
    discord();
    vi.mocked(getPlatformConnectionsByOrg).mockResolvedValue([
      { id: 'conn-shared', meta: { guildId: 'g1', mode: 'bot', token: 'enc:shared' } },
    ] as never);
    await expect(connectOwnBot(db, 'org-1', { token: TOKEN, guildId: 'g1' })).rejects.toThrow(
      'already connected through the ChannelOps bot',
    );
    expect(mergePlatformConnectionMeta).not.toHaveBeenCalled();
    expect(createPlatformConnection).not.toHaveBeenCalled();
  });

  it('does not touch another organisation connection: it only looks at its own', async () => {
    discord();
    await connectOwnBot(db, 'org-2', { token: TOKEN, guildId: 'g1' });
    expect(getPlatformConnectionsByOrg).toHaveBeenCalledWith(db, 'org-2', 'discord');
  });
});

describe('when Discord is not answering well', () => {
  it.each([429, 503])('says Discord is busy on a %i, not that the token is wrong', async (status) => {
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response('x', { status }));
    await expect(checkOwnBot(TOKEN)).rejects.toThrow('Discord is busy');
  });

  it('says Discord is busy when it cannot be reached at all', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValue(new Error('network'));
    await expect(checkOwnBot(TOKEN)).rejects.toThrow('Discord is busy');
  });

  it('reads every page of a bot that is in more than 200 servers', async () => {
    const page1 = Array.from({ length: 200 }, (_, i) => ({ id: `s${i}`, name: `S${i}` }));
    vi.spyOn(global, 'fetch').mockImplementation(async (url) => {
      const u = new URL(String(url));
      if (u.pathname.endsWith('/users/@me')) return new Response(JSON.stringify({ id: 'b', username: 'B' }));
      if (u.pathname.endsWith('/users/@me/guilds')) {
        return new Response(JSON.stringify(u.searchParams.get('after') ? [{ id: 'last', name: 'Last' }] : page1));
      }
      return new Response('{}', { status: 404 });
    });
    const result = await checkOwnBot(TOKEN);
    expect(result.servers).toHaveLength(201);
    expect(result.servers.at(-1)).toEqual({ id: 'last', name: 'Last' });
  });
});
