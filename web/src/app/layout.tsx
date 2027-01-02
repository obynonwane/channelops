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

const sora = localFont({
  src: '../../node_modules/@fontsource-variable/sora/files/sora-latin-wght-normal.woff2',
  variable: '--font-sora',
  display: 'swap',
});

function webOrigin(): URL {
  try {
    return new URL(process.env['WEB_APP_URL'] || 'http://localhost:3000');
  } catch {
    return new URL('http://localhost:3000');
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const name = await fetchAppName();
  return {
    metadataBase: webOrigin(),
    title: `${name} — One message out. Every response back.`,
    description: 'Write once. Deliver everywhere. Track every response.',
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: '48x48' },
        { url: '/favicon.svg', type: 'image/svg+xml' },
      ],
      apple: '/apple-touch-icon.png',
    },
    openGraph: { title: name, images: ['/brand/sako-og-image.jpg'] },
    twitter: { card: 'summary_large_image', images: ['/brand/sako-og-image.jpg'] },
    other: {
      'theme-color': '#141A33',
      'apple-mobile-web-app-capable': 'yes',
      'apple-mobile-web-app-title': name,
    },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn('font-sans', geist.variable, inter.variable, sora.variable)}>
      <head>
        <link rel="manifest" href="/manifest.json" />
      </head>
      <body>{children}</body>
    </html>
  );
}
