// Memory over a long live stream: 10,000 bars, VOL and MA, 20 live updates a
// second for SOAK_MINUTES (default 5). Prints the heap after garbage collection
// at the start and at five points after; fails if it grew by 2 MB or more.
// Run with `npm run soak`.
import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'

const MINUTES = Number(process.env.SOAK_MINUTES ?? 5)
const PORT = 5522
const server = spawn('node', [new URL('./server.mjs', import.meta.url).pathname], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((resolve) => server.stdout.once('data', resolve))
const browser = await chromium.launch()
let grew = Infinity
try {
  const context = await browser.newContext({ viewport: { width: 1200, height: 700 } })
  const page = await context.newPage()
  await page.goto(`http://127.0.0.1:${PORT}/test/browser/pages/harness.html`)
  await page.waitForFunction(() => window.ready === true)
  await page.evaluate(async () => {
    const chart = window.makeChart('chart', { count: 10_000 })
    chart.createIndicator('VOL')
    chart.createIndicator('MA')
    await chart.ready()
    const list = chart.getDataList()
    let last = { ...list[list.length - 1] }
    window.setInterval(() => {
      const close = last.close + (Math.random() - 0.5) * 0.3
      last = { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) }
      window.push(last)
    }, 50)
  })
  const session = await context.newCDPSession(page)
  const heap = async () => {
    await session.send('HeapProfiler.collectGarbage')
    await page.waitForTimeout(300)
    await session.send('HeapProfiler.collectGarbage')
    return (await session.send('Runtime.getHeapUsage')).usedSize
  }
  await page.waitForTimeout(15_000)
  const samples = [await heap()]
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout((MINUTES * 60_000) / 5)
    samples.push(await heap())
  }
  const mb = (bytes) => (bytes / 1048576).toFixed(2)
  grew = samples[samples.length - 1] - samples[0]
  console.log(`heap after GC (MB): ${samples.map(mb).join(' → ')}; grew ${mb(grew)} MB over ${MINUTES} min`)
} finally {
  await browser.close()
  server.kill()
}
process.exit(grew < 2 * 1048576 ? 0 : 1)
