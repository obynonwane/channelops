import { describe, it, expect, vi } from 'vitest';

vi.mock('../db/index.js', async (importOriginal) => ({ ...(await importOriginal<object>()) }));

import { channelOwnsAck } from '../services/ack-channel.js';
import { confirmationRows } from '../services/announcement.js';

describe('which channel a confirmation belongs to', () => {
  it("a partner's confirmation belongs to any channel of that partner", () => {
    const ack = { partnerId: 'p1', channelId: 'c1' };
    expect(channelOwnsAck(ack, { id: 'c1', partnerId: 'p1' })).toBe(true);
    expect(channelOwnsAck(ack, { id: 'c2', partnerId: 'p1' })).toBe(true);
    expect(channelOwnsAck(ack, { id: 'c3', partnerId: 'p2' })).toBe(false);
    expect(channelOwnsAck(ack, { id: 'c3', partnerId: null })).toBe(false);
  });

  it('a confirmation with no partner belongs to its own channel only', () => {
    const ack = { partnerId: null, channelId: 'c1' };
    expect(channelOwnsAck(ack, { id: 'c1', partnerId: null })).toBe(true);
    expect(channelOwnsAck(ack, { id: 'c2', partnerId: null })).toBe(false);
    expect(channelOwnsAck(ack, { id: 'c2', partnerId: 'p1' })).toBe(false);
  });

  it('a confirmation whose channel was deleted belongs to nobody', () => {
    expect(channelOwnsAck({ partnerId: null, channelId: null }, { id: 'c1', partnerId: null })).toBe(false);
  });
});

describe('confirmation rows for an announcement', () => {
  it('makes one row per channel, naming the channel only when it has no partner', () => {
    const rows = confirmationRows('a1', [
      { id: 'c1', name: 'Acme ops', partnerId: 'p1' },
      { id: 'c2', name: 'Open house', partnerId: null },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ announcementId: 'a1', partnerId: 'p1', channelId: 'c1', channelLabel: null });
    expect(rows[1]).toMatchObject({ partnerId: null, channelId: 'c2', channelLabel: 'Open house' });
    expect(rows[0]!.ackToken).toMatch(/^[0-9a-f]{32}$/);
    expect(rows[0]!.ackToken).not.toBe(rows[1]!.ackToken);
  });
});
