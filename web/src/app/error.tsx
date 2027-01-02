'use client';

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const appName = process.env['NEXT_PUBLIC_APP_NAME'] ?? 'Sako';

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Something went wrong — {appName}</title>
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
          <div style={{ fontSize: 48, marginBottom: '1rem' }}>⚠️</div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: '#0F0E0C', margin: '0 0 0.5rem' }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: 14, color: '#6B7280', margin: '0 0 2rem', lineHeight: 1.6 }}>
            We hit an unexpected error. Your data is safe — nothing was lost.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              onClick={reset}
              style={{
                background: 'var(--color-brand-ink)',
                color: '#fff',
                padding: '0.625rem 1.5rem',
                borderRadius: 7,
                border: 'none',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
            <a
              href="/"
              style={{
                display: 'inline-block',
                background: '#fff',
                color: '#374151',
                padding: '0.625rem 1.5rem',
                borderRadius: 7,
                border: '1px solid #E5E3DF',
                fontWeight: 600,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Go to dashboard
            </a>
          </div>
          <p style={{ marginTop: '2rem', fontSize: 12, color: '#9CA3AF' }}>{appName}</p>
        </div>
      </body>
    </html>
  );
}
