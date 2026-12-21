import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {VitePWA} from 'vite-plugin-pwa';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: [
          'favicon.ico',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'icon.svg',
          'icon-maskable.svg',
          'offline.html',
        ],
        manifest: {
          id: '/',
          name: 'PEOPLORA',
          short_name: 'PEOPLORA',
          description: 'People. Purpose. Progress.',
          display: 'standalone',
          orientation: 'any',
          theme_color: '#29101F',
          background_color: '#100B13',
          start_url: '/',
          scope: '/',
          lang: 'en',
          categories: ['business', 'productivity'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          // Accommodate unminified preview builds as well as minified production bundles
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          // Precache strictly static app assets + offline fallback page (never HR/API data)
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}', 'offline.html'],
          // Never blindly intercept online navigations or auth callbacks
          navigateFallback: null,
          runtimeCaching: [
            // Never cache backend API routes (employees, attendance, leaves, salaries, auth)
            {
              urlPattern: ({url}) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            // Never cache any Supabase Auth, REST, Storage, or Realtime requests
            {
              urlPattern: ({url}) =>
                url.hostname.endsWith('.supabase.co') ||
                url.hostname.endsWith('.supabase.in'),
              handler: 'NetworkOnly',
            },
            // Never cache email verification / password reset / invite callback navigations
            {
              urlPattern: ({url}) =>
                url.pathname.startsWith('/auth/callback') ||
                url.pathname.startsWith('/auth/confirm') ||
                url.pathname.startsWith('/verify-email') ||
                url.pathname.startsWith('/reset-password') ||
                url.pathname.startsWith('/accept-invite') ||
                url.pathname.startsWith('/invite'),
              handler: 'NetworkOnly',
            },
            // Page navigations: always hit network when online, show branded offline.html when offline
            {
              urlPattern: ({request, url}) =>
                request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
              options: {
                plugins: [
                  {
                    handlerDidError: async () => {
                      const offline = await caches.match('/offline.html', {
                        ignoreSearch: true,
                      });
                      return offline || Response.error();
                    },
                  },
                ],
              },
            },
            // Cache Google Fonts stylesheets & font files only
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'peoplora-google-fonts-styles',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'peoplora-google-fonts-files',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
