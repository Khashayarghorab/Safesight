import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Header, Footer } from '@/components/site';
import { site } from '@/lib/site';
import { Analytics } from '@/components/analytics';

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: 'SafeSight',
  description: site.description,
  icons: { icon: '/brand/safesight-icon.svg' },
  robots: { index: true, follow: true },
};
export const viewport: Viewport = { themeColor: '#000000', width: 'device-width', initialScale: 1 };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-CA"><head><link rel="preload" href="/fonts/geist-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" /></head><body><a className="skip-link" href="#main">Skip to content</a><Header /><main id="main">{children}</main><Footer /><Analytics /></body></html>;
}
