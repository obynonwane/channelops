/**
 * Stateless CSRF state tokens for OAuth flows.
 * Format (base64url): userId:timestamp:hmac_hex
 * Valid for 10 minutes.
 */

import { createHmac } from 'node:crypto';

const EXPIRY_MS = 10 * 60 * 1000; // 10 minutes

function hmac(payload: string): string {
  const secret = process.env['BETTER_AUTH_SECRET'] ?? '';
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function generateOAuthState(userId: string): string {
  const timestamp = Date.now().toString();
  const payload = `${userId}:${timestamp}`;
  const sig = hmac(payload);
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

export function verifyOAuthState(
  state: string,
  expectedUserId: string
): boolean {
  try {
    const decoded = Buffer.from(state, 'base64url').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 3) return false;
    const [userId, timestamp, sig] = parts as [string, string, string];
    if (userId !== expectedUserId) return false;
    if (Date.now() - parseInt(timestamp, 10) > EXPIRY_MS) return false;
    const payload = `${userId}:${timestamp}`;
    return sig === hmac(payload);
  } catch {
    return false;
  }
}
