/** The worker sends a live announcement to the channels that have a delivery row, and no others (ADR 0027). */
import { describe, it, expect } from 'vitest';
import { channelsToSendTo } from '../lib/announcement-recipients.js';

const ch = (id: string) => ({ id });

describe('channelsToSendTo', () => {
  const candidates = [ch('a'), ch('b'), ch('c')];

  it('live: only channels with a stored delivery row', () => {
    expect(channelsToSendTo(candidates, 'live', ['a', 'c']).map((c) => c.id)).toEqual(['a', 'c']);
  });

  it('live: a channel added after approval receives nothing', () => {
    expect(channelsToSendTo(candidates, 'live', ['a']).map((c) => c.id)).toEqual(['a']);
  });

  it('live: no rows means nothing is sent', () => {
    expect(channelsToSendTo(candidates, 'live', [])).toEqual([]);
  });

  it('test: unchanged, every candidate', () => {
    expect(channelsToSendTo(candidates, 'test', []).map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });
});
