import { describe, it, expect } from 'vitest';
import { botCanPost, parseOverwrites, parseRolePermissions, type BotAccess } from '../services/discord-access.js';

const VIEW = 1n << 10n;
const SEND = 1n << 11n;
const THREADS = 1n << 35n;
const ADMIN = 1n << 3n;

const access = (extra: Partial<BotAccess> = {}, botRole = VIEW | SEND | THREADS): BotAccess => ({
  guildId: 'g',
  botId: 'bot',
  botRoleIds: new Set(['r']),
  rolePermissions: new Map([
    ['g', 0n],
    ['r', botRole],
  ]),
  ...extra,
});
const ow = (id: string, allow = 0n, deny = 0n) => ({ id, allow, deny });

describe('botCanPost', () => {
  it('can post in a channel with no overwrites when the bot role has the permissions', () => {
    expect(botCanPost(access(), [], 'text')).toBe(true);
  });

  it('cannot see a private channel that denies View Channel to everyone', () => {
    expect(botCanPost(access(), [ow('g', 0n, VIEW)], 'text')).toBe(false);
  });

  it('can post once the bot role is allowed into the private channel', () => {
    expect(botCanPost(access(), [ow('g', 0n, VIEW), ow('r', VIEW)], 'text')).toBe(true);
  });

  it('can post once the bot itself is allowed into the private channel', () => {
    expect(botCanPost(access(), [ow('g', 0n, VIEW), ow('bot', VIEW)], 'voice')).toBe(true);
  });

  it('cannot post where Send Messages is denied to the bot role', () => {
    expect(botCanPost(access(), [ow('r', 0n, SEND)], 'announcement')).toBe(false);
  });

  it('needs Create Public Threads in a forum or media channel but not in a text channel', () => {
    const noThreads = access({}, VIEW | SEND);
    expect(botCanPost(noThreads, [], 'text')).toBe(true);
    expect(botCanPost(noThreads, [], 'forum')).toBe(false);
    expect(botCanPost(noThreads, [], 'media')).toBe(false);
  });

  it('Administrator can post everywhere', () => {
    expect(botCanPost(access({}, ADMIN), [ow('g', 0n, VIEW | SEND)], 'forum')).toBe(true);
  });
});

describe('which overwrite wins', () => {
  it('a role allow beats the everyone deny, and the bot own overwrite beats a role deny', () => {
    expect(botCanPost(access(), [ow('g', 0n, VIEW), ow('r', VIEW)], 'text')).toBe(true);
    expect(botCanPost(access(), [ow('r', 0n, VIEW), ow('bot', VIEW)], 'text')).toBe(true);
    expect(botCanPost(access(), [ow('r', VIEW), ow('bot', 0n, VIEW)], 'text')).toBe(false);
  });

  it('ignores an overwrite for a role the bot does not hold', () => {
    expect(botCanPost(access(), [ow('other', 0n, VIEW | SEND)], 'text')).toBe(true);
  });
});

describe('parsing Discord data', () => {
  it('reads overwrites and ignores a missing list', () => {
    expect(parseOverwrites(undefined)).toEqual([]);
    expect(parseOverwrites([{ allow: '1' }])).toEqual([]);
    expect(parseOverwrites([{ id: '1', allow: '1024', deny: '0' }])).toEqual([{ id: '1', allow: 1024n, deny: 0n }]);
  });

  it('refuses a roles answer that is not a list of roles', () => {
    expect(parseRolePermissions({ message: 'x' })).toBeNull();
    expect(parseRolePermissions([{ name: 'no id' }])).toBeNull();
    expect(parseRolePermissions([{ id: 'r', permissions: '3072' }])?.get('r')).toBe(3072n);
  });
});
