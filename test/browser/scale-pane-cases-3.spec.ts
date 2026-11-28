import { expect, test, type Page } from '@playwright/test'
import { frames, openHarness } from './support'

// Loading and the time window: only the chart that waits shows the spinner, the bars a chart
// opens on by its width, older bars loaded by scrolling back until there are none, a week's or a
// month's live bar updated in place, and a market's decimals on the price scale.

/** Bars in view, less the right margin's four. */
const shown = (page: Page): Promise<number> => page.evaluate(() => {
  const { start, end } = (window.chart as unknown as { surface: { ts: { view: { start: number; end: number } } } }).surface.ts.view
  return Math.round(end - start - 4)
})

test('only the chart that is loading shows the spinner', async ({ page }) => {
  await openHarness(page, '?two')
  await page.evaluate(async () => {
    const w = window as unknown as { release(): void }
    window.makeChart('a')
    await window.settled()
    const bars = window.makeBars(300)
    window.makeChart('b', {
      loader: { getBars: ({ callback }: { callback: (bars: unknown[], more: boolean) => void }) => { w.release = () => callback(bars, false) } },
    })
  })
  const spinner = (id: string) => page.evaluate((id) => {
    const element = document.querySelector(`#${id} .candl-loading`)
    return element ? getComputedStyle(element).display !== 'none' : false
  }, id)
  await expect.poll(() => spinner('b')).toBe(true)
  expect(await spinner('a')).toBe(false)
  await page.evaluate(() => (window as unknown as { release(): void }).release())
  await expect.poll(() => spinner('b')).toBe(false)
  expect(await spinner('a')).toBe(false)
})

test.describe('the bars a chart opens on', () => {
  test('about 6 px a bar: a chart under 500 px wide opens readable, not on 160 two-pixel bars', async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 600 })
    await openHarness(page)
    await page.evaluate(() => window.makeChart('chart', { count: 2000 }))
    await page.evaluate(() => window.settled())
    const plot = await page.evaluate(() => (window.chart as unknown as { surface: { getFrame(): { plotWidth: number } } }).surface.getFrame().plotWidth)
    expect(plot).toBeLessThan(500)
    await expect.poll(async () => Math.abs((await shown(page)) - Math.max(40, Math.round(plot / 6)))).toBeLessThanOrEqual(2)
  })

  test('a desktop chart still opens on 160', async ({ page }) => {
    await openHarness(page)
    await page.evaluate(() => window.makeChart('chart', { count: 2000 }))
    await page.evaluate(() => window.settled())
    await expect.poll(() => shown(page)).toBe(160)
  })
})

test('scrolling back past the first bar loads older bars, and stops without an error once there are none', async ({ page }) => {
  const watch = await openHarness(page)
  await page.evaluate(async () => {
    const all = window.makeBars(900)
    const w = window as unknown as { asked: Array<{ type: string; timestamp?: number }>; errors: number }
    w.asked = []
    w.errors = 0
    const chart = window.makeChart('chart', {
      loader: {
        getBars: ({ type, timestamp, callback }: { type: string; timestamp?: number; callback: (bars: unknown[], more: boolean) => void }) => {
          w.asked.push({ type, timestamp })
          if (type === 'init') return callback(all.slice(600), true)
          // Older pages of 300 before the oldest bar; the last one says there are no more.
          const before = all.filter((bar: { timestamp: number }) => bar.timestamp < (timestamp as number))
          callback(before.slice(-300), before.length > 300)
        },
      },
    })
    chart.on('error', () => w.errors++)
    await window.settled()
  })
  const oldest = () => page.evaluate(() => window.chart.getDataList()[0].timestamp as number)
  const first = await oldest()
  for (let step = 0; step < 12; step += 1) {
    await page.evaluate(() => window.chart.scrollToTime(window.chart.getDataList()[20].timestamp))
    await frames(page, 3)
  }
  await expect.poll(() => page.evaluate(() => window.chart.getDataList().length)).toBe(900)
  expect(await oldest()).toBeLessThan(first)
  const asked = await page.evaluate(() => (window as unknown as { asked: Array<{ type: string }> }).asked.map((entry) => entry.type))
  // The first load, then two older pages; never again once the loader said there were no more.
  expect(asked).toEqual(['init', 'backward', 'backward'])
  expect(await page.evaluate(() => (window as unknown as { errors: number }).errors)).toBe(0)
  expect(watch.errors).toEqual([])
})

for (const type of ['week', 'month'] as const) {
  test(`on a ${type}'s bars, a live update of the latest updates it in place; no bar is added`, async ({ page }) => {
    await openHarness(page)
    await page.evaluate(async (type) => {
      const step = type === 'week' ? 7 * 86_400_000 : 30 * 86_400_000
      const bars = Array.from({ length: 60 }, (_, i) => ({ timestamp: Date.UTC(2021, 0, 4) + i * step, open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 10 }))
      const chart = window.makeChart('chart', { bars })
      chart.setPeriod({ span: 1, type })
      await window.settled()
    }, type)
    const before = await page.evaluate(() => window.chart.getDataList().length)
    await page.evaluate(() => {
      const last = window.chart.getDataList().at(-1)
      window.push({ ...last, close: last.close + 5, high: last.high + 5 })
      window.push({ ...last, close: last.close + 6, high: last.high + 6, volume: last.volume + 3 })
    })
    await frames(page, 3)
    const after = await page.evaluate(() => window.chart.getDataList())
    expect(after).toHaveLength(before)
    const last = after.at(-1)
    expect(last.close).toBe(after.at(-2).close + 7)
    expect(last.volume).toBe(13)
  })
}

test('a market with five decimals writes its prices on the scale and its tag with five', async ({ page }) => {
  await page.addInitScript(() => {
    const texts: Array<{ text: string; x: number }> = []
    Reflect.set(window, 'texts', texts)
    const fillText = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text: string, x: number, y: number, maxWidth?: number) {
      texts.push({ text: String(text), x })
      return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth)
    }
  })
  await openHarness(page)
  await page.evaluate(async () => {
    let price = 1.13922
    const bars = Array.from({ length: 400 }, (_, i) => {
      const open = price
      price += Math.sin(i / 11) * 0.00012
      return { timestamp: Date.UTC(2026, 0, 1) + i * 60_000, open, high: Math.max(open, price) + 0.00004, low: Math.min(open, price) - 0.00004, close: price, volume: 0 }
    })
    const chart = window.makeChart('chart', { bars, ticker: 'EUR/USD' })
    chart.setSymbol({ ticker: 'EUR/USD', pricePrecision: 5 })
    await window.settled()
    ;(Reflect.get(window, 'texts') as unknown[]).length = 0
    ;(window.chart as unknown as { surface: { invalidate(): void } }).surface.invalidate()
    await window.drawn(3)
  })
  const prices = await page.evaluate(() => {
    const plot = (window.chart as unknown as { surface: { getFrame(): { plotWidth: number } } }).surface.getFrame().plotWidth
    const texts = Reflect.get(window, 'texts') as Array<{ text: string; x: number }>
    return texts.filter((entry) => entry.x > plot && /^1\.\d+$/.test(entry.text)).map((entry) => entry.text)
  })
  expect(prices.length).toBeGreaterThan(2)
  // The live price's tag and every label on the scale at pip precision.
  const close = await page.evaluate(() => (window.chart.getDataList().at(-1).close as number).toFixed(5))
  expect(prices).toContain(close)
  expect(prices.every((text) => text.split('.')[1].length === 5)).toBe(true)
})
