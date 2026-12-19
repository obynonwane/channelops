import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';

function adminJwtSecret(): string {
  const secret = process.env['ADMIN_JWT_SECRET'];
  if (!secret) throw new Error('ADMIN_JWT_SECRET is not set');
  return secret;
}

const FIRST_RUN_SESSION_HOURS = 1;

function configuredSessionHours(): number {
  return parseInt(process.env['ADMIN_SESSION_HOURS'] ?? '8', 10);
}

function signAdminToken(payload: Record<string, unknown>, hours?: number): string {
  const sessionHours = hours ?? configuredSessionHours();
  const full = { ...payload, iat: Date.now(), exp: Date.now() + sessionHours * 3600 * 1000 };
  const data = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = createHmac('sha256', adminJwtSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyAdminToken(token: string): { role: 'admin' | 'superadmin' | 'growth'; email: string } | null {
  const dot = token.indexOf('.');
  if (dot === -1) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac('sha256', adminJwtSecret()).update(data).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  let payload: { role?: string; exp?: number; email?: string };
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString()) as typeof payload;
  } catch {
    return null;
  }
  if (typeof payload.exp === 'number' && Date.now() > payload.exp) return null;
  const role = payload.role;
  if (role !== 'admin' && role !== 'superadmin' && role !== 'growth') return null;
  return { role, email: payload.email ?? '' };
}

export async function POST(req: NextRequest) {
  let body: { email?: string; password?: string; _action?: string; pendingToken?: string; code?: string } = {};
  const ct = req.headers.get('content-type') ?? '';
  if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    const action = fd.get('_action');
    body = { ...(typeof action === 'string' && { _action: action }) };
  } else {
    body = (await req.json()) as typeof body;
  }

  // Sign-out
  if (body['_action'] === 'logout') {
    const res = NextResponse.redirect(new URL('/login', req.url));
    res.cookies.delete('admin_session');
    res.cookies.delete('admin_role');
    res.cookies.delete('admin_token');
    res.cookies.delete('admin_email');
    return res;
  }

  const isProd = process.env['NODE_ENV'] === 'production';
  const sessionHours = parseInt(process.env['ADMIN_SESSION_HOURS'] ?? '8', 10);
  const defaultMaxAge = sessionHours * 3600;
  // Server-side call. NEXT_PUBLIC_API_URL is baked in at build time and is often a
  // browser address like http://localhost:3001, which is unreachable from inside a
  // container, so prefer the runtime API_URL (e.g. http://api:3001 in Docker).
  const apiUrl = process.env['API_URL'] || process.env['NEXT_PUBLIC_API_URL'] || '';

  function setCookies(res: NextResponse, token: string, role: string, email?: string, maxAge = defaultMaxAge) {
    res.cookies.set('admin_session', token, { httpOnly: true, secure: isProd, sameSite: 'lax', maxAge, path: '/' });
    res.cookies.set('admin_role', role, { httpOnly: false, secure: isProd, sameSite: 'lax', maxAge, path: '/' });
    res.cookies.set('admin_token', token, { httpOnly: false, secure: isProd, sameSite: 'lax', maxAge, path: '/' });
    if (email)
      res.cookies.set('admin_email', email, { httpOnly: false, secure: isProd, sameSite: 'lax', maxAge, path: '/' });
  }

  // ── OTP verify step (pendingToken + code → full session) ─────────────────
  if ('pendingToken' in body && body.pendingToken) {
    if (!apiUrl) return NextResponse.json({ error: 'API URL not configured' }, { status: 503 });
    const apiRes = await fetch(`${apiUrl}/admin/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pendingToken: body.pendingToken, code: body.code }),
    });
    if (!apiRes.ok) {
      const data = (await apiRes.json()) as { error?: string };
      return NextResponse.json({ error: data.error ?? 'Invalid code' }, { status: 401 });
    }
    const data = (await apiRes.json()) as { token: string; role: string; email: string };
    const res = NextResponse.json({ ok: true, role: data.role });
    setCookies(res, data.token, data.role, data.email);
    return res;
  }

  // ── Named user login (email + password → API → OTP challenge) ────────────
  if (body.email?.trim()) {
    if (!apiUrl) return NextResponse.json({ error: 'API URL not configured' }, { status: 503 });
    const apiRes = await fetch(`${apiUrl}/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: body.email.trim(), password: body.password }),
    });
    if (!apiRes.ok) {
      const data = (await apiRes.json()) as { error?: string };
      return NextResponse.json({ error: data.error ?? 'Invalid credentials' }, { status: 401 });
    }
    // Forward the pending token to the client for the OTP step
    const data = (await apiRes.json()) as { step: string; pendingToken: string };
    return NextResponse.json(data);
  }

  // ── Bootstrap login (SUPER_ADMIN_PASSWORD only) ───────────────────────────
  // Only used on first deployment to create the initial superadmin account.
  // Blocked once an admin has set a password; a pending invite does not block it.
  const superPassword = process.env['SUPER_ADMIN_PASSWORD'];

  if (!superPassword) {
    return NextResponse.json({ error: 'No bootstrap credential configured and no email provided.' }, { status: 503 });
  }

  // Block once an admin has set a password. If the API cannot be asked, refuse: the API is needed for everything after sign-in.
  if (!apiUrl) return NextResponse.json({ error: 'API URL not configured' }, { status: 503 });
  try {
    const statusRes = await fetch(`${apiUrl}/admin/auth/status`);
    if (!statusRes.ok) throw new Error('status unavailable');
    const status = (await statusRes.json()) as { bootstrapOnly: boolean };
    if (!status.bootstrapOnly) {
      return NextResponse.json(
        { error: 'An admin account is already set up. Sign in with your email and password instead.' },
        { status: 403 },
      );
    }
  } catch {
    return NextResponse.json(
      { error: 'Could not reach the server to check the admin setup. Try again.' },
      { status: 503 },
    );
  }

  const a = Buffer.from(body.password ?? '');
  const b = Buffer.from(superPassword);
  const match = a.length === b.length && timingSafeEqual(a, b);
  if (!match) {
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
  }

  const firstRunHours = Math.min(FIRST_RUN_SESSION_HOURS, configuredSessionHours());
  const token = signAdminToken({ role: 'superadmin', bootstrap: true }, firstRunHours);
  const res = NextResponse.json({ ok: true, role: 'superadmin' });
  setCookies(res, token, 'superadmin', undefined, firstRunHours * 3600);
  return res;
}
