import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  let body: { password?: string; _action?: string } = {};
  const ct = req.headers.get('content-type') ?? '';
  if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
    const fd = await req.formData();
    const action = fd.get('_action');
    body = { ...(typeof action === 'string' && { _action: action }) };
  } else {
    body = await req.json() as { password?: string; _action?: string };
  }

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
  const sessionHours = parseInt(process.env['ADMIN_SESSION_HOURS'] ?? '8', 10);
  const maxAge = sessionHours * 3600;
  const res = NextResponse.json({ ok: true, role });

  // httpOnly session cookie — used by the server layout to verify auth
  res.cookies.set('admin_session', sessionValue, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    maxAge,
    path: '/',
  });

  // Readable role cookie — used by client components to gate UI
  res.cookies.set('admin_role', role, {
    httpOnly: false,
    secure: isProd,
    sameSite: 'lax',
    maxAge,
    path: '/',
  });

  return res;
}
