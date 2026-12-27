import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/index.js', () => ({ emailThreads: {} }));
vi.mock('drizzle-orm', () => ({ and: (...a: unknown[]) => a, eq: (...a: unknown[]) => a }));

const { replyAddressFor, newReplyToken, replyDomain } = await import('../lib/reply-address.js');

const input = {
  orgId: 'org-1',
  spaceId: 'space-1',
  announcementId: 'ann-1',
  channelId: 'ch-1',
  recipient: 'Ada@Example.com',
  monitor: true,
};

function fakeDb(existing?: { token: string; replyDomain: string }) {
  const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn().mockReturnValue({ onConflictDoNothing });
  const findFirst = vi.fn().mockResolvedValue(existing);
  const db = { query: { emailThreads: { findFirst } }, insert: vi.fn().mockReturnValue({ values }) };
  return { db: db as never, values, insert: db.insert, findFirst, onConflictDoNothing };
}

beforeEach(() => vi.stubEnv('INBOUND_EMAIL_DOMAIN', 'Inbound.Acme.test'));
afterEach(() => vi.unstubAllEnvs());

describe('the address a partner replies to', () => {
  it('has a random 128-bit token that differs each time', () => {
    const a = newReplyToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newReplyToken()).not.toBe(a);
  });

  it('is off while no reply domain is set', async () => {
    vi.stubEnv('INBOUND_EMAIL_DOMAIN', '');
    const { db, insert } = fakeDb();
    expect(replyDomain()).toBeNull();
    expect(await replyAddressFor(db, input)).toBeNull();
    expect(insert).not.toHaveBeenCalled();
  });

  it('stores a thread for the org, Space, recipient and channel, and returns the address', async () => {
    const { db, values, findFirst } = fakeDb();
    findFirst.mockResolvedValueOnce(undefined).mockImplementationOnce(async () => ({
      token: (values.mock.calls[0]![0] as { token: string }).token,
      replyDomain: 'inbound.acme.test',
    }));
    const address = await replyAddressFor(db, input);
    expect(address).toMatch(/^r\+[A-Za-z0-9_-]{22}@inbound\.acme\.test$/);
    const token = address!.slice(2, 24);
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: 'org-1',
        spaceId: 'space-1',
        token,
        recipientAddress: 'ada@example.com',
        replyDomain: 'inbound.acme.test',
        announcementId: 'ann-1',
        channelId: 'ch-1',
      }),
    );
  });

  it('is off for a channel that is not set to see partner replies', async () => {
    const { db, insert } = fakeDb();
    expect(await replyAddressFor(db, { ...input, monitor: false })).toBeNull();
    expect(insert).not.toHaveBeenCalled();
  });

  it('uses the address of the send that won when two sends race', async () => {
    const { db, findFirst } = fakeDb();
    findFirst
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ token: 'wwwwwwwwwwwwwwwwwwwwww', replyDomain: 'inbound.acme.test' });
    expect(await replyAddressFor(db, input)).toBe('r+wwwwwwwwwwwwwwwwwwwwww@inbound.acme.test');
  });

  it('gives a retried send the same address and stores nothing new', async () => {
    const { db, insert } = fakeDb({ token: 'abcdefghijklmnopqrstuv', replyDomain: 'inbound.acme.test' });
    expect(await replyAddressFor(db, input)).toBe('r+abcdefghijklmnopqrstuv@inbound.acme.test');
    expect(insert).not.toHaveBeenCalled();
  });

  it('lets the email go without a reply address when the thread cannot be stored', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db, values } = fakeDb();
    values.mockRejectedValueOnce(new Error('database down'));
    expect(await replyAddressFor(db, input)).toBeNull();
  });
});
