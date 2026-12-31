import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { headers } from 'next/headers';
import { BRAND } from '@luxora/shared-types';
import { Providers } from '@/components/providers';
import { hasSessionHint } from '@/lib/server-api';
import { SITE_URL } from '@/lib/site';
import './globals.css';

const grotesk = localFont({ src: '../fonts/space-grotesk-latin-wght-normal.woff2', weight: '300 700', variable: '--font-grotesk' });
const groteskExt = localFont({ src: '../fonts/space-grotesk-latin-ext-wght-normal.woff2', weight: '300 700', variable: '--font-grotesk-ext', declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA, U+0300-0301, U+1E00-1EFF, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF' }], adjustFontFallback: false });
const manrope = localFont({ src: '../fonts/manrope-latin-wght-normal.woff2', weight: '200 800', variable: '--font-manrope' });
const manropeExt = localFont({ src: '../fonts/manrope-latin-ext-wght-normal.woff2', weight: '200 800', variable: '--font-manrope-ext', declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA, U+0300-0301, U+1E00-1EFF, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF' }], adjustFontFallback: false });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${BRAND.name} | ${BRAND.tagline}`, template: `%s | ${BRAND.name}` },
  description: BRAND.description,
  applicationName: BRAND.name,
  openGraph: { type: 'website', siteName: BRAND.name, locale: 'en_IN', images: [{ url: '/brand/og.jpg', width: 1200, height: 630, alt: BRAND.name }] },
  twitter: { card: 'summary_large_image' },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: '#080711', colorScheme: 'dark' };

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en-IN" className={`${grotesk.variable} ${groteskExt.variable} ${manrope.variable} ${manropeExt.variable}`} suppressHydrationWarning>
      <body>
        <Providers hasSession={await hasSessionHint()} nonce={nonce}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
