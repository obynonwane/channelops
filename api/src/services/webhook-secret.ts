import { randomBytes, timingSafeEqual } from 'node:crypto';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';

export function newWebhookSecret(): { secret: string; stored: string } {
  const secret = randomBytes(32).toString('hex');
  return { secret, stored: encryptSecret(secret) };
}

/** True only when the connection has a secret and the presented one matches it. A connection without a secret never matches. */
export function webhookSecretMatches(meta: unknown, presented: string): boolean {
  const stored = meta && typeof meta === 'object' ? (meta as Record<string, unknown>)['webhookSecret'] : undefined;
  if (typeof stored !== 'string' || !presented) return false;
  let expected: Buffer;
  try {
    expected = Buffer.from(decryptSecret(stored), 'utf8');
  } catch {
    return false;
  }
  const given = Buffer.from(presented, 'utf8');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
