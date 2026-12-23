import { describe, it, expect } from 'vitest';
import { normaliseTags } from '../services/partner-tags.js';

describe('normaliseTags', () => {
  it('trims, drops blanks and keeps a repeated tag once whatever its capitals', () => {
    expect(normaliseTags(' west ; West,, east ;')).toEqual(['west', 'east']);
  });

  it('drops a tag over 40 characters and keeps at most 20', () => {
    expect(normaliseTags(`${'x'.repeat(41)};ok`)).toEqual(['ok']);
    expect(normaliseTags(Array.from({ length: 25 }, (_, i) => `t${i}`).join(';'))).toHaveLength(20);
  });
});
