import { describe, it, expect } from 'vitest';
import { telegramEditable } from '../processors/correction.js';

describe('telegramEditable', () => {
  it('edits when the original and the correction each fit in one message', () => {
    expect(telegramEditable('short', 'also short')).toBe(true);
  });

  it('sends a new message when the original was long enough to be split', () => {
    expect(telegramEditable('x'.repeat(9000), 'short')).toBe(false);
  });

  it('sends a new message when the correction is too long for one message', () => {
    expect(telegramEditable('short', 'x'.repeat(9000))).toBe(false);
  });
});
