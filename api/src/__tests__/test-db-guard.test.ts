import { describe, it, expect } from 'vitest';
import { assertThrowawayDatabase } from './test-db-guard.js';

describe('assertThrowawayDatabase', () => {
  it.each([
    'postgresql://postgres@localhost:5432/channelops_test',
    'postgresql://postgres@127.0.0.1:5432/x',
    'postgresql://postgres@[::1]:5432/x',
    'postgresql://postgres@postgres:5432/x',
  ])('allows %s', (url) => {
    expect(() => assertThrowawayDatabase(url, false)).not.toThrow();
  });

  it('refuses a hosted database', () => {
    expect(() =>
      assertThrowawayDatabase('postgresql://u:p@aws-1-eu-west-3.pooler.supabase.com:6543/postgres', false),
    ).toThrow(/hosted database/);
  });

  it('names the host but never prints the password', () => {
    try {
      assertThrowawayDatabase('postgresql://user:s3cretpw@db.example.com:5432/x', false);
      expect.unreachable();
    } catch (e) {
      expect(String(e)).toContain('db.example.com');
      expect(String(e)).not.toContain('s3cretpw');
    }
  });

  it('allows a hosted database when explicitly allowed', () => {
    expect(() => assertThrowawayDatabase('postgresql://u:p@db.example.com/x', true)).not.toThrow();
  });

  it('refuses a value that is not a URL', () => {
    expect(() => assertThrowawayDatabase('not a url', false)).toThrow(/not a valid URL/);
  });

  it('does nothing when there is no DATABASE_URL (mocked tests)', () => {
    expect(() => assertThrowawayDatabase(undefined, false)).not.toThrow();
  });
});
