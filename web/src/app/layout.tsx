import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { cn } from '@/lib/utils';
import { fetchAppName } from '@/lib/app-name';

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
