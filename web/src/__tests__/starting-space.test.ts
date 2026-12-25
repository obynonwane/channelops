import { describe, it, expect } from 'vitest';
import { startingSpace } from '../lib/recent-spaces';

const spaces = [{ id: 'a' }, { id: 'b' }];

describe('startingSpace', () => {
  it('starts in the Space the person is working in', () => {
    expect(startingSpace(spaces, 'b')).toBe('b');
  });

  it('falls back to the first Space when the active one is unknown or missing', () => {
    expect(startingSpace(spaces, 'gone')).toBe('a');
    expect(startingSpace(spaces, undefined)).toBe('a');
  });

  it('is empty when there are no Spaces', () => {
    expect(startingSpace([], 'a')).toBe('');
  });
});
