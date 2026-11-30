import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { cn } from '@/lib/utils';

// Fonts are self-hosted from npm (@fontsource-variable/*), not fetched from Google Fonts.
// next/font/google downloads at build time, which made image builds fail whenever Google
// was unreachable or answered unexpectedly from the CI network. Variable fonts cover every weight.
// next/font/local needs literal option values, so the paths are written out in full.
const geist = localFont({
  src: '../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
  variable: '--font-sans',
  display: 'swap',
});

const inter = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  variable: '--font-inter',
  display: 'swap',
});

const fraunces = localFont({
  src: [
    {
      path: '../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2',
      style: 'normal',
    },
    {
      path: '../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-italic.woff2',
      style: 'italic',
    },
  ],
  variable: '--font-fraunces',
  display: 'swap',
});

// Server-side fetch: prefer the runtime INTERNAL_API_URL (e.g. http://api:3001 in Docker)
// over NEXT_PUBLIC_API_URL, which is baked in at build time and is a browser address.
const API = process.env['INTERNAL_API_URL'] || (process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001');

async function fetchAppName(): Promise<string> {
  const fallback = process.env['NEXT_PUBLIC_APP_NAME'] ?? 'ChannelOps';
  // An empty API URL (e.g. an image build with no PUBLIC_API_URL) has nothing to call.
  if (!API) return fallback;
  try {
    // Short timeout: this runs while pre-rendering at build time, and an
    // unreachable API must fall back to the default name, not stall the build.
    const res = await fetch(`${API}/api/public/branding`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const data = (await res.json()) as { appName?: string };
      if (data.appName) return data.appName;
    }
  } catch {
    /* fall through */
  }
  return fallback;
}

export async function generateMetadata(): Promise<Metadata> {
  const name = await fetchAppName();
  return {
    title: `${name} — Write once. Every channel. Every confirmation.`,
    description: 'Multi-tenant B2B communication platform. Write once, deliver everywhere, track every response.',
    other: {
      'theme-color': '#C84000',
      'apple-mobile-web-app-capable': 'yes',
      'apple-mobile-web-app-title': name,
    },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn('font-sans', geist.variable, inter.variable, fraunces.variable)}>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icon-192.svg" />
      </head>
      <body>{children}</body>
    </html>
  );
}
