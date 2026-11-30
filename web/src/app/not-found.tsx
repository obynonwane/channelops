import { headers } from 'next/headers';
import Link from 'next/link';

const API = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

export default async function NotFound() {
  const headerStore = await headers();
  const brandingRaw = headerStore.get('x-org-branding');
  const branding = brandingRaw ? (JSON.parse(brandingRaw) as { appName?: string; logoUrl?: string | null }) : null;

  // Org-level branding takes priority; fall back to system platform name, then env.
  let appName = branding?.appName;
  if (!appName) {
    try {
      // Short timeout, as in layout.tsx: an unreachable API must fall back to the default name, not hang the 404 page.
      const res = await fetch(`${API}/api/public/branding`, {
        next: { revalidate: 60 },
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = (await res.json()) as { appName?: string };
        appName = data.appName;
      }
    } catch {
      /* ignore */
    }
  }
  appName = appName ?? process.env['NEXT_PUBLIC_APP_NAME'] ?? 'ChannelOps';

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Page not found — {appName}</title>
      </head>
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          background: '#F7F6F3',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: 420, padding: '2rem 1rem' }}>
          {branding?.logoUrl && (
            <img
              src={branding.logoUrl}
              alt={appName}
              style={{ height: 40, objectFit: 'contain', marginBottom: '1.5rem' }}
            />
          )}
          <div
            style={{
              fontSize: 64,
              fontWeight: 800,
              color: '#C84000',
              lineHeight: 1,
              marginBottom: '1rem',
            }}
          >
            404
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: '#0F0E0C', margin: '0 0 0.5rem' }}>Page not found</h1>
          <p style={{ fontSize: 14, color: '#6B7280', margin: '0 0 2rem', lineHeight: 1.6 }}>
            The page you&apos;re looking for doesn&apos;t exist or has been moved.
          </p>
          <Link
            href="/"
            style={{
              display: 'inline-block',
              background: '#C84000',
              color: '#fff',
              padding: '0.625rem 1.5rem',
              borderRadius: 7,
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            Go to dashboard
          </Link>
          <p style={{ marginTop: '2rem', fontSize: 12, color: '#9CA3AF' }}>{appName}</p>
        </div>
      </body>
    </html>
  );
}
