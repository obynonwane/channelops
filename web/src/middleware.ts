import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// `||` not `??`: the Docker build sets this to an empty string when no base domain is configured.
const BASE_DOMAIN = process.env['NEXT_PUBLIC_CHANNELOPS_BASE_DOMAIN'] || 'channelops.io';
const INTERNAL_API_URL =
  process.env['INTERNAL_API_URL'] ?? process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

// Subdomains that belong to ChannelOps itself, not a tenant org
const RESERVED = new Set(['www', 'app', 'api', 'mail', 'status', 'docs']);

export async function middleware(request: NextRequest) {
  const rawHost = request.headers.get('host') ?? '';
  const hostname = rawHost.split(':')[0] ?? '';
  const response = NextResponse.next();

  // Detect tenant subdomain: acmecorp.channelops.io
  if (hostname.endsWith(`.${BASE_DOMAIN}`)) {
    const slug = hostname.slice(0, -(BASE_DOMAIN.length + 1));
    if (slug && !RESERVED.has(slug)) {
      response.headers.set('x-org-slug', slug);
    }
    return response;
  }

  // Detect custom domain: portal.acmecorp.com
  const isBaseDomain = hostname === BASE_DOMAIN || hostname.endsWith(`.${BASE_DOMAIN}`);
  const isLocalhost = hostname === 'localhost' || hostname.endsWith('.localhost');

  if (hostname && !isBaseDomain && !isLocalhost) {
    // Mark the header so server components know a custom domain is in use
    response.headers.set('x-custom-domain', hostname);

    // Look up org by verified custom domain and inject branding headers
    try {
      const orgRes = await fetch(
        `${INTERNAL_API_URL}/api/internal/org-by-domain?domain=${encodeURIComponent(hostname)}`,
        { signal: AbortSignal.timeout(2000) },
      );
      if (orgRes.ok) {
        const data = (await orgRes.json()) as { orgId: string; branding: { appName: string; logoUrl: string | null } };
        response.headers.set('x-org-id', data.orgId);
        response.headers.set('x-org-branding', JSON.stringify(data.branding));
      }
    } catch {
      // Non-fatal — custom domain lookup failure still lets the request through
    }
  }

  return response;
}

export const config = {
  // Run on all routes except Next.js internals and static assets
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
