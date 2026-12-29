import { createHmac, timingSafeEqual } from 'node:crypto';

/** Links sent before the signed form existed carry no signature; they are read until this day. */
export const UNSIGNED_TOKENS_VALID_UNTIL = new Date('2027-03-31T00:00:00Z');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function signature(payload: string): string {
  const secret = process.env['BETTER_AUTH_SECRET'];
  if (!secret) throw new Error('BETTER_AUTH_SECRET is not set');
  return createHmac('sha256', secret).update(`unsubscribe:${payload}`).digest('base64url');
}

export function signUnsubscribeToken(email: string, orgId: string): string {
  const payload = Buffer.from(`${email}:${orgId}`).toString('base64url');
  return `${payload}.${signature(payload)}`;
}

function split(decoded: string): { email: string; orgId: string } | null {
  const at = decoded.lastIndexOf(':');
  if (at < 1) return null;
  const email = decoded.slice(0, at);
  const orgId = decoded.slice(at + 1);
  return email.includes('@') && UUID.test(orgId) ? { email, orgId } : null;
}

/** The address and organisation a link names, or null when the link is forged, damaged or an expired unsigned one. */
export function readUnsubscribeToken(token: string, now: Date = new Date()): { email: string; orgId: string } | null {
  const [payload, sig, extra] = token.split('.');
  if (!payload || extra !== undefined) return null;
  if (sig === undefined)
    return now < UNSIGNED_TOKENS_VALID_UNTIL ? split(Buffer.from(payload, 'base64url').toString()) : null;
  const expected = Buffer.from(signature(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return split(Buffer.from(payload, 'base64url').toString());
}
