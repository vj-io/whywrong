import type { Metadata, Viewport } from 'next';
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next, Kalam } from 'next/font/google';
import { Footer, Header } from '@/components/Chrome';
import { BRAND } from '@/content/brand';
import './globals.css';

// Atkinson Hyperlegible is drawn to keep 1, l, 7 and 0 apart. Kalam is used only for handwriting.
const atkinson = Atkinson_Hyperlegible_Next({ subsets: ['latin'], variable: '--font-atkinson', display: 'swap' });
const mono = Atkinson_Hyperlegible_Mono({ subsets: ['latin'], variable: '--font-atkinson-mono', display: 'swap' });
const kalam = Kalam({ subsets: ['latin'], weight: ['400', '700'], variable: '--font-kalam', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_PAGES_CSP ? 'https://vj-io.github.io' : process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000'),
  title: { default: `${BRAND.name}: finds the rule behind a wrong answer`, template: `%s · ${BRAND.name}` },
  description: BRAND.tagline,
  openGraph: { title: BRAND.name, description: BRAND.tagline, type: 'website' },
};
export const viewport: Viewport = { themeColor: '#1f3a30' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${atkinson.variable} ${mono.variable} ${kalam.variable}`}>
      {process.env.NEXT_PUBLIC_PAGES_CSP && <head><meta httpEquiv="Content-Security-Policy" content={process.env.NEXT_PUBLIC_PAGES_CSP} /></head>}
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-sheet focus:p-3">Skip to content</a>
        <Header />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-6 sm:px-6">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
