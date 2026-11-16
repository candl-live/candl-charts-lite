import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// A site with a Content-Security-Policy: what the README says the chart needs from it.
// ('unsafe-inline' for scripts and img-src are the test page's own, for its inline scripts and icon; the chart doesn't need them.)

async function withPolicy(page: Page, policy: string): Promise<void> {
  await page.route(/\/pages\/harness\.html/, async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': policy } })
  })
}

const rsiValues = (page: Page): Promise<string> => page.evaluate(() =>
  (window.chart as unknown as { indicators: { legendRows(): Array<{ values: string }> } }).indicators.legendRows().map((row) => row.values).join(' '))

test.describe('under a Content-Security-Policy', () => {
  test('with the policy the README gives, built-in indicators, the buttons and the drawing tools all work', async ({ page }) => {
    await withPolicy(page, "default-src 'self'; img-src 'self' data:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; worker-src blob:; style-src 'self' 'unsafe-inline'")
    const watch = await openHarness(page)
    const loaded = await page.evaluate(async () => {
      const chart = window.makeChart('chart', { options: { drawings: { toolbar: true }, controls: { main: { show: 'always' } } } })
      chart.createIndicator('RSI')
      await window.settled()
      return chart.ready()
    })
    expect(loaded).toBe(true)
    await expect.poll(() => rsiValues(page)).toMatch(/\d/)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#chart .candl-nav')!).position)).toBe('absolute')
    expect(watch.errors).toEqual([])
  })

  test('without unsafe-eval, built-in indicators stay empty and the rest of the chart carries on', async ({ page }) => {
    await withPolicy(page, "default-src 'self'; img-src 'self' data:; script-src 'self' 'unsafe-inline'; worker-src blob:; style-src 'self' 'unsafe-inline'")
    await openHarness(page)
    const result = await page.evaluate(async () => {
      const chart = window.makeChart('chart')
      chart.createIndicator('RSI')
      chart.createCustomIndicator('MID', (bars: Array<{ high: number; low: number }>) => bars.map((bar) => (bar.high + bar.low) / 2))
      await window.settled()
      await chart.ready()
      await window.drawn(6)
      const rows = (chart as unknown as { indicators: { legendRows(): Array<{ values: string }> } }).indicators.legendRows().map((row) => row.values)
      return { bars: chart.getDataList().length, rows }
    })
    expect(result.bars).toBe(500)
    // The one from a function has values; the built-in has none.
    expect(result.rows.filter((values) => /\d/.test(values))).toHaveLength(1)
  })
})
