import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Db } from '../db/index.js';

const findActive = vi.fn();
const findChannels = vi.fn();
const connAudiences = vi.fn();
const channelAudiences = vi.fn();
const check = vi.fn();

vi.mock('../repositories/connections.js', () => ({
  findActiveConnectionsByIds: (...a: unknown[]) => findActive(...a),
  findChannelsByIds: (...a: unknown[]) => findChannels(...a),
}));
vi.mock('../repositories/connection-audiences.js', () => ({
  audiencesOfConnection: (...a: unknown[]) => connAudiences(...a),
}));
vi.mock('../repositories/audiences.js', () => ({
  audiencesOfChannels: (...a: unknown[]) => channelAudiences(...a),
}));
const links = vi.fn();
vi.mock('../repositories/channel-connections.js', () => ({ linksOfPairs: (...a: unknown[]) => links(...a) }));
vi.mock('../services/bot-presence.js', () => ({ checkPresence: (...a: unknown[]) => check(...a) }));

const { assertViaReady, checkViaChoice, connectionOf, viaRefusalFor } = await import('../services/via-connections.js');

const db = {} as Db;
const A = { id: 'c1', name: 'Alpha', platform: 'telegram', platformConnectionId: 'home' };
const B = { id: 'c2', name: 'Beta', platform: 'telegram', platformConnectionId: 'home' };

beforeEach(() => {
  vi.clearAllMocks();
  findChannels.mockResolvedValue([A, B]);
  links.mockResolvedValue([]);
  connAudiences.mockResolvedValue([]);
  channelAudiences.mockResolvedValue(new Map());
  check.mockImplementation(async (_d, _o, pairs: Array<{ channelId: string; connectionId: string }>) =>
    pairs.map((p) => ({ ...p, presence: 'present' })),
  );
});

describe('connectionOf', () => {
  it('uses the chosen bot of the platform, else the channel home connection', () => {
    expect(connectionOf(A, { telegram: 'other' })).toBe('other');
    expect(connectionOf(A, {})).toBe('home');
    expect(connectionOf(A, { slack: 'x' })).toBe('home');
  });
});

describe('checkViaChoice', () => {
  it('accepts nothing chosen', async () => {
    expect(await checkViaChoice(db, 'o', {})).toBeNull();
    expect(findActive).not.toHaveBeenCalled();
  });

  it('accepts an active bot of that platform', async () => {
    findActive.mockResolvedValue([{ id: 'b1', platform: 'telegram', name: 'Bot' }]);
    expect(await checkViaChoice(db, 'o', { telegram: 'b1' })).toBeNull();
  });

  it('refuses a bot that is not found, inactive, or of another platform', async () => {
    findActive.mockResolvedValue([]);
    expect(await checkViaChoice(db, 'o', { telegram: 'b1' })).toBe('That Telegram bot or app is not available.');
    findActive.mockResolvedValue([{ id: 'b1', platform: 'slack', name: 'App' }]);
    expect(await checkViaChoice(db, 'o', { telegram: 'b1' })).toBe('That Telegram bot or app is not available.');
  });
});

describe('viaRefusalFor', () => {
  it('lets a send through when the bot is in every group', async () => {
    expect(await viaRefusalFor(db, 'o', ['c1', 'c2'], { telegram: 'second' })).toBeNull();
    expect(check).toHaveBeenCalledWith(
      db,
      'o',
      [
        { channelId: 'c1', connectionId: 'second' },
        { channelId: 'c2', connectionId: 'second' },
      ],
      { fresh: true },
    );
  });

  it('names the groups the bot is not in', async () => {
    check.mockResolvedValue([
      { channelId: 'c1', connectionId: 'second', presence: 'absent' },
      { channelId: 'c2', connectionId: 'second', presence: 'present' },
    ]);
    expect(await viaRefusalFor(db, 'o', ['c1', 'c2'], { telegram: 'second' })).toBe(
      'The bot is not in these groups: Alpha. Add it there, then try again.',
    );
  });

  it('does not refuse when a check could not be made', async () => {
    check.mockResolvedValue([{ channelId: 'c1', connectionId: 'home', presence: 'unknown' }]);
    expect(await viaRefusalFor(db, 'o', ['c1'], {})).toBeNull();
  });

  it('refuses a channel its chosen bot is limited away from, without asking the platform', async () => {
    connAudiences.mockImplementation(async (_d, _o, id: string) =>
      id === 'limited' ? [{ id: 'aud1', name: 'x' }] : [],
    );
    channelAudiences.mockResolvedValue(new Map([['c2', [{ id: 'aud1', name: 'x' }]]]));
    const refusal = await viaRefusalFor(db, 'o', ['c1', 'c2'], { telegram: 'limited' });
    expect(refusal).toBe('No bot or app can send here: Alpha.');
    expect(check).not.toHaveBeenCalled();
  });

  it('checks the chosen bot, not the home one', async () => {
    findChannels.mockResolvedValue([A]);
    await viaRefusalFor(db, 'o', ['c1'], { telegram: 'second' });
    expect(check.mock.calls[0]?.[2]).toEqual([{ channelId: 'c1', connectionId: 'second' }]);
  });

  it('does not ask Telegram when no bot was chosen', async () => {
    expect(await viaRefusalFor(db, 'o', ['c1', 'c2'], {})).toBeNull();
    expect(check).not.toHaveBeenCalled();
  });

  it('refuses a chosen app of another platform that was never linked to the channel', async () => {
    findChannels.mockResolvedValue([{ ...A, platform: 'slack', name: 'General' }]);
    expect(await viaRefusalFor(db, 'o', ['c1'], { slack: 'app2' })).toBe('No bot or app can send here: General.');
    links.mockResolvedValue([{ channelId: 'c1', connectionId: 'app2', presence: 'present' }]);
    expect(await viaRefusalFor(db, 'o', ['c1'], { slack: 'app2' })).toBeNull();
  });

  it('has nothing to refuse without channels', async () => {
    findChannels.mockResolvedValue([]);
    expect(await viaRefusalFor(db, 'o', [], {})).toBeNull();
    expect(check).not.toHaveBeenCalled();
  });
});

describe('assertViaReady', () => {
  it('throws the plain refusal as a recipient error', async () => {
    check.mockResolvedValue([{ channelId: 'c2', connectionId: 'home', presence: 'absent' }]);
    await expect(assertViaReady(db, 'o', ['c1', 'c2'], { telegram: 'second' })).rejects.toThrow(
      'The bot is not in these groups: Beta. Add it there, then try again.',
    );
  });
});
