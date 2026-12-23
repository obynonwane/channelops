import { describe, it, expect, vi } from 'vitest';

vi.mock('drizzle-orm', () => ({ and: vi.fn(() => ({})), eq: vi.fn(() => ({})), isNull: vi.fn(() => ({})) }));
vi.mock('../db/index.js', () => ({ announcementAcks: {}, createDb: vi.fn() }));

import { ackTokenFor } from '../lib/ack-token.js';

const dbWith = (row: { ackToken: string | null } | undefined) => {
  const findFirst = vi.fn().mockResolvedValue(row);
  return { db: { query: { announcementAcks: { findFirst } } } as never, findFirst };
};

describe('ackTokenFor', () => {
  it("returns the partner's token when confirmation was asked for", async () => {
    const { db } = dbWith({ ackToken: 'tok123' });
    expect(await ackTokenFor(db, { requestAck: true }, 'ann-1', 'p-1')).toBe('tok123');
  });

  it('returns null, without a lookup, when confirmation was not asked for', async () => {
    const { db, findFirst } = dbWith({ ackToken: 'tok123' });
    expect(await ackTokenFor(db, { requestAck: false }, 'ann-1', 'p-1')).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('returns null for a channel with no partner', async () => {
    const { db, findFirst } = dbWith({ ackToken: 'tok123' });
    expect(await ackTokenFor(db, { requestAck: true }, 'ann-1', null)).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('returns null when the partner has no confirmation row', async () => {
    const { db } = dbWith(undefined);
    expect(await ackTokenFor(db, { requestAck: true }, 'ann-1', 'p-1')).toBeNull();
  });
});

describe('ackTokenFor, channel with no partner', () => {
  it('reads the channel own confirmation when there is a channel and no partner', async () => {
    const findFirst = vi.fn().mockResolvedValue({ ackToken: 'chan-token' });
    const db = { query: { announcementAcks: { findFirst } } } as unknown as Parameters<typeof ackTokenFor>[0];
    expect(await ackTokenFor(db, { requestAck: true }, 'a1', null, 'c1')).toBe('chan-token');
    expect(findFirst).toHaveBeenCalledOnce();
  });

  it('is null when there is neither a partner nor a channel', async () => {
    const findFirst = vi.fn();
    const db = { query: { announcementAcks: { findFirst } } } as unknown as Parameters<typeof ackTokenFor>[0];
    expect(await ackTokenFor(db, { requestAck: true }, 'a1', null)).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });
});
