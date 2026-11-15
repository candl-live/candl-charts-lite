import { defineConfig } from '@playwright/test'

// Browser tests against the built library (npm run test:browser builds it first).
export default defineConfig({
  testDir: 'test/browser',
  // One at a time: the frame-rate tests need the machine to themselves.
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:5520', viewport: { width: 1200, height: 700 } },
  webServer: { command: 'node test/browser/server.mjs', url: 'http://127.0.0.1:5520/test/browser/pages/harness.html', reuseExistingServer: true },
})
