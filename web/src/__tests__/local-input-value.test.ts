import { describe, it, expect, beforeAll } from 'vitest';
import { toLocalInputValue } from '../lib/fmt';

describe('toLocalInputValue', () => {
  beforeAll(() => {
    process.env['TZ'] = 'America/New_York';
  });

  it('shows a known instant on the New York clock, not the UTC one', () => {
    expect(toLocalInputValue(new Date('2026-12-21T14:57:00Z'))).toBe('2026-12-21T09:57');
  });

  it('is empty for a date it cannot read', () => {
    expect(toLocalInputValue('not a date')).toBe('');
  });

  it('writes the local clock time a datetime-local input expects', () => {
    expect(toLocalInputValue(new Date(2026, 11, 21, 9, 57))).toBe('2026-12-21T09:57');
  });

  it('pads single-digit months, days, hours and minutes', () => {
    expect(toLocalInputValue(new Date(2026, 0, 5, 3, 4))).toBe('2026-01-05T03:04');
  });

  it('round-trips through new Date() to the same instant', () => {
    const when = new Date(2026, 5, 30, 23, 15);
    expect(new Date(toLocalInputValue(when)).getTime()).toBe(when.getTime());
  });

  it('accepts an ISO string and shows it in local time', () => {
    const iso = new Date(2026, 11, 21, 18, 30).toISOString();
    expect(toLocalInputValue(iso)).toBe('2026-12-21T18:30');
  });
});
