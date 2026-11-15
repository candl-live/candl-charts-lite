// How long a page takes to show a chart, and what it downloads, in four cases
// (plain, with indicators, with drawings, with both), with no throttling and on
// a slow mobile connection (1.6 Mbps, 150 ms, CPU 4x slower). Median of 5
// fresh page loads each. Run with `npm run load-times`.
import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'

const RUNS = Number(process.env.RUNS ?? 5)
const PORT = 5521
const CASES = [['plain', ''], ['indicators', '?indicators'], ['drawings', '?drawings'], ['both', '?indicators&drawings']]
const PROFILES = [
  ['no throttling', null],
  ['slow connection, 4x CPU', { network: { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 }, cpu: 4 }],
]
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

const server = spawn('node', [new URL('./server.mjs', import.meta.url).pathname], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((resolve) => server.stdout.once('data', resolve))
const browser = await chromium.launch()
const rows = []
try {
  for (const [profileName, profile] of PROFILES) {
    for (const [caseName, query] of CASES) {
      const runs = []
      for (let run = 0; run < RUNS; run++) {
        const context = await browser.newContext({ viewport: { width: 1200, height: 700 } })
        const page = await context.newPage()
        const session = await context.newCDPSession(page)
        await session.send('Network.enable')
        await session.send('Network.setCacheDisabled', { cacheDisabled: true })
        if (profile) {
          await session.send('Network.emulateNetworkConditions', profile.network)
          await session.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu })
        }
        let bytes = 0
        session.on('Network.loadingFinished', (event) => { bytes += event.encodedDataLength })
        await page.goto(`http://127.0.0.1:${PORT}/test/browser/pages/load.html${query}`)
        await page.waitForFunction(() => window.timings, null, { timeout: 120_000 })
        const timings = await page.evaluate(() => window.timings)
        runs.push({ drawn: timings.chartDrawn, ready: timings.featuresReady, bytes })
        await context.close()
      }
      const row = { profile: profileName, case: caseName, chartDrawnMs: Math.round(median(runs.map((r) => r.drawn))), readyMs: Math.round(median(runs.map((r) => r.ready))), downloadedKB: Math.round(median(runs.map((r) => r.bytes)) / 1024) }
      rows.push(row)
      console.log(`${row.profile.padEnd(24)} ${row.case.padEnd(11)} chart drawn ${String(row.chartDrawnMs).padStart(5)} ms   ready ${String(row.readyMs).padStart(5)} ms   downloaded ${String(row.downloadedKB).padStart(4)} KB`)
    }
  }
} finally {
  await browser.close()
  server.kill()
}
