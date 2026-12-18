import { createHmac } from 'crypto';

export const ADMIN_TEST_SECRET = 'test-admin-jwt-secret';

/** A signed staff session token, like the one the admin panel sends. Use with vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET). */
export function adminSessionToken(role: 'admin' | 'superadmin' | 'growth', email?: string): string {
  const data = Buffer.from(
    JSON.stringify({ role, ...(email && { email }), iat: Date.now(), exp: Date.now() + 3_600_000 }),
  ).toString('base64url');
  const sig = createHmac('sha256', ADMIN_TEST_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}
