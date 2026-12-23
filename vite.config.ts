import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { headers },
  preview: {
    headers: Object.fromEntries(
      readFileSync('public/_headers', 'utf8')
        .trim()
        .split('\n')
        .slice(1)
        .map((line) => line.trim().split(': ')),
    ),
  },
  test: { include: ['test/**/*.test.ts'] },
})
