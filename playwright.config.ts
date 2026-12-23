import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: 'http://127.0.0.1:4189',
    launchOptions: { executablePath: process.env.CHROME_BIN },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4189 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4189',
  },
})
