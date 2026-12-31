/** The owner sees every channel a Discord server can receive a post in, and picks which to connect. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/safe-fetch.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));
vi.mock('../lib/secrets.js', () => ({ encryptSecret: (s: string) => s, decryptSecret: (s: string) => s }));
vi.mock('../db/index.js', () => ({}));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn(),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn(),
  mergePlatformConnectionMeta: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../repositories/channels.js', () => ({ upsertChannel: vi.fn().mockResolvedValue({ id: 'row' }) }));
vi.mock('../repositories/connection-channels.js', () => ({ findAddedExternalIds: vi.fn().mockResolvedValue([]) }));
vi.mock('../services/channel-home.js', () => ({ placeConnectionChannelsInHomeSpace: vi.fn() }));

import { buildDiscordInstallUrl, listDiscordChannels, syncDiscordChannels } from '../services/discord-connector.js';
import { mergePlatformConnectionMeta } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import { findAddedExternalIds } from '../repositories/connection-channels.js';
import type { Db } from '../db/index.js';

const db = {} as Db;
const audience = { ids: ['aud-1'], byChannel: new Map(), spaceId: 'space-1', assignedBy: 'user-1' };
const ours = { orgId: 'org-1', connectionId: 'conn-1', guildId: 'g1', botToken: 'tok' };

const SERVER = [
  { id: 'cat', name: 'Info', type: 4 },
  { id: 't1', name: 'general', type: 0 },
  { id: 'v1', name: 'lounge', type: 2 },
  { id: 'a1', name: 'news', type: 5 },
  { id: 's1', name: 'town-hall', type: 13 },
  { id: 'f1', name: 'ideas', type: 15 },
  { id: 'm1', name: 'photos', type: 16 },
  { id: 'dir', name: 'directory', type: 14 },
  { id: 'th', name: 'a-thread', type: 11 },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(global, 'fetch').mockImplementation(async () => new Response(JSON.stringify(SERVER), { status: 200 }));
  vi.mocked(findAddedExternalIds).mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

const importedIds = () => vi.mocked(upsertChannel).mock.calls.map((c) => c[1].externalId);
const leftOutSaved = () => {
  const patch = vi.mocked(mergePlatformConnectionMeta).mock.calls.at(-1)?.[3] as { leftOut?: string[] } | undefined;
  return patch?.leftOut;
};

describe('listing the channels of a server', () => {
  it('lists every channel that can receive a post, with its kind, and no category, directory or thread', async () => {
    const list = await listDiscordChannels(db, { ...ours, leftOut: [] });
    expect(list.map((c) => [c.id, c.kind])).toEqual([
      ['t1', 'text'],
      ['v1', 'voice'],
      ['a1', 'announcement'],
      ['s1', 'stage'],
      ['f1', 'forum'],
      ['m1', 'media'],
    ]);
  });

  it('marks the channels already connected and the ones the owner left out earlier', async () => {
    vi.mocked(findAddedExternalIds).mockResolvedValue(['t1']);
    const list = await listDiscordChannels(db, { ...ours, leftOut: ['v1'] });
    expect(list.find((c) => c.id === 't1')).toMatchObject({ connected: true, leftOut: false });
    expect(list.find((c) => c.id === 'v1')).toMatchObject({ connected: false, leftOut: true });
    expect(list.find((c) => c.id === 'a1')).toMatchObject({ connected: false, leftOut: false });
  });
});

describe('whether the bot can post in a channel', () => {
  const routed = (roles: unknown, channels: unknown[] = SERVER) =>
    vi.spyOn(global, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.endsWith('/users/@me')) return new Response(JSON.stringify({ id: 'bot' }), { status: 200 });
      if (u.endsWith('/roles')) return new Response(JSON.stringify(roles), { status: 200 });
      if (u.endsWith('/members/bot')) return new Response(JSON.stringify({ roles: ['r'] }), { status: 200 });
      return new Response(JSON.stringify(channels), { status: 200 });
    });
  const roles = [
    { id: 'g1', permissions: '0' },
    { id: 'r', permissions: String((1n << 10n) | (1n << 11n) | (1n << 35n)) },
  ];

  it('marks a private channel the bot was not let into', async () => {
    const view = String(1n << 10n);
    routed(roles, [
      { id: 't1', name: 'general', type: 0 },
      { id: 'p1', name: 'staff', type: 0, permission_overwrites: [{ id: 'g1', allow: '0', deny: view }] },
    ]);
    const list = await listDiscordChannels(db, { ...ours, leftOut: [] });
    expect(list.map((c) => [c.id, c.botCanPost])).toEqual([
      ['t1', true],
      ['p1', false],
    ]);
  });

  it('does not block anything when Discord refuses the permission lookups', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(global, 'fetch').mockImplementation(async (url) =>
      String(url).endsWith('/channels')
        ? new Response(JSON.stringify(SERVER), { status: 200 })
        : new Response('no', { status: 403 }),
    );
    const list = await listDiscordChannels(db, { ...ours, leftOut: [] });
    expect(list.every((c) => c.botCanPost)).toBe(true);
  });

  it('does not block anything when Discord will not say what the bot may do', async () => {
    const list = await listDiscordChannels(db, { ...ours, leftOut: [] });
    expect(list.every((c) => c.botCanPost)).toBe(true);
  });
});

describe('syncing the ticked channels', () => {
  it('imports only the ticked channels and remembers the rest as left out', async () => {
    const result = await syncDiscordChannels(db, 'conn-1', 'org-1', {
      guildId: 'g1',
      botToken: 'tok',
      audience,
      channelIds: ['t1', 'f1'],
      leftOut: [],
    });
    expect(importedIds()).toEqual(['t1', 'f1']);
    expect(leftOutSaved()?.sort()).toEqual(['a1', 'm1', 's1', 'v1']);
    expect(result).toEqual({ imported: 2, leftOut: 4 });
  });

  it('takes a channel off the left-out list when it is ticked again', async () => {
    await syncDiscordChannels(db, 'conn-1', 'org-1', {
      guildId: 'g1',
      botToken: 'tok',
      audience,
      channelIds: ['v1'],
      leftOut: ['v1', 'a1'],
    });
    expect(importedIds()).toEqual(['v1']);
    expect(leftOutSaved()).not.toContain('v1');
    expect(leftOutSaved()).toContain('a1');
  });

  it('does not count a channel that is already connected as left out', async () => {
    vi.mocked(findAddedExternalIds).mockResolvedValue(['t1']);
    await syncDiscordChannels(db, 'conn-1', 'org-1', {
      guildId: 'g1',
      botToken: 'tok',
      audience,
      channelIds: ['f1'],
      leftOut: [],
    });
    expect(leftOutSaved()).not.toContain('t1');
  });

  it('ignores an id that is not a channel of this server, and a channel that cannot receive posts', async () => {
    await syncDiscordChannels(db, 'conn-1', 'org-1', {
      guildId: 'g1',
      botToken: 'tok',
      audience,
      channelIds: ['not-here', 'cat', 'th', 't1'],
      leftOut: [],
    });
    expect(importedIds()).toEqual(['t1']);
  });

  it('with no ticked list imports every channel not left out, and leaves the left-out list as it was', async () => {
    const result = await syncDiscordChannels(db, 'conn-1', 'org-1', {
      guildId: 'g1',
      botToken: 'tok',
      audience,
      leftOut: ['m1'],
    });
    expect(importedIds()).toEqual(['t1', 'v1', 'a1', 's1', 'f1']);
    expect(result.imported).toBe(5);
    expect(mergePlatformConnectionMeta).not.toHaveBeenCalled();
  });
});

describe('an own bot does not need the shared bot settings', () => {
  it('lists and imports with the connection token while the shared Discord variables are unset', async () => {
    for (const name of ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN']) delete process.env[name];
    const seen: string[] = [];
    vi.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      seen.push((init?.headers as Record<string, string>)['Authorization'] ?? '');
      return new Response(JSON.stringify(SERVER), { status: 200 });
    });
    await listDiscordChannels(db, { ...ours, botToken: 'OWN', leftOut: [] });
    await syncDiscordChannels(db, 'conn-1', 'org-1', { guildId: 'g1', botToken: 'OWN', audience });
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(['Bot OWN']));
  });
});

describe('the install link', () => {
  beforeEach(() => {
    process.env['DISCORD_CLIENT_ID'] = 'cid';
    process.env['APP_URL'] = 'http://localhost:3001';
  });
  afterEach(() => {
    delete process.env['DISCORD_CLIENT_ID'];
    delete process.env['APP_URL'];
  });

  it('asks for the permissions to create posts and write in them', () => {
    const perms = BigInt(new URL(buildDiscordInstallUrl('s')).searchParams.get('permissions') ?? '0');
    expect(perms & (1n << 35n)).toBe(1n << 35n);
    expect(perms & (1n << 38n)).toBe(1n << 38n);
    expect(perms & 2048n).toBe(2048n);
  });
});
