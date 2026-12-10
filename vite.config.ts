import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// `npm run phone` serves over HTTPS on the home Wi-Fi so an Android phone can use
// the microphone (browsers only allow it on https or localhost).
const onPhone = process.env.PHONE === '1'

// GitHub Pages serves the app under /eng-daily/; the deploy workflow sets BASE_PATH.
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    ...(onPhone ? [basicSsl()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: { enabled: true },
      // The word packs are bundled into the app script, which grows past Workbox's 2 MiB default.
      // Raise the limit so the whole app stays available offline.
      workbox: { maximumFileSizeToCacheInBytes: 6 * 1024 * 1024 },
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'EngDaily',
        short_name: 'EngDaily',
        description: 'ฝึกภาษาอังกฤษวันละ 30 นาที',
        lang: 'th',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f6f7f9',
        theme_color: '#2f6fdb',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  server: { host: onPhone ? true : undefined },
})
