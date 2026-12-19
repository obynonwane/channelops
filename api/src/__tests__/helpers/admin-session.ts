import { createHmac } from 'crypto';

export const ADMIN_TEST_SECRET = 'test-admin-jwt-secret';

interface TokenOptions {
  email?: string;
  exp?: number;
  iat?: number;
  secret?: string;
  bootstrap?: boolean;
  jti?: string;
}

/** A signed staff session token, like the one the admin panel sends. Use with vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET). */
export function adminSessionToken(role: 'admin' | 'superadmin' | 'growth', options: TokenOptions = {}): string {
  const data = Buffer.from(
    JSON.stringify({
      role,
      ...(options.email && { email: options.email }),
      ...(options.bootstrap && { bootstrap: true }),
      ...(options.jti && { jti: options.jti }),
      iat: options.iat ?? Date.now(),
      exp: options.exp ?? Date.now() + 3_600_000,
    }),
  ).toString('base64url');
  const sig = createHmac('sha256', options.secret ?? ADMIN_TEST_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}
