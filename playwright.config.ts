import { defineConfig } from '@playwright/test'

// Browser tests against the built library (npm run test:browser builds it first).
export default defineConfig({
  testDir: 'test/browser',
  // One at a time: the frame-rate tests need the machine to themselves.
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  // HEADED=1 shows the browser; BROWSER=chrome runs the installed Chrome instead of the bundled Chromium.
  use: { baseURL: 'http://127.0.0.1:5520', viewport: { width: 1200, height: 700 }, headless: !process.env.HEADED, ...(process.env.BROWSER ? { channel: process.env.BROWSER } : {}) },
  webServer: { command: 'node test/browser/server.mjs', url: 'http://127.0.0.1:5520/test/browser/pages/harness.html', reuseExistingServer: true },
})
