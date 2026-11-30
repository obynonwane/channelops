import { createOutageGuard } from './outage-guard';

// Server-side fetch: prefer the runtime INTERNAL_API_URL (e.g. http://api:3001 in Docker)
// over NEXT_PUBLIC_API_URL, which is baked in at build time and is a browser address.
const API = process.env['INTERNAL_API_URL'] || (process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001');

const apiOutage = createOutageGuard();

// Pre-rendering at build time can meet a cold api, so it gets the longer timeout the lookup used to have.
const isBuild = process.env['NEXT_PHASE'] === 'phase-production-build';

export function defaultAppName(): string {
  return process.env['NEXT_PUBLIC_APP_NAME'] ?? 'ChannelOps';
}

/**
 * The platform name from the api, or the default when the api cannot answer. One second, and no further
 * waiting for 30 s after a failure: the layout and the 404 page both call this on every render, so an
 * unreachable api must not make every page wait for a timeout.
 */
export async function fetchAppName(): Promise<string> {
  const fallback = defaultAppName();
  // An empty API URL (e.g. an image build with no PUBLIC_API_URL) has nothing to call.
  if (!API) return fallback;
  return apiOutage(async () => {
    const res = await fetch(`${API}/api/public/branding`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(isBuild ? 3000 : 1000),
    });
    if (!res.ok) throw new Error(`branding lookup failed: ${res.status}`);
    const data = (await res.json()) as { appName?: string };
    return data.appName || fallback;
  }, fallback);
}
