import { describe, expect, it } from 'vitest';
import { skipsLiveSend } from '../lib/send-guard.js';

const now = new Date('2026-12-23T12:00:00Z');
const at = (ms: number) => new Date(now.getTime() + ms);

describe('skipsLiveSend', () => {
  it.each(['draft', 'pending_approval', 'cancelled'])('skips %s', (status) => {
    expect(skipsLiveSend({ status, sendAt: null }, now)).toBe(true);
  });
  it.each(['scheduled', 'sending', 'sent', 'failed'])('lets %s go on', (status) => {
    expect(skipsLiveSend({ status, sendAt: null }, now)).toBe(false);
  });
  it('skips a scheduled one that is more than a minute early', () => {
    expect(skipsLiveSend({ status: 'scheduled', sendAt: at(61_000) }, now)).toBe(true);
  });
  it('lets a scheduled one go within the minute and after its time', () => {
    expect(skipsLiveSend({ status: 'scheduled', sendAt: at(59_000) }, now)).toBe(false);
    expect(skipsLiveSend({ status: 'scheduled', sendAt: at(-5_000) }, now)).toBe(false);
  });
  it('only looks at the time for a scheduled announcement', () => {
    expect(skipsLiveSend({ status: 'sending', sendAt: at(3_600_000) }, now)).toBe(false);
  });
});
