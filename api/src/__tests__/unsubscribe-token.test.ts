import { describe, expect, it } from 'vitest';
import {
  readUnsubscribeToken,
  signUnsubscribeToken,
  UNSIGNED_TOKENS_VALID_UNTIL,
} from '../services/unsubscribe-token.js';

const ORG = '7b9c1d0e-1111-4222-8333-444455556666';
const unsigned = Buffer.from(`a@example.com:${ORG}`).toString('base64url');

describe('unsubscribe tokens', () => {
  it('round-trips the address and the organisation', () => {
    expect(readUnsubscribeToken(signUnsubscribeToken('a@example.com', ORG))).toEqual({
      email: 'a@example.com',
      orgId: ORG,
    });
  });

  it('refuses a signed token read under another secret', () => {
    const token = signUnsubscribeToken('a@example.com', ORG);
    const before = process.env['BETTER_AUTH_SECRET'];
    process.env['BETTER_AUTH_SECRET'] = `${before}-changed`;
    try {
      expect(readUnsubscribeToken(token)).toBeNull();
    } finally {
      process.env['BETTER_AUTH_SECRET'] = before;
    }
  });

  it('reads an unsigned token before the cut-off day and not on it', () => {
    expect(readUnsubscribeToken(unsigned, new Date(UNSIGNED_TOKENS_VALID_UNTIL.getTime() - 1))).toEqual({
      email: 'a@example.com',
      orgId: ORG,
    });
    expect(readUnsubscribeToken(unsigned, UNSIGNED_TOKENS_VALID_UNTIL)).toBeNull();
  });
});
