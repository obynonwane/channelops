import { describe, it, expect } from 'vitest';

// DEMONSTRATION ONLY. Never merge this file.
// A deliberately failing test, to show that the `ci` check turns red when a test fails.
describe('ci demonstration', () => {
  it('fails on purpose', () => {
    expect(1 + 1).toBe(3);
  });
});
