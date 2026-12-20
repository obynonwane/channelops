import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateOAuthState, verifyOAuthState } from '../lib/oauth-state.js';
import { readOAuthStateSpace } from '../lib/oauth-state-space.js';

const USER = '5a3f6a60-1111-4222-8333-444455556666';
const SPACE = '9b1d2c30-aaaa-4bbb-8ccc-ddddeeeeffff';

beforeEach(() => {
  vi.stubEnv('BETTER_AUTH_SECRET', 'a'.repeat(64));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('an OAuth state that carries a space', () => {
  it('verifies for the same person and hands back the space', () => {
    const state = generateOAuthState(USER, SPACE);
    expect(verifyOAuthState(state, USER)).toBe(true);
    expect(readOAuthStateSpace(state)).toBe(SPACE);
  });

  it('does not verify for another person', () => {
    expect(verifyOAuthState(generateOAuthState(USER, SPACE), 'someone-else')).toBe(false);
  });

  it('does not verify when the space is changed', () => {
    const decoded = Buffer.from(generateOAuthState(USER, SPACE), 'base64url').toString('utf8');
    const forged = Buffer.from(decoded.replace(SPACE, '00000000-aaaa-4bbb-8ccc-ddddeeeeffff')).toString('base64url');
    expect(verifyOAuthState(forged, USER)).toBe(false);
  });

  it('expires after ten minutes like any other state', () => {
    vi.useFakeTimers();
    const state = generateOAuthState(USER, SPACE);
    vi.advanceTimersByTime(11 * 60 * 1000);
    expect(verifyOAuthState(state, USER)).toBe(false);
  });
});

describe('an OAuth state made without a space', () => {
  it('still verifies and carries no space', () => {
    const state = generateOAuthState(USER);
    expect(verifyOAuthState(state, USER)).toBe(true);
    expect(readOAuthStateSpace(state)).toBeNull();
  });

  it('reads no space from text that is not a state', () => {
    expect(readOAuthStateSpace('not-a-state')).toBeNull();
  });
});
