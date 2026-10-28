import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const body = await req.json() as { password?: string; _action?: string };

  // Sign-out
  if (body['_action'] === 'logout') {
    const res = NextResponse.redirect(new URL('/login', req.url));
    res.cookies.delete('admin_session');
    res.cookies.delete('admin_role');
    return res;
  }

  const adminPassword = process.env['ADMIN_PASSWORD'];
  const superPassword = process.env['SUPER_ADMIN_PASSWORD'];

  if (!adminPassword && !superPassword) {
    return NextResponse.json({ error: 'Admin panel not configured' }, { status: 503 });
  }

  let role: 'admin' | 'superadmin' | null = null;
  let sessionValue = '';

  if (superPassword && body.password === superPassword) {
    role = 'superadmin';
    sessionValue = superPassword;
  } else if (adminPassword && body.password === adminPassword) {
    role = 'admin';
    sessionValue = adminPassword;
  }

  if (!role) {
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
  }

  const isProd = process.env['NODE_ENV'] === 'production';
  const res = NextResponse.json({ ok: true, role });

  // httpOnly session cookie — used by the server layout to verify auth
  res.cookies.set('admin_session', sessionValue, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge: 60 * 60 * 8,
    path: '/',
  });

  // Readable role cookie — used by client components to gate UI
  res.cookies.set('admin_role', role, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    maxAge: 60 * 60 * 8,
    path: '/',
  });

  return res;
}
