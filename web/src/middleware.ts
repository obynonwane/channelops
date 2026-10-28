import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const BASE_DOMAIN = process.env['NEXT_PUBLIC_CHANNELOPS_BASE_DOMAIN'] ?? 'channelops.io';

// Subdomains that belong to ChannelOps itself, not a tenant org
const RESERVED = new Set(['www', 'app', 'api', 'mail', 'status', 'docs']);

export function middleware(request: NextRequest) {
  const rawHost = request.headers.get('host') ?? '';
  const hostname = rawHost.split(':')[0] ?? '';
  const response = NextResponse.next();

  // Detect tenant subdomain: acmecorp.channelops.io
  if (hostname.endsWith(`.${BASE_DOMAIN}`)) {
    const slug = hostname.slice(0, -(BASE_DOMAIN.length + 1));
    if (slug && !RESERVED.has(slug)) {
      response.headers.set('x-org-slug', slug);
    }
  }

  // Detect custom domain: portal.acmecorp.com (anything that is not BASE_DOMAIN itself
  // and not a known subdomain of it)
  const isBaseDomain = hostname === BASE_DOMAIN || hostname.endsWith(`.${BASE_DOMAIN}`);
  const isLocalhost = hostname === 'localhost' || hostname.endsWith('.localhost');
  if (hostname && !isBaseDomain && !isLocalhost) {
    response.headers.set('x-custom-domain', hostname);
  }

  return response;
}

export const config = {
  // Run on all routes except Next.js internals and static assets
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
