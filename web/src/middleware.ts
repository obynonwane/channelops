import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createOutageGuard } from './lib/outage-guard';

// `||` not `??`: the Docker build sets this to an empty string when no base domain is configured.
const BASE_DOMAIN = process.env['NEXT_PUBLIC_CHANNELOPS_BASE_DOMAIN'] || 'channelops.io';
const INTERNAL_API_URL =
  process.env['INTERNAL_API_URL'] ?? process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

// Subdomains that belong to ChannelOps itself, not a tenant org
const RESERVED = new Set(['www', 'app', 'api', 'mail', 'status', 'docs']);

// One cooldown per hostname, so a slow answer for one tenant's domain does not switch the lookup off for the others.
// Host headers are caller-controlled, so the map is capped.
const guards = new Map<string, ReturnType<typeof createOutageGuard>>();
function apiOutageFor(hostname: string) {
  let guard = guards.get(hostname);
  if (!guard) {
    if (guards.size >= 500) guards.clear();
    guard = createOutageGuard();
    guards.set(hostname, guard);
  }
  return guard;
}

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
    // Non-fatal: a failed lookup still lets the request through, and for 30 s after a failure the lookup is
    // skipped, so a short api outage does not make every request wait for the timeout.
    const data = await apiOutageFor(hostname)(async () => {
      const orgRes = await fetch(
        `${INTERNAL_API_URL}/api/internal/org-by-domain?domain=${encodeURIComponent(hostname)}`,
        { signal: AbortSignal.timeout(1000) },
      );
      if (!orgRes.ok) return null;
      return (await orgRes.json()) as { orgId: string; branding: { appName: string; logoUrl: string | null } };
    }, null);
    if (data) {
      response.headers.set('x-org-id', data.orgId);
      response.headers.set('x-org-branding', JSON.stringify(data.branding));
    }
  }

  return response;
}

export const config = {
  // Run on all routes except Next.js internals and static assets
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
