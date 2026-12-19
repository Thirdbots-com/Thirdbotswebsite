import type { MetadataRoute } from 'next';

/** Lets phones install the workspace as an app: its own icon, full screen, no address bar. The Android app opens this too. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Thirdbots Workspace',
    short_name: 'Thirdbots',
    description: 'The Thirdbots team workspace.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f6f4ef',
    theme_color: '#f6f4ef',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
