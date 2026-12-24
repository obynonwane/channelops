import { describe, it, expect } from 'vitest';
import { connectionAllowedFor, mergeLooks } from '../services/connection-look.js';

const org = { displayName: 'Acme', logoUrl: 'https://acme.test/logo.png' };

describe('mergeLooks', () => {
  it('uses the organisation look when the bot or app has none', () => {
    expect(mergeLooks(undefined, undefined, org)).toEqual({
      displayName: 'Acme',
      description: null,
      logoUrl: 'https://acme.test/logo.png',
    });
  });

  it("prefers the bot or app's look over the organisation's, field by field", () => {
    const look = mergeLooks(undefined, { displayName: 'Acme Asia', description: 'News', logoUrl: null }, org);
    expect(look).toEqual({ displayName: 'Acme Asia', description: 'News', logoUrl: 'https://acme.test/logo.png' });
  });

  it("prefers a Space's look over everything else, and ignores blank fields", () => {
    const look = mergeLooks(
      { displayName: 'Acme Labs', description: '  ', logoUrl: 'https://labs.test/l.png' },
      { displayName: 'Acme Asia', description: 'News', logoUrl: null },
      org,
    );
    expect(look).toEqual({ displayName: 'Acme Labs', description: 'News', logoUrl: 'https://labs.test/l.png' });
  });
});

describe('connectionAllowedFor', () => {
  it('has no limit when no audience is set', () => {
    expect(connectionAllowedFor([], ['a'])).toBe(true);
    expect(connectionAllowedFor([], [])).toBe(true);
  });

  it('allows a channel that shares an audience with the limit', () => {
    expect(connectionAllowedFor(['a', 'b'], ['b', 'c'])).toBe(true);
  });

  it('refuses a channel with none of the limit audiences, and one with no audience at all', () => {
    expect(connectionAllowedFor(['a'], ['b'])).toBe(false);
    expect(connectionAllowedFor(['a'], [])).toBe(false);
  });
});
