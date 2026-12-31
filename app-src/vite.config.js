import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Publicado em https://jaque-ligadasmamaes.github.io/liga-das-mamaes/app/
export default defineConfig({
  base: '/liga-das-mamaes/app/',
  build: { outDir: '../app', emptyOutDir: true },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icone-192.png', 'icone-512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Liga das Mamães',
        short_name: 'Liga',
        description: 'O app da comunidade Liga das Mamães: quem faz o quê, lugares kids e achadinhos.',
        lang: 'pt-BR',
        start_url: '/liga-das-mamaes/app/',
        scope: '/liga-das-mamaes/app/',
        display: 'standalone',
        background_color: '#FFF6EE',
        theme_color: '#FFF6EE',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png}', 'assets/inter-latin-wght-*.woff2'],
        // Os jogos grandes não baixam junto com o app: entram no aparelho quando a criança abre a primeira vez.
        globIgnores: ['jogos/**'],
        navigateFallback: '/liga-das-mamaes/app/index.html',
        navigateFallbackDenylist: [/\/app\/jogos\//],
        runtimeCaching: [
          { urlPattern: /\/app\/jogos\/corridas\/assets\//, handler: 'CacheFirst', options: { cacheName: 'jogos-grandes', expiration: { maxEntries: 12 } } },
          { urlPattern: /\/app\/jogos\//, handler: 'StaleWhileRevalidate', options: { cacheName: 'jogos', expiration: { maxEntries: 80 } } },
          { urlPattern: /\/rest\/v1\//, handler: 'NetworkFirst', options: { cacheName: 'dados', networkTimeoutSeconds: 6, expiration: { maxEntries: 60, maxAgeSeconds: 7 * 86400 } } },
          { urlPattern: /\/storage\/v1\/object\/public\//, handler: 'CacheFirst', options: { cacheName: 'fotos', expiration: { maxEntries: 200, maxAgeSeconds: 30 * 86400 } } },
        ],
      },
    }),
  ],
  test: { include: ['src/**/*.test.js'] },
});
