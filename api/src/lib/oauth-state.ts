/**
 * Stateless CSRF state tokens for OAuth flows.
 * Format (base64url): userId:timestamp[:spaceId]:hmac_hex
 * Valid for 10 minutes. `consumeOAuthState` also makes a state single-use.
 */

import { createHash, createHmac } from 'node:crypto';
import type { Db } from '../db/index.js';
import { markOAuthStateUsed } from '../repositories/oauth-states.js';

const EXPIRY_MS = 10 * 60 * 1000; // 10 minutes

function hmac(payload: string): string {
  const secret = process.env['BETTER_AUTH_SECRET'] ?? '';
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function generateOAuthState(userId: string, spaceId?: string): string {
  const timestamp = Date.now().toString();
  const payload = spaceId ? `${userId}:${timestamp}:${spaceId}` : `${userId}:${timestamp}`;
  const sig = hmac(payload);
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

export function verifyOAuthState(state: string, expectedUserId: string): boolean {
  try {
    const decoded = Buffer.from(state, 'base64url').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 3 && parts.length !== 4) return false;
    const sig = parts[parts.length - 1] as string;
    const [userId, timestamp] = parts as [string, string];
    if (userId !== expectedUserId) return false;
    if (Date.now() - parseInt(timestamp, 10) > EXPIRY_MS) return false;
    return sig === hmac(parts.slice(0, -1).join(':'));
  } catch {
    return false;
  }
}

/** Verifies the state and spends it: the same state completes only one connection. */
export async function consumeOAuthState(db: Db, state: string, expectedUserId: string): Promise<boolean> {
  if (!verifyOAuthState(state, expectedUserId)) return false;
  return markOAuthStateUsed(db, createHash('sha256').update(state).digest('hex'));
}
