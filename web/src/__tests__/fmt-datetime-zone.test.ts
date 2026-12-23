import { describe, it, expect } from 'vitest';
import { fmtDatetimeZone } from '../lib/fmt';

describe('fmtDatetimeZone', () => {
  it('shows the time with the name of the viewer zone', () => {
    expect(fmtDatetimeZone('2026-12-21T14:57:00Z')).toMatch(/(GMT|UTC|[A-Z]{2,5})/);
    expect(fmtDatetimeZone('2026-12-21T14:57:00Z')).toMatch(/Dec 21/);
  });

  it('is a dash when there is no time', () => {
    expect(fmtDatetimeZone(null)).toBe('—');
    expect(fmtDatetimeZone(undefined)).toBe('—');
  });
});
