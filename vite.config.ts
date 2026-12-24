import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

// Mirror the two Pages header rules when testing the production bundle.
// Hashed workers can be reused without a 304 that loses COEP in WebKit.
const [site, assets] = readFileSync('public/_headers', 'utf8').trim().split('/assets/*')
const previewHeaders = (block: string): Record<string, string> =>
  Object.fromEntries(
    block
      .trim()
      .split('\n')
      .filter((line) => line.includes(': '))
      .map((line) => line.trim().split(': ')),
  )

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'pages-asset-headers',
      configurePreviewServer(server) {
        const cache = previewHeaders(assets)
        server.middlewares.use('/assets/', (_req, res, next) => {
          for (const [name, value] of Object.entries(cache)) res.setHeader(name, value)
          next()
        })
      },
    },
  ],
  server: { headers },
  preview: { headers: previewHeaders(site) },
  test: { include: ['test/**/*.test.ts'] },
})
