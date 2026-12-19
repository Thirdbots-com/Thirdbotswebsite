import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Thirdbots Workspace',
  description: 'The Thirdbots team workspace.',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Thirdbots', statusBarStyle: 'default' },
};

export const viewport: Viewport = { themeColor: '#f6f4ef' };

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Geist:wght@300..700&display=swap" rel="stylesheet" />
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/app.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
