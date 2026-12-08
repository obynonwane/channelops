import { describe, it, expect, vi } from 'vitest';
import { ackStateFor } from '../lib/ack-token.js';

const dbWith = (findFirst: ReturnType<typeof vi.fn>) =>
  ({ query: { announcementAcks: { findFirst } } }) as unknown as Parameters<typeof ackStateFor>[0];

describe('ackStateFor', () => {
  it('returns the token and whether the partner confirmed', async () => {
    const db = dbWith(vi.fn().mockResolvedValue({ ackToken: 'tok', status: 'acknowledged' }));
    expect(await ackStateFor(db, { requestAck: true }, 'a1', 'p1')).toEqual({ token: 'tok', acknowledged: true });
  });

  it('is null without a lookup when confirmation was not asked for or there is no partner', async () => {
    const findFirst = vi.fn();
    expect(await ackStateFor(dbWith(findFirst), { requestAck: false }, 'a1', 'p1')).toBeNull();
    expect(await ackStateFor(dbWith(findFirst), { requestAck: true }, 'a1', null)).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('is null when the partner has no token', async () => {
    const db = dbWith(vi.fn().mockResolvedValue(undefined));
    expect(await ackStateFor(db, { requestAck: true }, 'a1', 'p1')).toBeNull();
  });

  it('throws on a read error so a correction never removes the button on a guess', async () => {
    const db = dbWith(vi.fn().mockRejectedValue(new Error('db down')));
    await expect(ackStateFor(db, { requestAck: true }, 'a1', 'p1')).rejects.toThrow('db down');
  });
});
