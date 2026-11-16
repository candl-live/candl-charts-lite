import { expect, test, type Page } from '@playwright/test'
import { frameTimes, liveFeed, openHarness, type FrameTimes } from './support'

// The time one frame's painting takes (its own work, not the wait for the display), as the
// middle frame of a few seconds of use. A display at 60 frames a second leaves 16.7 ms for a
// frame, so the budgets below leave most of it free; each is about four times what a laptop
// measures (0.3 to 1.4 ms), to hold on a slower or busier machine and still catch a frame
// that has become several times dearer.

const MINUTE = 60_000
const START = Date.UTC(2026, 0, 1)
const base = (id: string) => ({ id, lineColor: '#2962ff', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false })

/** `lines` trend lines and `notes` notes spread over the last `span` bars of `bars`. */
function drawingsJson(lines: number, notes: number, bars: number, span: number): string {
  const at = (index: number): number => START + (bars - span + (index % span)) * MINUTE
  const out: unknown[] = []
  for (let i = 0; i < lines; i++) {
    const from = (i * 37) % (span - 60)
    out.push({ ...base(`line-${i}`), kind: 'trend-line', name: `Trend Line ${i + 1}`, a: { time: at(from), price: 80 + (i % 40) }, b: { time: at(from + 50), price: 84 + (i % 40) } })
  }
  for (let i = 0; i < notes; i++) {
    out.push({ ...base(`note-${i}`), kind: 'note', name: `Note ${i + 1}`, point: { time: at((i * 53) % span), price: 85 + (i % 30) }, text: `Note ${i + 1}: a level worth watching`, textColor: '#131722', fontSize: 14, bold: false, italic: false, fillColor: '#fff59d', fillOpacity: 1 })
  }
  return JSON.stringify(out)
}

/** Drag the chart left and right and turn the wheel for about `ms`. */
async function panAndZoom(page: Page, ms: number): Promise<void> {
  const start = Date.now()
  let direction = 1
  await page.mouse.move(600, 300)
  await page.mouse.down()
  while (Date.now() - start < ms) {
    for (let i = 0; i < 10; i++) await page.mouse.move(600 + direction * i * 25, 300)
    direction = -direction
    await page.mouse.wheel(0, direction * 120)
  }
  await page.mouse.up()
}

/** Move the pointer over the plot, without pressing, for about `ms`. */
async function hover(page: Page, ms: number): Promise<void> {
  const start = Date.now()
  let step = 0
  while (Date.now() - start < ms) {
    step += 1
    await page.mouse.move(200 + ((step * 23) % 700), 150 + ((step * 11) % 300))
  }
}

/** Show `bars` bars at once (the widest view holds 2,500). */
const showBars = (page: Page, bars: number): Promise<void> => page.evaluate(async (bars) => {
  const list = window.chart.getDataList()
  window.chart.setVisibleRange({ from: list[list.length - bars].timestamp, to: list[list.length - 1].timestamp })
  await window.drawn()
}, bars)

function check(result: FrameTimes, medianBudgetMs: number, p95BudgetMs: number): void {
  const said = JSON.stringify(result)
  expect(result.frames, said).toBeGreaterThan(60)
  expect(result.medianMs, said).toBeLessThanOrEqual(medianBudgetMs)
  expect(result.p95Ms, said).toBeLessThanOrEqual(p95BudgetMs)
}

test.describe('performance: frame times', () => {
  test('a plain chart, panned and zoomed under live updates', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      window.makeChart('chart', { count: 10_000 })
      await window.settled()
    })
    const stop = await liveFeed(page, 20)
    const result = await frameTimes(page, () => panAndZoom(page, 4000))
    await stop()
    test.info().annotations.push({ type: 'frame times', description: JSON.stringify(result) })
    check(result, 2, 4)
  })

  test('three indicators, panned and zoomed under live updates', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      const chart = window.makeChart('chart', { count: 10_000 })
      for (const name of ['VOL', 'MA', 'RSI']) chart.createIndicator(name)
      await chart.ready()
      await window.settled()
    })
    const stop = await liveFeed(page, 20)
    const result = await frameTimes(page, () => panAndZoom(page, 4000))
    await stop()
    test.info().annotations.push({ type: 'frame times', description: JSON.stringify(result) })
    check(result, 2, 4)
  })

  test('ten indicators with the crosshair moving', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      const chart = window.makeChart('chart', { count: 10_000 })
      for (const name of ['VOL', 'MA', 'EMA', 'BOLL', 'RSI', 'MACD', 'KDJ', 'ATR', 'CCI', 'OBV']) chart.createIndicator(name)
      await chart.ready()
      await window.settled()
    })
    expect(await page.evaluate(() => window.chart.getIndicators().length)).toBeGreaterThanOrEqual(8)
    const stop = await liveFeed(page, 20)
    const result = await frameTimes(page, () => hover(page, 4000))
    await stop()
    test.info().annotations.push({ type: 'frame times', description: JSON.stringify(result) })
    check(result, 3, 6)
  })

  test('the widest view (2,500 bars) of 100,000 loaded, with three indicators', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async () => {
      const chart = window.makeChart('chart', { count: 100_000 })
      for (const name of ['VOL', 'MA', 'RSI']) chart.createIndicator(name)
      await chart.ready()
      await window.settled()
    })
    await showBars(page, 2500)
    const stop = await liveFeed(page, 20)
    const result = await frameTimes(page, () => hover(page, 4000))
    await stop()
    test.info().annotations.push({ type: 'frame times', description: JSON.stringify(result) })
    check(result, 4, 8)
  })

  test('1,000 drawings, 100 of them notes, with the pointer over them', async ({ page }) => {
    await openHarness(page)
    const json = drawingsJson(900, 100, 10_000, 600)
    const taken = await page.evaluate(async (json) => {
      const chart = window.makeChart('chart', { count: 10_000, options: { drawings: {} } })
      await chart.ready()
      await window.settled()
      const count = chart.importDrawings(json)
      await window.drawn()
      return count
    }, json)
    expect(taken).toBe(1000)
    await showBars(page, 600)
    const stop = await liveFeed(page, 20)
    const result = await frameTimes(page, () => hover(page, 4000))
    await stop()
    test.info().annotations.push({ type: 'frame times', description: JSON.stringify(result) })
    check(result, 6, 10)
  })

  test.describe('on a small touch screen', () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })

    test('one-finger panning with two indicators', async ({ page, context }) => {
      await openHarness(page)
      await page.evaluate(async () => {
        const chart = window.makeChart('chart', { count: 10_000 })
        for (const name of ['VOL', 'MA']) chart.createIndicator(name)
        await chart.ready()
        await window.settled()
      })
      const stop = await liveFeed(page, 20)
      const session = await context.newCDPSession(page)
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
        session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
      const result = await frameTimes(page, async () => {
        const start = Date.now()
        let direction = 1
        while (Date.now() - start < 4000) {
          await touch('touchStart', 200, 300)
          for (let i = 1; i <= 12; i++) await touch('touchMove', 200 + direction * i * 10, 300)
          await touch('touchEnd')
          direction = -direction
        }
      })
      await stop()
      test.info().annotations.push({ type: 'frame times', description: JSON.stringify(result) })
      check(result, 2, 4)
    })
  })
})
