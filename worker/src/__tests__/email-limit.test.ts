import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('../lib/email-limit.js');

const h = vi.hoisted(() => ({
  settings: {} as Record<string, string>,
  reads: 0,
  paused: false,
  earlierDays: 0,
  claimRows: [{ sent: 1 }] as { sent: number }[],
  claimed: vi.fn(),
  released: vi.fn(),
  held: vi.fn(),
}));

// dailyLimit reads the organisation's number first, then start, growth and the most.
const READ_ORDER = ['org', 'start', 'growth', 'max'];

const fakeDb = {
  query: {
    orgs: { findFirst: async () => ({ emailPausedAt: h.paused ? new Date() : null }) },
    systemSettings: {
      findFirst: async () => {
        const value = h.settings[READ_ORDER[h.reads++ % 4]!];
        return value === undefined ? undefined : { value };
      },
    },
  },
  select: () => ({ from: () => ({ where: async () => [{ n: h.earlierDays }] }) }),
  insert: () => ({
    values: (v: unknown) => ({
      onConflictDoUpdate: (c: unknown) => ({
        returning: async () => {
          h.claimed(v, c);
          return h.claimRows;
        },
      }),
    }),
  }),
  update: () => ({
    set: (v: unknown) => ({
      where: async () => {
        h.released(v);
        h.held(v);
      },
    }),
  }),
};

const { EmailLimitReached, EmailPaused, dailyLimit, holdForEmailLimit, withEmailLimit } =
  await import('../lib/email-limit.js');
type Db = Parameters<typeof dailyLimit>[0];
const db = fakeDb as unknown as Db;

beforeEach(() => {
  h.settings = {};
  h.reads = 0;
  h.paused = false;
  h.earlierDays = 0;
  h.claimRows = [{ sent: 1 }];
  vi.clearAllMocks();
});

describe('the daily limit of a sending domain', () => {
  it('starts at the staff number and grows by the factor for each earlier day it sent', async () => {
    h.settings = {
      start: '100',
      growth: '2',
      max: '100000',
    };
    expect(await dailyLimit(db, 'org-1', 'mail.acme.example')).toBe(100);
    h.earlierDays = 3;
    expect(await dailyLimit(db, 'org-1', 'mail.acme.example')).toBe(800);
  });

  it('never passes the staff maximum', async () => {
    h.settings = { start: '100', growth: '2', max: '500' };
    h.earlierDays = 10;
    expect(await dailyLimit(db, 'org-1', 'mail.acme.example')).toBe(500);
  });

  it('uses the built-in numbers when no setting is stored', async () => {
    expect(await dailyLimit(db, 'org-1', 'mail.acme.example')).toBe(200);
  });

  it('uses the number staff set for the organisation, whatever the ramp says', async () => {
    h.settings = { org: '50', start: '200', growth: '2', max: '100000' };
    h.earlierDays = 5;
    expect(await dailyLimit(db, 'org-1', 'mail.acme.example')).toBe(50);
    delete h.settings['org'];
    h.reads = 0;
    expect(await dailyLimit(db, 'org-2', 'mail.acme.example')).toBe(6400);
  });
});

describe('a send under the limit', () => {
  it('runs, and counts against the day of the sending domain', async () => {
    const send = vi.fn(async () => 'sent');
    expect(await withEmailLimit(db, { orgId: 'org-1', fromEmail: 'Hi@Mail.Acme.Example', env: 'live' }, send)).toBe(
      'sent',
    );
    expect(h.claimed.mock.calls[0]![0]).toMatchObject({ orgId: 'org-1', domain: 'mail.acme.example', sent: 1 });
  });

  it('is not limited when it goes to a test channel', async () => {
    const send = vi.fn(async () => 'sent');
    await withEmailLimit(db, { orgId: 'org-1', fromEmail: 'hi@acme.example', env: 'test' }, send);
    expect(h.claimed).not.toHaveBeenCalled();
  });

  it('gives its place back when the provider fails', async () => {
    const send = vi.fn(async () => {
      throw new Error('provider down');
    });
    await expect(
      withEmailLimit(db, { orgId: 'org-1', fromEmail: 'hi@acme.example', env: 'live' }, send),
    ).rejects.toThrow('provider down');
    expect(h.released).toHaveBeenCalledTimes(1);
  });
});

describe('a send over the limit', () => {
  it('does not run and tells the caller to hold it', async () => {
    h.claimRows = [];
    const send = vi.fn(async () => 'sent');
    await expect(
      withEmailLimit(db, { orgId: 'org-1', fromEmail: 'hi@acme.example', env: 'live' }, send),
    ).rejects.toBeInstanceOf(EmailLimitReached);
    expect(send).not.toHaveBeenCalled();
  });

  it('is held with a note that says it goes out tomorrow', async () => {
    await holdForEmailLimit(db, { announcementId: 'a-1', channelId: 'c-1' });
    expect(h.held).toHaveBeenCalledWith({
      status: 'held',
      error: expect.stringContaining('tomorrow'),
    });
  });
});

describe('a send for an organisation whose email is paused', () => {
  it('does not run, does not use a place under the limit, and says why', async () => {
    h.paused = true;
    const send = vi.fn(async () => 'sent');
    await expect(
      withEmailLimit(db, { orgId: 'org-1', fromEmail: 'hi@acme.example', env: 'live' }, send),
    ).rejects.toBeInstanceOf(EmailPaused);
    expect(send).not.toHaveBeenCalled();
    expect(h.claimed).not.toHaveBeenCalled();
  });

  it('is not stopped when it goes to a test channel', async () => {
    h.paused = true;
    expect(
      await withEmailLimit(db, { orgId: 'org-1', fromEmail: 'hi@acme.example', env: 'test' }, async () => 'ok'),
    ).toBe('ok');
  });
});
