import { describe, it, expect, vi, beforeEach } from 'vitest';

const marked: string[] = [];
vi.mock('../db/index.js', () => ({
  announcementAcks: { ackToken: 'ackToken', id: 'id', status: 'status' },
  announcementConfirmations: { id: 'cid' },
}));
vi.mock('drizzle-orm', () => ({ and: (...a: unknown[]) => a, eq: (_c: unknown, v: unknown) => v }));
vi.mock('../services/ack-mark.js', () => ({
  markAcknowledged: async (_db: unknown, ackId: string) => void marked.push(ackId),
}));

import {
  displayNameOf,
  recordConfirmation,
  REPLY_ALREADY,
  REPLY_CLOSED,
  REPLY_THANKS,
} from '../services/discord-confirm.js';

type Ack = { id: string; announcementId: string; channelId: string; status: string } | undefined;
let ack: Ack;
let people: Set<string>;
let updated: boolean;
let failInsert = false;
let alreadyMarked = false;

const db = {
  query: { announcementAcks: { findFirst: async () => ack } },
  transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
    const snapshot = new Set(people);
    const before = updated;
    const tx = {
      insert: () => ({
        values: (v: { discordUserId: string }) => ({
          onConflictDoNothing: () => ({
            returning: async () => {
              if (failInsert) throw new Error('boom');
              if (people.has(v.discordUserId)) return [];
              people.add(v.discordUserId);
              return [{ id: 'row' }];
            },
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => {
              if (alreadyMarked) return [];
              updated = true;
              return [{ id: 'ack1' }];
            },
          }),
        }),
      }),
    };
    try {
      return await fn(tx);
    } catch (e) {
      people = snapshot;
      updated = before;
      throw e;
    }
  },
} as never;

beforeEach(() => {
  marked.length = 0;
  ack = { id: 'ack1', announcementId: 'ann1', channelId: 'ch1', status: 'pending' };
  people = new Set();
  updated = false;
  failInsert = false;
  alreadyMarked = false;
});

const press = (userId = 'u1') => recordConfirmation(db, { token: 't', userId, name: 'Ada' });

describe('recordConfirmation', () => {
  it('stores the first person and confirms the pending channel', async () => {
    expect(await press()).toBe(REPLY_THANKS);
    expect([...people]).toEqual(['u1']);
    expect(updated).toBe(true);
    expect(marked).toEqual(['ack1']);
  });

  it('says so and stores nothing for a second press by the same person', async () => {
    await press();
    marked.length = 0;
    expect(await press()).toBe(REPLY_ALREADY);
    expect(people.size).toBe(1);
    expect(marked).toEqual([]);
  });

  it('stores a second person on an already confirmed channel without confirming it again', async () => {
    ack = { id: 'ack1', announcementId: 'ann1', channelId: 'ch1', status: 'acknowledged' };
    expect(await press('u2')).toBe(REPLY_THANKS);
    expect([...people]).toEqual(['u2']);
    expect(updated).toBe(false);
    expect(marked).toEqual([]);
  });

  it('stores the person but does not confirm again when the reaction confirmed it first', async () => {
    alreadyMarked = true;
    expect(await press()).toBe(REPLY_THANKS);
    expect([...people]).toEqual(['u1']);
    expect(marked).toEqual([]);
  });

  it('shows that the confirmation is closed for an unknown token and stores nothing', async () => {
    ack = undefined;
    expect(await press()).toBe(REPLY_CLOSED);
    expect(people.size).toBe(0);
  });

  it('leaves no half-recorded state when the write fails', async () => {
    failInsert = true;
    await expect(press()).rejects.toThrow('boom');
    expect(people.size).toBe(0);
    expect(updated).toBe(false);
    expect(marked).toEqual([]);
  });
});

describe('displayNameOf', () => {
  it('prefers the server nickname, then the display name, then the username', () => {
    expect(displayNameOf({ nick: 'Boss', user: { global_name: 'Ada', username: 'ada1' } })).toBe('Boss');
    expect(displayNameOf({ nick: null, user: { global_name: 'Ada', username: 'ada1' } })).toBe('Ada');
    expect(displayNameOf({ user: { username: 'ada1' } })).toBe('ada1');
  });

  it('cuts a long name to 80 characters without splitting an emoji', () => {
    const name = displayNameOf({ nick: '😀'.repeat(100) });
    expect(Array.from(name)).toHaveLength(80);
  });
});
