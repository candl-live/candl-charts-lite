import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { frames, openHarness, probe, trendLineJson } from './support'

/** What the indicators' rows in the legend read. */
const legendValues = (page: Page): Promise<string> => page.evaluate(() =>
  (window.chart as unknown as { indicators: { legendRows(): Array<{ values: string }> } }).indicators.legendRows().map((row) => row.values).join(' '))

// What a page fetches: the core always; the drawing tools and the built-in
// indicators' scripts only when a chart uses them.

test.describe('loading on first use', () => {
  test('a plain chart fetches only the core and the logo; without the logo, only the core', async ({ page }) => {
    const watch = await openHarness(page)
    await page.evaluate(() => window.makeChart('chart'))
    await page.waitForTimeout(800)
    expect(await page.evaluate(() => document.querySelector('#chart canvas')!.getBoundingClientRect().left)).toBe(0)
    expect(watch.chunks().filter((chunk) => chunk !== 'index')).toEqual(['logo-feature'])
    expect(watch.errors).toEqual([])
    const bare = await openHarness(page)
    await page.evaluate(() => window.makeChart('chart', { options: { logo: false } }))
    await page.waitForTimeout(800)
    expect(bare.chunks().filter((chunk) => chunk !== 'index')).toEqual([])
  })

  test('an indicator of your own computes with only the core; its legend row fetches only its buttons', async ({ page }) => {
    const watch = await openHarness(page)
    await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { logo: false } })
      chart.createCustomIndicator('MID', (bars: Array<{ high: number; low: number }>) => bars.map((bar) => (bar.high + bar.low) / 2))
      await window.settled()
    })
    await expect.poll(() => legendValues(page)).toMatch(/\d/)
    await page.waitForSelector('#chart [data-row-button]', { state: 'attached' })
    expect(watch.chunks().filter((chunk) => chunk !== 'index')).toEqual(['legend-buttons'])
  })

  test('a built-in indicator returns its id at once, then its script loads and it shows values', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart')
      const id = chart.createIndicator('RSI')
      const listed = chart.getIndicators().map((indicator: { name: string }) => indicator.name)
      await chart.ready()
      return { id: typeof id === 'string', listed }
    })
    expect(result.id).toBe(true)
    expect(result.listed).toEqual(['RSI'])
    await expect.poll(() => legendValues(page)).toMatch(/\d/)
    expect(watch.chunks()).toContain('script-runtime')
    expect(watch.chunks()).not.toContain('drawing-feature')
  })

  test('the drawings option fetches the drawing tools; a tool armed before they arrive is armed after, and draws', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { drawings: { toolbar: true } } })
      const armed = chart.setDrawingTool('trend-line')
      const before = chart.getDrawingTool()
      await chart.ready()
      return { armed, before, after: chart.getDrawingTool(), sidebar: document.querySelector('.candl-toolbar') !== null }
    })
    expect(result).toEqual({ armed: true, before: 'trend-line', after: 'trend-line', sidebar: true })
    // The chart draws under the floating sidebar: from the container's edge, as without it.
    expect(await page.evaluate(() => document.querySelector('#chart canvas')!.getBoundingClientRect().left - document.querySelector('#chart')!.getBoundingClientRect().left)).toBe(0)
    // The drawing layer draws its first frame, then takes clicks.
    await page.evaluate(() => window.settled())
    await page.mouse.click(400, 300)
    await frames(page)
    await page.mouse.click(700, 200)
    await expect.poll(() => page.evaluate(() => window.chart.getDrawings().map((drawing: { type: string }) => drawing.type))).toEqual(['trend-line'])
    expect(watch.chunks()).toContain('drawing-feature')
    expect(watch.chunks()).not.toContain('script-runtime')
  })

  test('drawings imported before the tools arrive are counted and exported at once, then shown', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async (json) => {
      const chart = window.makeChart('chart')
      const count = chart.importDrawings(json)
      const exported = JSON.parse(chart.exportDrawings()).length
      await chart.ready()
      return { count, exported, shown: chart.getDrawings().map((drawing: { type: string }) => drawing.type) }
    }, trendLineJson('d1'))
    expect(result).toEqual({ count: 1, exported: 1, shown: ['trend-line'] })
    expect(watch.chunks()).toContain('drawing-feature')
  })

  test('a symbol with saved drawings brings the tools in and shows them; one without has none', async ({ page }) => {
    await openHarness(page)
    const result = await page.evaluate(async (json) => {
      const first = window.makeChart('chart', { options: { drawings: {} }, ticker: 'SAVED' })
      first.importDrawings(json)
      await first.ready()
      window.lib.dispose('chart')
      const other = window.makeChart('chart', { ticker: 'OTHER' })
      await other.ready()
      const otherCount = other.getDrawings().length
      window.lib.dispose('chart')
      const saved = window.makeChart('chart', { ticker: 'SAVED' })
      await saved.ready()
      return { otherCount, saved: saved.getDrawings().map((drawing: { type: string }) => drawing.type) }
    }, trendLineJson('d2'))
    expect(result).toEqual({ otherCount: 0, saved: ['trend-line'] })
  })

  test('a chart disposed while its chunks load takes nothing from them, and no workers stay', async ({ page }) => {
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { drawings: { toolbar: true } } })
      chart.createIndicator('RSI')
      const loading = chart.ready()
      window.lib.dispose('chart')
      await loading
      await new Promise((resolve) => setTimeout(resolve, 500))
      return { sidebar: document.querySelector('.candl-toolbar') !== null, children: document.getElementById('chart')!.children.length }
    })
    expect(result).toEqual({ sidebar: false, children: 0 })
    expect((await probe(page)).workers).toBe(0)
    expect(watch.errors).toEqual([])
  })

  test('when the drawing tools fail to load, a warning says so, the chart keeps working and leaves no gap for the sidebar', async ({ page }) => {
    await page.route(/drawing-feature/, (route) => route.abort())
    const watch = await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { drawings: { toolbar: true } } })
      await chart.ready()
      await window.settled()
      const canvas = document.querySelector('#chart canvas')!.getBoundingClientRect()
      return { bars: chart.getDataList().length, drawings: chart.getDrawings().length, chartLeft: canvas.left, chartWidth: canvas.width }
    })
    // No sidebar came, so the chart fills the room it had kept for it.
    expect(result).toEqual({ bars: 500, drawings: 0, chartLeft: 0, chartWidth: 1200 })
    expect(watch.warnings.some((warning) => warning.includes('the drawing tools failed to load'))).toBe(true)
  })
})
