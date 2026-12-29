import { createHmac, timingSafeEqual } from 'node:crypto';

function signature(payload: string): string {
  const secret = process.env['BETTER_AUTH_SECRET'];
  if (!secret) throw new Error('BETTER_AUTH_SECRET is not set');
  return createHmac('sha256', secret).update(`unsubscribe:${payload}`).digest('base64url');
}

export function signUnsubscribeToken(email: string, orgId: string): string {
  const payload = Buffer.from(`${email}:${orgId}`).toString('base64url');
  return `${payload}.${signature(payload)}`;
}
