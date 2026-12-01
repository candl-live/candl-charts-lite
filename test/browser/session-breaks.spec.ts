import { expect, test, type Page } from '@playwright/test'
import { openHarness } from './support'

// Session breaks: Chart settings' Events tab (a switch, a colour with opacity, width and style), backed by
// styles.sessionBreaks; the lines on the canvas where a day begins, on the market's zone when its symbol says it.

const MINUTE = 60_000
/** 120 one-minute bars from 23:00 UTC on 1 Jan 2026: a new UTC day at bar 60. */
const START = Date.UTC(2026, 0, 1, 23)

async function open(page: Page, options: Record<string, unknown> = {}, start = START, symbol: Record<string, unknown> = {}): Promise<void> {
  await openHarness(page)
  await page.evaluate(async ({ options, start, symbol }) => {
    window.makeChart('chart', { bars: window.makeBars(120, start), options: { ...options, styles: { grid: { vertical: { show: false } }, ...(options.styles as object) } } })
    window.chart.setSymbol({ ticker: 'TEST', pricePrecision: 2, ...symbol })
    await window.chart.ready()
    await window.settled()
    const bars = window.chart.getDataList()
    window.chart.setVisibleRange({ from: bars[0].timestamp, to: bars[bars.length - 1].timestamp })
    await window.drawn(3)
  }, { options, start, symbol })
}

/** The columns (canvas pixels) along a row near the plot's top where the canvas is close to `colour`, and how much of the first such column is it. */
function breaks(page: Page, colour: [number, number, number]): Promise<{ columns: number[]; filled: number }> {
  return page.evaluate((colour) => {
    const near = (data: Uint8ClampedArray, at: number): boolean => data[at + 3] > 150 && Math.abs(data[at] - colour[0]) < 60 && Math.abs(data[at + 1] - colour[1]) < 60 && Math.abs(data[at + 2] - colour[2]) < 60
    const columns: number[] = []
    let filled = 0
    for (const element of document.querySelectorAll<HTMLCanvasElement>('#chart canvas')) {
      const context = element.getContext('2d')
      if (!context || element.clientWidth === 0) continue
      const ratio = element.width / element.clientWidth
      const { data, width } = context.getImageData(0, 0, element.width, element.height)
      const y = Math.round(12 * ratio)
      for (let x = 0; x < width; x += 1) if (near(data, (y * width + x) * 4)) columns.push(x)
      if (columns.length > 0 && filled === 0) {
        const x = columns[0]
        let on = 0
        const rows = Math.round(60 * ratio)
        for (let row = Math.round(4 * ratio); row < Math.round(4 * ratio) + rows; row += 1) if (near(data, (row * width + x) * 4)) on += 1
        filled = on / rows
      }
    }
    return { columns, filled }
  }, colour)
}

const row = (page: Page, id: string) => page.locator(`[data-settings-row="${id}"]`)
const MAGENTA: [number, number, number] = [255, 0, 255]

test.describe('session breaks', () => {
  test('init options set them: shown solid in a colour, 2 px wide, at the day\'s start; Chart settings shows them on its Events tab', async ({ page }) => {
    await open(page, { styles: { sessionBreaks: { color: '#ff00ff', size: 2, style: 'solid' } } })
    const drawn = await breaks(page, MAGENTA)
    const ratio = await page.evaluate(() => window.devicePixelRatio)
    expect(drawn.columns.length).toBe(2 * ratio)
    expect(drawn.filled).toBeGreaterThan(0.95)
    // At the first bar of 2 January.
    expect(await page.evaluate(() => window.chart.getStyles().sessionBreaks)).toEqual({ show: true, color: '#ff00ff', size: 2, style: 'solid' })
    await page.evaluate(() => window.chart.openChartSettings())
    await page.getByRole('tab', { name: 'Events' }).click()
    await expect(page.getByRole('tabpanel').getByText('Events', { exact: true })).toBeVisible()
    await expect(row(page, 'session-breaks').getByRole('checkbox', { name: 'Session breaks' })).toBeChecked()
    await expect(row(page, 'session-breaks').locator('[data-colour="session-breaks"]')).toHaveAttribute('title', '#FF00FF')
  })

  test('the Events tab\'s switch hides and shows them; its palette sets colour, width and style through setStyles; Cancel puts them back', async ({ page }) => {
    await open(page, { styles: { sessionBreaks: { color: '#ff00ff', style: 'solid' } } })
    expect((await breaks(page, MAGENTA)).columns.length).toBeGreaterThan(0)
    await page.evaluate(() => window.chart.openChartSettings())
    await page.getByRole('tab', { name: 'Events' }).click()
    const check = row(page, 'session-breaks').getByRole('checkbox', { name: 'Session breaks' })
    await check.uncheck()
    expect(await page.evaluate(() => window.chart.getStyles().sessionBreaks.show)).toBe(false)
    await page.evaluate(() => window.drawn(3))
    expect((await breaks(page, MAGENTA)).columns).toEqual([])
    await check.check()
    // The palette: a colour, 3 px, dotted.
    await row(page, 'session-breaks').locator('[data-colour="session-breaks"]').click()
    const palette = page.getByRole('dialog', { name: 'Session breaks' })
    await palette.locator('[data-colour-hex]').fill('#00ff00')
    await palette.locator('[data-colour-hex]').press('Enter')
    await palette.locator('[data-colour-width="3"]').click()
    await palette.locator('[data-colour-dash="dotted"]').click()
    expect(await page.evaluate(() => window.chart.getStyles().sessionBreaks)).toEqual({ show: true, color: '#00ff00', size: 3, style: 'dotted' })
    await page.evaluate(() => window.drawn(3))
    const green = await breaks(page, [0, 255, 0])
    const ratio = await page.evaluate(() => window.devicePixelRatio)
    expect(green.columns.length).toBe(3 * ratio)
    // Dotted: gaps down the line.
    expect(green.filled).toBeGreaterThan(0.2)
    expect(green.filled).toBeLessThan(0.7)
    expect((await breaks(page, MAGENTA)).columns).toEqual([])
    await palette.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    expect(await page.evaluate(() => window.chart.getStyles().sessionBreaks)).toEqual({ show: true, color: '#ff00ff', size: 1, style: 'solid' })
  })

  test('off from init: the switch shows off and nothing is drawn; getState and setState keep them', async ({ page }) => {
    await open(page, { styles: { sessionBreaks: { show: false, color: '#ff00ff', style: 'solid' } } })
    expect((await breaks(page, MAGENTA)).columns).toEqual([])
    await page.evaluate(() => window.chart.openChartSettings())
    await page.getByRole('tab', { name: 'Events' }).click()
    await expect(row(page, 'session-breaks').getByRole('checkbox')).not.toBeChecked()
    await page.getByRole('button', { name: 'Ok' }).click()
    const kept = await page.evaluate(() => {
      const state = window.chart.getState()
      window.chart.setStyles({ sessionBreaks: { show: true, color: '#123456', size: 4, style: 'dashed' } })
      window.chart.setState(state)
      return [state.styles.sessionBreaks, window.chart.getStyles().sessionBreaks]
    })
    expect(kept).toEqual([{ show: false, color: '#ff00ff', size: 1, style: 'solid' }, { show: false, color: '#ff00ff', size: 1, style: 'solid' }])
  })

  test('fall on the market\'s own day when its symbol gives its time zone, else on the chart\'s', async ({ page }) => {
    // 18:00 to 20:00 UTC: no UTC midnight, but midnight in Kolkata (18:30 UTC).
    const evening = Date.UTC(2026, 0, 1, 18)
    await open(page, { styles: { sessionBreaks: { color: '#ff00ff', style: 'solid' } } }, evening)
    expect((await breaks(page, MAGENTA)).columns).toEqual([])
    await page.evaluate(async () => {
      window.chart.setSymbol({ ticker: 'TEST', pricePrecision: 2, timezone: 'Asia/Kolkata' })
      await window.drawn(3)
    })
    expect((await breaks(page, MAGENTA)).columns.length).toBeGreaterThan(0)
    // A session opening at 09:15 there moves the day's start to 03:45 UTC: none in these two hours.
    await page.evaluate(async () => {
      window.chart.setSymbol({ ticker: 'TEST', pricePrecision: 2, timezone: 'Asia/Kolkata', session: '0915-1530' })
      await window.drawn(3)
    })
    expect((await breaks(page, MAGENTA)).columns).toEqual([])
    // No zone from the symbol: the chart's own (here Kolkata too).
    await page.evaluate(async () => {
      window.chart.setSymbol({ ticker: 'TEST', pricePrecision: 2 })
      window.chart.setStyles({ timezone: 'Asia/Kolkata' })
      await window.drawn(3)
    })
    expect((await breaks(page, MAGENTA)).columns.length).toBeGreaterThan(0)
  })
})
